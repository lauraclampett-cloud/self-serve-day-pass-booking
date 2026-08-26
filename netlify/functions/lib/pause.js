// Manual booking-pause switch — lets the owner block new bookings on demand
// (stepping away for a bit, a vacation, maintenance, whatever), independent
// of the scheduled blackout window in lib/time.js.
//
// Single-row table (booking_pause, id always 1). paused_until is optional:
// when set, the pause auto-expires there; when null, it holds until the
// owner explicitly resumes it via the /pause page (set-pause.js).
const { TIMEZONE } = require("./time");

async function getPauseState(supabase) {
  const { data, error } = await supabase
    .from("booking_pause")
    .select("paused, paused_until, message")
    .eq("id", 1)
    .single();

  if (error) throw new Error(`Pause state check failed: ${error.message}`);

  const until = data.paused_until ? new Date(data.paused_until) : null;
  const active = Boolean(data.paused) && (!until || until > new Date());

  return {
    active,
    until,
    displayMessage: active ? composeMessage({ until, customMessage: data.message }) : null,
  };
}

async function setPause(supabase, { minutes, message } = {}) {
  const until = minutes ? new Date(Date.now() + minutes * 60 * 1000) : null;
  const { error } = await supabase
    .from("booking_pause")
    .update({
      paused: true,
      paused_until: until ? until.toISOString() : null,
      message: (message || "").trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);

  if (error) throw new Error(`Failed to set pause: ${error.message}`);
}

async function clearPause(supabase) {
  const { error } = await supabase
    .from("booking_pause")
    .update({ paused: false, paused_until: null, message: null, updated_at: new Date().toISOString() })
    .eq("id", 1);

  if (error) throw new Error(`Failed to clear pause: ${error.message}`);
}

function composeMessage({ until, customMessage }) {
  let custom = (customMessage || "").trim();
  if (custom && !/[.!?]$/.test(custom)) custom += ".";

  if (!until) {
    return custom || "Bookings are paused right now. Check back soon.";
  }

  const label = until.toLocaleString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: TIMEZONE,
  });
  return custom
    ? `${custom} Check back at ${label}.`
    : `Bookings are paused right now — check back at ${label}.`;
}

module.exports = { getPauseState, setPause, clearPause };
