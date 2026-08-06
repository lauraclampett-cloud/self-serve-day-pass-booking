/* Booking page. Flow: fill name + email, tick waiver -> POST to the
   accept-waiver function (records the waiver row) -> POST to
   create-checkout (creates a per-booking Square payment link) -> redirect
   to Square. */

const PASS_PRICE_LABEL = "$15"; // keep in sync with PASS_PRICE_CENTS in create-checkout.js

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

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const showEmailError = emailTouched && email.trim() !== "" && !emailOk;
  const canPay = Boolean(name.trim()) && emailOk && waiver && status !== "submitting";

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
        </div>
      </main>
      <Footer />
    </React.Fragment>
  );
}

window.BookPage = BookPage;
