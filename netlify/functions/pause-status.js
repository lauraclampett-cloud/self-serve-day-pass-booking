// GET /.netlify/functions/pause-status
// Public read of the manual booking-pause switch (lib/pause.js), so the
// booking page can show a live notice before someone starts filling out the
// form. No secret required — this only reveals whether bookings are paused
// and why, nothing sensitive.
const { createClient } = require("@supabase/supabase-js");
const { getPauseState } = require("./lib/pause");

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return json(405, { error: "Method not allowed" });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    return json(500, { error: "Server is not configured." });
  }
  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

  try {
    const state = await getPauseState(supabase);
    return json(200, { active: state.active, message: state.displayMessage });
  } catch (err) {
    console.error("pause-status failed:", err);
    return json(500, { error: "Could not check booking status." });
  }
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}
