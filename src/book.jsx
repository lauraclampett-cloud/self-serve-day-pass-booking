/* Booking page. Flow: fill name + email, tick waiver -> POST to the
   accept-waiver function (records the waiver row) -> POST to
   create-checkout (creates a per-booking Square payment link) -> redirect
   to Square. */

const PASS_PRICE_LABEL = "$15"; // keep in sync with PASS_PRICE_CENTS in create-checkout.js

// Optional overnight blackout window, mirroring BOOKING_BLACKOUT_START_HOUR /
// BOOKING_BLACKOUT_END_HOUR on the server (see netlify/functions/lib/time.js
// — disabled there unless both are set). The static frontend can't read
// server env vars, so if you enable it, keep these two in sync by hand.
// Leave both null to disable (matches the server default).
const BLACKOUT_START_HOUR = null;
const BLACKOUT_END_HOUR = null;

function formatHour(hour) {
  const period = hour >= 12 ? "PM" : "AM";
  const twelveHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelveHour} ${period}`;
}

// Adjust the timeZone below to match BUSINESS_TIMEZONE on the server.
function businessHourNow() {
  return Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/New_York" }).format(new Date())
  );
}

function isBookingBlackout() {
  if (BLACKOUT_START_HOUR === null || BLACKOUT_END_HOUR === null) return false;
  const hour = businessHourNow();
  return hour >= BLACKOUT_START_HOUR || hour < BLACKOUT_END_HOUR;
}

function paidRedirect() {
  return new URLSearchParams(window.location.search).get("paid") === "1";
}

function todayLabel() {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function BookPage() {
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [waiver, setWaiver] = React.useState(false);
  const [emailTouched, setEmailTouched] = React.useState(false);
  const [status, setStatus] = React.useState("idle"); // idle | submitting | error
  const [error, setError] = React.useState("");
  const [blackout, setBlackout] = React.useState(isBookingBlackout);
  const [paid] = React.useState(paidRedirect);
  // Manual owner pause (see netlify/functions/lib/pause.js) — unlike the
  // blackout window this can't be computed client-side, so it starts "not
  // paused" and corrects itself once the first check comes back.
  const [pause, setPauseState] = React.useState({ active: false, message: null });

  async function refreshPauseState() {
    try {
      const res = await fetch("/.netlify/functions/pause-status");
      const data = await res.json();
      setPauseState({ active: Boolean(data.active), message: data.message || null });
    } catch {
      // Fail open here — the real enforcement is server-side in
      // create-checkout regardless of what this notice shows.
    }
  }

  // Re-check periodically so someone with the tab open sees the blackout
  // window or a manual pause appear/disappear without needing to refresh.
  React.useEffect(() => {
    refreshPauseState();
    const id = setInterval(() => {
      setBlackout(isBookingBlackout());
      refreshPauseState();
    }, 30000);
    return () => clearInterval(id);
  }, []);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const showEmailError = emailTouched && email.trim() !== "" && !emailOk;
  const canPay = Boolean(name.trim()) && emailOk && waiver && status !== "submitting" && !blackout;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canPay) return;
    setStatus("submitting");
    setError("");
    try {
      const res = await fetch("/.netlify/functions/accept-waiver", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong.");

      const checkoutRes = await fetch("/.netlify/functions/create-checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ waiver_acceptance_id: data.waiver_acceptance_id }),
      });
      const checkoutData = await checkoutRes.json();
      if (!checkoutRes.ok) throw new Error(checkoutData.error || "Something went wrong.");

      window.location.href = checkoutData.url;
    } catch (err) {
      setStatus("error");
      setError(err.message || "Could not start checkout. Please try again.");
    }
  }

  return (
    <React.Fragment>
      <Nav />
      <main className="container book-wrap">
        <div className="book-card">
          <span className="eyebrow">Day Pass</span>
          <h1 className="book-title">Today&rsquo;s pass &mdash; {PASS_PRICE_LABEL}</h1>
          <p className="book-date">{todayLabel()}</p>
          <p className="book-lede">
            One desk for the day. Your access code works from now until it expires
            &mdash; see the confirmation email for the exact time.
          </p>

          {paid ? (
            <div className="book-confirmation">
              <p>
                Payment received &mdash; your access code is on its way to
                your email. It may take a few minutes.
              </p>
            </div>
          ) : pause.active ? (
            <div className="book-blackout-notice">
              <p>{pause.message}</p>
            </div>
          ) : blackout ? (
            <div className="book-blackout-notice">
              <p>
                Bookings are paused overnight, from {formatHour(BLACKOUT_START_HOUR)} to{" "}
                {formatHour(BLACKOUT_END_HOUR)}. Check back at {formatHour(BLACKOUT_END_HOUR)}!
              </p>
            </div>
          ) : (
          <form className="book-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="name">Your name</label>
              <input
                id="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setEmailTouched(true)}
                aria-invalid={showEmailError ? "true" : undefined}
                required
              />
              {showEmailError ? (
                <span className="field-error">Enter a valid email address.</span>
              ) : (
                <span className="field-hint">We&rsquo;ll send your access code here.</span>
              )}
            </div>

            <label className="waiver-check">
              <input
                type="checkbox"
                checked={waiver}
                onChange={(e) => setWaiver(e.target.checked)}
              />
              <span>
                I&rsquo;ve read and agree to the{" "}
                <a href="policy.html" target="_blank" rel="noreferrer">
                  Terms &amp; Waiver
                </a>
                .
              </span>
            </label>

            {status === "error" && <p className="book-error">{error}</p>}

            <button type="submit" className="btn btn-primary book-pay" disabled={!canPay}>
              {status === "submitting"
                ? "One moment…"
                : `Pay ${PASS_PRICE_LABEL} & get today’s code`}
            </button>
            <p className="book-fineprint">
              You&rsquo;ll be taken to Square to pay. No account needed.
            </p>
          </form>
          )}
        </div>
      </main>
      <Footer />
    </React.Fragment>
  );
}

window.BookPage = BookPage;
