/* Owner-only booking pause toggle. Not linked from Nav — reached directly
   at pause.html. Guarded by a shared secret (see
   netlify/functions/set-pause.js), not a full login system, since this
   template assumes a single owner. */

function PausePage() {
  const [secret, setSecret] = React.useState(() => {
    try {
      return localStorage.getItem("pauseSecret") || "";
    } catch {
      return "";
    }
  });
  const [status, setStatus] = React.useState(null); // null while loading
  const [duration, setDuration] = React.useState("30");
  const [customMinutes, setCustomMinutes] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  async function refreshStatus() {
    try {
      const res = await fetch("/.netlify/functions/pause-status");
      const data = await res.json();
      setStatus({ active: Boolean(data.active), message: data.message || null });
    } catch {
      setStatus(null);
    }
  }

  React.useEffect(() => {
    refreshStatus();
  }, []);

  async function callSetPause(body) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/.netlify/functions/set-pause", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ secret, ...body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong.");
      try {
        localStorage.setItem("pauseSecret", secret);
      } catch {
        // localStorage can throw in private/locked-down browsers — harmless,
        // it just means re-entering the password next visit.
      }
      setStatus({ active: Boolean(data.active), message: data.message || null });
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  function handlePause(e) {
    e.preventDefault();
    const minutes =
      duration === "indefinite" ? null : duration === "custom" ? Number(customMinutes) : Number(duration);
    callSetPause({ action: "pause", minutes, message });
  }

  function handleResume() {
    callSetPause({ action: "resume" });
  }

  return (
    <React.Fragment>
      <Nav />
      <main className="container book-wrap">
        <div className="book-card">
          <span className="eyebrow">Owner Only</span>
          <h1 className="book-title">Booking pause</h1>
          <p className="book-lede">
            Temporarily stop new bookings &mdash; for a quick errand, or
            longer if you&rsquo;re away.
          </p>

          {status && (
            <div className="pause-status-banner">
              <p>{status.active ? status.message : "Bookings are open right now."}</p>
            </div>
          )}

          <form className="book-form" onSubmit={handlePause}>
            <div className="field">
              <label htmlFor="secret">Password</label>
              <input
                id="secret"
                type="password"
                autoComplete="current-password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="duration">Pause for</label>
              <select id="duration" value={duration} onChange={(e) => setDuration(e.target.value)}>
                <option value="15">15 minutes</option>
                <option value="30">30 minutes</option>
                <option value="60">1 hour</option>
                <option value="120">2 hours</option>
                <option value="custom">Custom minutes&hellip;</option>
                <option value="indefinite">Until I resume it (e.g. vacation)</option>
              </select>
            </div>

            {duration === "custom" && (
              <div className="field">
                <label htmlFor="customMinutes">Minutes</label>
                <input
                  id="customMinutes"
                  type="number"
                  min="1"
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="message">Custom message (optional)</label>
              <textarea
                id="message"
                placeholder="e.g. Closed for maintenance, back soon!"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>

            {error && <p className="book-error">{error}</p>}

            <button type="submit" className="btn btn-primary book-pay" disabled={busy}>
              {busy ? "One moment…" : "Pause bookings"}
            </button>
          </form>

          {status && status.active && (
            <button
              type="button"
              className="btn btn-ghost pause-resume-btn"
              onClick={handleResume}
              disabled={busy}
            >
              Resume bookings now
            </button>
          )}
        </div>
      </main>
      <Footer />
    </React.Fragment>
  );
}

window.PausePage = PausePage;
