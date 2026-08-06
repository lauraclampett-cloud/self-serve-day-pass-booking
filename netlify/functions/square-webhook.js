// POST /.netlify/functions/square-webhook
// Receives Square's payment.updated notifications and, on a completed
// payment, creates the door code and confirms the booking.
//
// Order of operations matters here:
//   1. Verify the signature.
//   2. Dedupe FIRST, before any other side effect — insert the
//      square_payment_id into processed_payments. If that insert conflicts
//      (already processed), stop immediately. This has to happen before the
//      capacity check or Seam call, or a retried webhook could race past
//      dedupe and create a second code.
//   3. Re-check capacity as a backstop (create-checkout already checked
//      before payment; this only catches the rare case of two people paying
//      in the same instant).
//   4. Create the Seam time-bound code, write the booking as confirmed,
//      email the customer.
//   5. Any failure along the way -> mark the booking failed and alert the
//      owner by email so a human can follow up (e.g. issue a refund).
//
// Requires env vars:
//   SQUARE_WEBHOOK_SIGNATURE_KEY, SQUARE_WEBHOOK_URL — signature check
//   SQUARE_ACCESS_TOKEN, SQUARE_ENVIRONMENT           — to fetch the order
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY           — database
//   SEAM_API_KEY, SEAM_DEVICE_ID                      — door code
//   RESEND_API_KEY, OWNER_ALERT_EMAIL                 — customer + alert email
//   BUSINESS_NAME                                     — used in the customer email

const { WebhooksHelper, SquareClient, SquareEnvironment } = require("square");
const { createClient } = require("@supabase/supabase-js");
const { Resend } = require("resend");
const { nextDailyCutoff, TIMEZONE } = require("./lib/time");
const { isSoldOut, DAILY_CAP } = require("./lib/capacity");
const { createTimeBoundCode } = require("./lib/seam-code");
const { alertOwner } = require("./lib/alert-owner");

const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";
const BUSINESS_NAME = process.env.BUSINESS_NAME || "Your Business";

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method not allowed" };
  }

  const signatureKey = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY;
  const notificationUrl = process.env.SQUARE_WEBHOOK_URL;
  if (!signatureKey || !notificationUrl) {
    console.error("Missing SQUARE_WEBHOOK_SIGNATURE_KEY or SQUARE_WEBHOOK_URL.");
    return { statusCode: 500, body: "Server is not configured." };
  }

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body || "", "base64").toString("utf8")
    : event.body || "";

  const signatureHeader =
    event.headers["x-square-hmacsha256-signature"] ||
    event.headers["X-Square-Hmacsha256-Signature"];

  const isValid = await WebhooksHelper.verifySignature({
    requestBody: rawBody,
    signatureHeader,
    signatureKey,
    notificationUrl,
  });

  if (!isValid) {
    console.warn("Rejected webhook: signature verification failed.");
    return { statusCode: 401, body: "Invalid signature." };
  }

  let notification;
  try {
    notification = JSON.parse(rawBody);
  } catch {
    return { statusCode: 400, body: "Invalid JSON." };
  }

  if (notification.type !== "payment.updated") {
    return { statusCode: 200, body: "Ignored (not payment.updated)." };
  }

  const payment = notification.data?.object?.payment;
  if (!payment || payment.status !== "COMPLETED") {
    return { statusCode: 200, body: "Ignored (payment not completed)." };
  }

  const squarePaymentId = payment.id;
  const orderId = payment.order_id;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    return { statusCode: 500, body: "Server is not configured." };
  }
  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

  // --- Dedupe: this MUST be the first side effect. ---------------------
  const { error: dedupeError } = await supabase
    .from("processed_payments")
    .insert({ square_payment_id: squarePaymentId });

  if (dedupeError) {
    if (dedupeError.code === "23505") {
      // Already processed this payment on a prior (or concurrent) delivery.
      return { statusCode: 200, body: "Already processed." };
    }
    console.error("Dedupe insert failed:", dedupeError);
    return { statusCode: 500, body: "Dedupe check failed." };
  }

  // --- Look up which booking attempt this payment belongs to. ----------
  const squareToken = process.env.SQUARE_ACCESS_TOKEN;
  const squareEnv =
    process.env.SQUARE_ENVIRONMENT === "production"
      ? SquareEnvironment.Production
      : SquareEnvironment.Sandbox;

  let waiverAcceptanceId;
  try {
    const squareClient = new SquareClient({ token: squareToken, environment: squareEnv });
    const orderRes = await squareClient.orders.get({ orderId });
    waiverAcceptanceId = orderRes.order?.referenceId;
  } catch (err) {
    console.error("Failed to fetch Square order:", err);
  }

  if (!waiverAcceptanceId) {
    await alertOwner({
      subject: "Refund needed — payment with no booking reference",
      details: `Square payment ${squarePaymentId} (order ${orderId}) completed but had no reference_id, so it can't be matched to a customer. Please investigate in the Square dashboard and refund if it's not a legitimate booking.`,
    });
    return { statusCode: 200, body: "No reference id; alerted owner." };
  }

  const { data: waiver, error: waiverError } = await supabase
    .from("waiver_acceptances")
    .select("id, name, email")
    .eq("id", waiverAcceptanceId)
    .single();

  if (waiverError || !waiver) {
    await alertOwner({
      subject: "Refund needed — payment with no matching waiver",
      details: `Square payment ${squarePaymentId} referenced waiver_acceptance_id ${waiverAcceptanceId}, but no matching row was found. Please investigate and refund if needed.`,
    });
    return { statusCode: 200, body: "No matching waiver; alerted owner." };
  }

  const startsAt = new Date();
  const endsAt = nextDailyCutoff(startsAt);

  // --- Capacity backstop (create-checkout already checked pre-payment). -
  let soldOut;
  try {
    soldOut = await isSoldOut(supabase, endsAt.toISOString());
  } catch (err) {
    console.error("Capacity backstop check failed:", err);
    soldOut = false; // don't block a paid customer over a capacity-check bug; fall through
  }

  if (soldOut) {
    await supabase.from("bookings").insert({
      name: waiver.name,
      email: waiver.email,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      status: "failed",
      waiver_acceptance_id: waiver.id,
      square_payment_id: squarePaymentId,
    });
    await alertOwner({
      subject: "Refund needed — sold out after payment (race condition)",
      details: `${waiver.name} <${waiver.email}> paid (payment ${squarePaymentId}) but today's ${DAILY_CAP} passes were already taken by the time the webhook ran. Please refund via the Square dashboard.`,
    });
    return { statusCode: 200, body: "Sold out; alerted owner." };
  }

  // --- Create the Seam code. --------------------------------------------
  let seamCode;
  try {
    seamCode = await createTimeBoundCode({ name: waiver.name, startsAt, endsAt });
  } catch (err) {
    console.error("Seam code creation failed:", err);
    await supabase.from("bookings").insert({
      name: waiver.name,
      email: waiver.email,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      status: "failed",
      waiver_acceptance_id: waiver.id,
      square_payment_id: squarePaymentId,
    });
    await alertOwner({
      subject: "Door code creation failed after payment",
      details: `${waiver.name} <${waiver.email}> paid (payment ${squarePaymentId}) but Seam failed to create a door code: ${err.message}. Please create one manually and send it to the customer.`,
    });
    return { statusCode: 200, body: "Seam failed; alerted owner." };
  }

  // --- Write the confirmed booking. -------------------------------------
  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .insert({
      name: waiver.name,
      email: waiver.email,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      status: "confirmed",
      waiver_acceptance_id: waiver.id,
      square_payment_id: squarePaymentId,
      seam_code_id: seamCode.accessCodeId,
      door_pin: seamCode.code,
      confirmed_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (bookingError) {
    console.error("Booking write failed after Seam code was created:", bookingError);
    await alertOwner({
      subject: "Booking DB write failed — door code already created",
      details: `${waiver.name} <${waiver.email}> paid (payment ${squarePaymentId}) and a real Seam code (${seamCode.code}) was created, but saving the booking failed: ${bookingError.message}. The code is real — please give it to the customer manually and fix the DB record.`,
    });
    return { statusCode: 200, body: "Booking write failed; alerted owner." };
  }

  await supabase
    .from("processed_payments")
    .update({ booking_id: booking.id })
    .eq("square_payment_id", squarePaymentId);

  // --- Email the customer their code. -----------------------------------
  // Minimal version: code + valid-until. Add house rules, wifi, parking,
  // emergency contact, etc. here if you want a fuller email.
  const validUntilLabel = endsAt.toLocaleString("en-US", {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: TIMEZONE,
    timeZoneName: "short",
  });

  try {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) throw new Error("Missing RESEND_API_KEY.");
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from: RESEND_FROM_EMAIL,
      to: waiver.email,
      subject: `Your ${BUSINESS_NAME} door code`,
      text: `Hi ${waiver.name},\n\nYour door code is: ${seamCode.code}\n\nIt's valid until ${validUntilLabel}.\n\nSee you soon!\n${BUSINESS_NAME}`,
    });
  } catch (err) {
    console.error("Customer email failed to send:", err);
    await alertOwner({
      subject: "Booking confirmed, but customer email failed",
      details: `${waiver.name} <${waiver.email}> is confirmed with code ${seamCode.code} (valid until ${validUntilLabel}), but the confirmation email failed to send: ${err.message}. Please email/text them the code manually.`,
    });
  }

  return { statusCode: 200, body: "OK" };
};
