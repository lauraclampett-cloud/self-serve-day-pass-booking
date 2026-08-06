// POST /.netlify/functions/accept-waiver
// Records a waiver acceptance BEFORE the customer is sent to Square, and
// returns its id so the checkout can carry the reference forward.
//
// Uses the Supabase service_role key (server-side only — bypasses RLS).
// Requires env vars SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set in Netlify.

const { createClient } = require("@supabase/supabase-js");

// Bump this string whenever your waiver text changes. Keep it in sync with
// whatever version identifier your waiver page displays. The SERVER value
// is authoritative — record what the server believes the current version
// is, not client input.
const WAIVER_VERSION = "1.0";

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

  const name = String(payload.name || "").trim();
  const email = String(payload.email || "").trim().toLowerCase();
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!name || !emailOk) {
    return json(400, { error: "A name and a valid email are required." });
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    return json(500, { error: "Server is not configured." });
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });

  // Capture the client IP server-side (more trustworthy than anything the
  // browser could send). Netlify sets x-nf-client-connection-ip.
  const ip =
    event.headers["x-nf-client-connection-ip"] ||
    (event.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    null;

  const { data, error } = await supabase
    .from("waiver_acceptances")
    .insert({ name, email, waiver_version: WAIVER_VERSION, ip_address: ip })
    .select("id")
    .single();

  if (error) {
    console.error("waiver insert failed:", error.message);
    return json(500, { error: "Could not record your waiver. Please try again." });
  }

  return json(200, {
    ok: true,
    waiver_acceptance_id: data.id,
    waiver_version: WAIVER_VERSION,
  });
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}
