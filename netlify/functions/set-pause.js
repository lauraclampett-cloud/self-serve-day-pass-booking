// POST /.netlify/functions/set-pause
// Owner-only toggle for the manual booking pause (lib/pause.js). Guarded by
// a shared secret (PAUSE_ADMIN_SECRET) rather than a full login system —
// this template assumes a single owner, not a multi-user admin panel.
//
// Body: { secret, action: "pause" | "resume", minutes?, message? }
//   action "pause"  — minutes omitted/null pauses until manually resumed
//                      (e.g. vacation); minutes sets an auto-resume time.
//   action "resume" — clears the pause immediately.
const { createClient } = require("@supabase/supabase-js");
const { setPause, clearPause, getPauseState } = require("./lib/pause");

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

  const expectedSecret = process.env.PAUSE_ADMIN_SECRET;
  if (!expectedSecret) {
    console.error("Missing PAUSE_ADMIN_SECRET.");
    return json(500, { error: "Server is not configured." });
  }
  if (String(payload.secret || "") !== expectedSecret) {
    return json(401, { error: "Incorrect password." });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    return json(500, { error: "Server is not configured." });
  }
  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

  try {
    if (payload.action === "resume") {
      await clearPause(supabase);
    } else if (payload.action === "pause") {
      const minutes = payload.minutes ? Number(payload.minutes) : null;
      await setPause(supabase, { minutes, message: payload.message });
    } else {
      return json(400, { error: "Invalid action." });
    }

    const state = await getPauseState(supabase);
    return json(200, { active: state.active, message: state.displayMessage });
  } catch (err) {
    console.error("set-pause failed:", err);
    return json(500, { error: "Could not update booking status." });
  }
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}
