// Counts how many day passes are already confirmed for a given pass-day.
//
// All passes bought within the same daily-cutoff cycle share an identical
// `ends_at` cutoff (see lib/time.js), so comparing ends_at equality is a
// simpler and less error-prone boundary than reasoning about calendar dates.
//
// Configure via env var:
//   DAILY_CAPACITY — max confirmed passes per day, default 7
const DAILY_CAP = Number(process.env.DAILY_CAPACITY ?? 7);

async function confirmedCountForCutoff(supabase, endsAtIso) {
  const { count, error } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("status", "confirmed")
    .eq("ends_at", endsAtIso);

  if (error) throw new Error(`Capacity check failed: ${error.message}`);
  return count ?? 0;
}

async function isSoldOut(supabase, endsAtIso) {
  const count = await confirmedCountForCutoff(supabase, endsAtIso);
  return count >= DAILY_CAP;
}

module.exports = { DAILY_CAP, confirmedCountForCutoff, isSoldOut };
