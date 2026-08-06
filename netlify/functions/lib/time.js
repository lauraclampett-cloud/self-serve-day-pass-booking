// Computes "the next daily cutoff time" (e.g. 6:00 AM) in your business's
// local timezone, from a given instant.
//
// Netlify Functions run in UTC, so naive Date.setHours(6) would compute
// 6am UTC, not 6am in your timezone. Uses Luxon (which wraps the platform's
// IANA timezone database) instead of hand-rolled DST math — don't replace
// this with manual offset arithmetic, DST transitions will break it.
//
// Configure via env vars:
//   BUSINESS_TIMEZONE    — IANA timezone name, e.g. "America/New_York" (default)
//   BUSINESS_CUTOFF_HOUR — hour of day (0-23) passes expire at, default 6
const { DateTime } = require("luxon");

const TIMEZONE = process.env.BUSINESS_TIMEZONE || "America/New_York";
const CUTOFF_HOUR = Number(process.env.BUSINESS_CUTOFF_HOUR ?? 6);

function nextDailyCutoff(fromJsDate = new Date()) {
  const now = DateTime.fromJSDate(fromJsDate, { zone: TIMEZONE });
  let target = now.set({ hour: CUTOFF_HOUR, minute: 0, second: 0, millisecond: 0 });
  if (now >= target) target = target.plus({ days: 1 });
  return target.toJSDate();
}

module.exports = { nextDailyCutoff, TIMEZONE, CUTOFF_HOUR };
