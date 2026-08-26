// Time logic for the booking window: when access codes expire, and when new
// bookings are allowed at all.
//
// Netlify Functions run in UTC, so naive Date.setHours(N) would compute N:00
// UTC, not N:00 in your timezone. Uses Luxon (which wraps the platform's IANA
// timezone database) instead of hand-rolled DST math — don't replace this
// with manual offset arithmetic, DST transitions will break it.
//
// Configure via env vars:
//   BUSINESS_TIMEZONE           — IANA timezone name, e.g. "America/New_York" (default)
//   BUSINESS_CUTOFF_HOUR        — hour of day (0-23) passes expire at, default 6
//   BOOKING_BLACKOUT_START_HOUR — hour (0-23) new bookings stop, default none (disabled)
//   BOOKING_BLACKOUT_END_HOUR   — hour (0-23) new bookings resume, default none (disabled)
//
// The blackout window is optional — useful if you want to prevent bookings
// during hours nobody should be arriving (e.g. late night), independent of
// when an already-issued access code expires. Leave both hours unset to
// disable it entirely.
const { DateTime } = require("luxon");

const TIMEZONE = process.env.BUSINESS_TIMEZONE || "America/New_York";
const CUTOFF_HOUR = Number(process.env.BUSINESS_CUTOFF_HOUR ?? 6);

const BLACKOUT_START_HOUR =
  process.env.BOOKING_BLACKOUT_START_HOUR !== undefined
    ? Number(process.env.BOOKING_BLACKOUT_START_HOUR)
    : null;
const BLACKOUT_END_HOUR =
  process.env.BOOKING_BLACKOUT_END_HOUR !== undefined ? Number(process.env.BOOKING_BLACKOUT_END_HOUR) : null;

function nextDailyCutoff(fromJsDate = new Date()) {
  const now = DateTime.fromJSDate(fromJsDate, { zone: TIMEZONE });
  let target = now.set({ hour: CUTOFF_HOUR, minute: 0, second: 0, millisecond: 0 });
  if (now >= target) target = target.plus({ days: 1 });
  return target.toJSDate();
}

function isBookingBlackout(fromJsDate = new Date()) {
  if (BLACKOUT_START_HOUR === null || BLACKOUT_END_HOUR === null) return false;
  const hour = DateTime.fromJSDate(fromJsDate, { zone: TIMEZONE }).hour;
  return hour >= BLACKOUT_START_HOUR || hour < BLACKOUT_END_HOUR;
}

// "23" -> "11 PM", "5" -> "5 AM". Used to build a blackout message that
// stays correct if you change the configured hours.
function formatHour(hour) {
  const period = hour >= 12 ? "PM" : "AM";
  const twelveHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelveHour} ${period}`;
}

module.exports = {
  nextDailyCutoff,
  isBookingBlackout,
  formatHour,
  TIMEZONE,
  CUTOFF_HOUR,
  BLACKOUT_START_HOUR,
  BLACKOUT_END_HOUR,
};
