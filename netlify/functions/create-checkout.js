// POST /.netlify/functions/create-checkout
// Creates a fresh Square payment link for one day pass, tagged with the
// waiver_acceptance_id as the order's reference_id. That's what lets the
// Square webhook trace a completed payment back to a specific booking
// attempt in your own database.
//
// Requires env vars: SQUARE_ACCESS_TOKEN, SQUARE_LOCATION_ID.
// SQUARE_ENVIRONMENT selects sandbox vs production ("sandbox" | "production";
// defaults to "sandbox" so nothing accidentally charges a real card).
// PASS_PRICE_CENTS sets the price (default 1500 = $15.00).
//
// Also checks capacity BEFORE creating a payment link, so a sold-out day
// blocks the customer here rather than letting them pay for a slot that
// doesn't exist. (The webhook still re-checks at confirmation time as a
// backstop for the rare case of two people paying in the same instant.)
//
// Also blocks new bookings during the optional overnight blackout window
// (BOOKING_BLACKOUT_START_HOUR/END_HOUR, see lib/time.js — disabled unless
// both are set), and when the owner has manually paused things via the
// /pause page (lib/pause.js). Both only block NEW bookings; neither affects
// someone who booked earlier and is still inside their access window.

const { SquareClient, SquareEnvironment } = require("square");
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");
const { nextDailyCutoff, isBookingBlackout, formatHour, BLACKOUT_START_HOUR, BLACKOUT_END_HOUR } = require("./lib/time");
const { isSoldOut } = require("./lib/capacity");
const { getPauseState } = require("./lib/pause");

// Keep this in sync with whatever price your booking page displays.
const PASS_PRICE_CENTS = Number(process.env.PASS_PRICE_CENTS ?? 1500);

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Method not allowed" });
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Invalid request." });
  }

  const waiverAcceptanceId = String(payload.waiver_acceptance_id || "").trim();
  if (!waiverAcceptanceId) {
    return json(400, { error: "Missing waiver_acceptance_id." });
  }

  if (isBookingBlackout(new Date())) {
    const start = formatHour(BLACKOUT_START_HOUR);
    const end = formatHour(BLACKOUT_END_HOUR);
    return json(409, { error: `Bookings are paused overnight, from ${start} to ${end}. Check back at ${end}!` });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    return json(500, { error: "Server is not configured." });
  }

  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

  try {
    const pause = await getPauseState(supabase);
    if (pause.active) {
      return json(409, { error: pause.displayMessage });
    }
  } catch (err) {
    console.error("Pause check failed:", err);
    return json(500, { error: "Could not start checkout. Please try again." });
  }

  const endsAt = nextDailyCutoff(new Date());

  try {
    if (await isSoldOut(supabase, endsAt.toISOString())) {
      return json(409, { error: "Sorry, today's passes are sold out. Check back tomorrow!" });
    }
  } catch (err) {
    console.error("Capacity check failed:", err);
    return json(500, { error: "Could not start checkout. Please try again." });
  }

  const token = process.env.SQUARE_ACCESS_TOKEN;
  const locationId = process.env.SQUARE_LOCATION_ID;
  if (!token || !locationId) {
    console.error("Missing SQUARE_ACCESS_TOKEN or SQUARE_LOCATION_ID.");
    return json(500, { error: "Server is not configured." });
  }

  const environment =
    process.env.SQUARE_ENVIRONMENT === "production"
      ? SquareEnvironment.Production
      : SquareEnvironment.Sandbox;

  const client = new SquareClient({ token, environment });

  // Netlify sets URL to the site's primary production/deploy URL at runtime.
  const siteUrl = process.env.URL;

  try {
    const response = await client.checkout.paymentLinks.create({
      idempotencyKey: crypto.randomUUID(),
      order: {
        locationId,
        // Ties this Square order back to your waiver_acceptances row. The
        // webhook reads this to figure out which booking attempt to confirm.
        referenceId: waiverAcceptanceId,
        lineItems: [
          {
            name: "Day Pass",
            quantity: "1",
            basePriceMoney: { amount: BigInt(PASS_PRICE_CENTS), currency: "USD" },
          },
        ],
      },
      // Send them back to a "payment received" state on your own site
      // instead of Square's generic receipt page — the access code itself
      // still only arrives by email once the webhook runs, this just tells
      // them the payment went through so they don't panic and rebook while
      // the webhook is still catching up. Only set if Netlify's URL env var
      // is available (it always is on a real Netlify deploy).
      ...(siteUrl ? { checkoutOptions: { redirectUrl: `${siteUrl}/?paid=1` } } : {}),
    });

    const url = response.paymentLink && response.paymentLink.url;
    if (!url) {
      console.error("Square response missing paymentLink.url:", response);
      return json(500, { error: "Could not start checkout. Please try again." });
    }

    return json(200, { url });
  } catch (err) {
    console.error("Square create-payment-link failed:", err);
    return json(500, { error: "Could not start checkout. Please try again." });
  }
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}
