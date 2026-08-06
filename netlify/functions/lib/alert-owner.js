// Sends the business owner a failure-alert email (email only for now — swap
// in an SMS provider like Twilio here if you'd rather be texted).
//
// Requires env vars:
//   OWNER_ALERT_EMAIL — where alerts go (required, no fallback — a template
//                        shouldn't ship with anyone's real address baked in)
//   RESEND_API_KEY, RESEND_FROM_EMAIL — see square-webhook.js
//
// NOTE: until your sending domain is verified in Resend, Resend only
// delivers to the email address on your own Resend account, regardless of
// OWNER_ALERT_EMAIL's value. Verify your domain before relying on this.
const { Resend } = require("resend");

const OWNER_ALERT_EMAIL = process.env.OWNER_ALERT_EMAIL;
const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";

async function alertOwner({ subject, details }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !OWNER_ALERT_EMAIL) {
    console.error("Cannot send owner alert — missing RESEND_API_KEY or OWNER_ALERT_EMAIL.", { subject, details });
    return;
  }
  const resend = new Resend(apiKey);
  try {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: OWNER_ALERT_EMAIL,
      subject: `[Booking alert] ${subject}`,
      text: details,
    });
  } catch (err) {
    // The alert itself failing is not something we can alert about — just
    // make sure it's loud in the function logs so it isn't missed silently.
    console.error("Failed to send owner alert email:", err, { subject, details });
  }
}

module.exports = { alertOwner };
