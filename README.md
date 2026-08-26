# Self-Serve Day-Pass Booking Template

A working reference implementation for a self-service space (coworking, studio, gym, etc.) that sells single-day access passes online, with no staff required at check-in. A customer pays, gets a real-time door/access code by email, and can get in immediately — no membership, no human in the loop.

Built and battle-tested against a real production deployment (real payments, a real smart lock, a real customer) before being extracted into this generic template.

## How it works

```mermaid
flowchart TD
    A["Lands on yourbusiness.com"] --> B["Goes to /book.html"]
    B --> C["Enters name + email"]
    C -.->|"opens in new tab"| T["/policy.html — Terms & Waiver"]
    C --> D["Checks waiver box (required to enable Pay)"]
    D --> E["Clicks Pay"]

    E --> F["POST /accept-waiver"]
    F --> F1[("waiver_acceptances row saved:<br/>name, email, IP, waiver version")]

    F --> G["POST /create-checkout"]
    G --> G0{"Blackout window active?<br/>(optional, off by default)"}
    G0 -->|"yes"| G0a["Show blackout error — no charge attempted"]
    G0 -->|"no"| G1{"Owner manually paused?<br/>(/pause page)"}
    G1 -->|"yes"| G1a["Show pause message — no charge attempted"]
    G1 -->|"no"| G2{"Capacity check:<br/>confirmed passes today &gt;= DAILY_CAPACITY?"}
    G2 -->|"sold out"| G3["Show 'sold out' error — no charge attempted"]
    G2 -->|"OK"| H["Square payment link created,<br/>tagged with waiver id as reference_id"]

    H --> I["Customer redirected to Square hosted checkout"]
    I --> J["Customer pays"]
    J --> J1["Redirected back to your site:<br/>'payment received, code is on its way'"]
    J1 --> K["Square sends payment.updated webhook"]

    K --> L{"Signature valid?"}
    L -->|"no"| L1["401 rejected, logged — ignored"]
    L -->|"yes"| M{"Already processed?<br/>(processed_payments PK)"}
    M -->|"duplicate delivery"| M1["200 OK, no-op — stops retries from double-booking"]
    M -->|"new"| N{"Capacity backstop<br/>(race-condition check)"}

    N -->|"sold out after payment"| N1["Booking marked failed<br/>Alert Owner: refund needed"]
    N -->|"OK"| O{"Create Seam access code"}
    O -->|"Seam API fails"| O1["Booking marked failed<br/>Alert Owner: create code manually"]
    O -->|"success"| P{"Save confirmed booking<br/>to Supabase"}

    P -->|"DB write fails"| P1["Alert Owner: code is real,<br/>give it to customer manually"]
    P -->|"success"| Q{"Email code via Resend"}
    Q -->|"send fails"| Q1["Alert Owner: booking confirmed,<br/>notify customer manually"]
    Q -->|"success"| R["Customer receives access code by email"]

    style G0a fill:#fde2e2,color:#111
    style G1a fill:#fde2e2,color:#111
    style G3 fill:#fde2e2,color:#111
    style L1 fill:#fde2e2,color:#111
    style M1 fill:#fff3cd,color:#111
    style N1 fill:#fde2e2,color:#111
    style O1 fill:#fde2e2,color:#111
    style P1 fill:#fde2e2,color:#111
    style Q1 fill:#fde2e2,color:#111
    style R fill:#d9f2e3,color:#111
```

Pink boxes are failure paths that page the business owner by email with enough detail to fix manually (refund, hand-deliver a code, etc.) — nothing fails silently. The yellow box is the one deliberately *quiet* failure: a duplicate webhook delivery is expected (Square retries), so it just gets ignored rather than alerting anyone.

## Stack

- **Frontend**: plain HTML + React, loaded via CDN `<script>` tags with Babel Standalone for JSX — no build step, no bundler. Open `index.html` in a browser and it just works.
- **Backend**: Netlify Functions (Node).
- **Database**: Supabase (Postgres), with Row Level Security locking every table to the backend's `service_role` key only — the browser's public key can't read or write any of this data.
- **Payments**: Square (Payment Links API + webhooks).
- **Smart lock**: Seam (a unified API across many lock brands).
- **Email**: Resend.

## Design decisions worth knowing before you change anything

- **Dedupe happens before anything else in the webhook.** The insert into `processed_payments` is the very first side effect, specifically so a retried webhook can't race past it and create a second door code. Don't reorder this.
- **Capacity is checked twice.** Once before payment (`create-checkout`, blocks the customer from paying for a slot that doesn't exist) and once after (`square-webhook`, a backstop for the rare case of two people paying at the same instant). The first check is what actually protects customers from wasting money; the second is a safety net, not the primary mechanism.
- **Timezone math uses Luxon, not hand-rolled offset arithmetic.** `lib/time.js` computes "the next daily cutoff" correctly across DST transitions. If you ever touch this file, re-verify against a spring-forward and a fall-back date before trusting it — this is exactly the kind of code that looks right until the one week a year it isn't.
- **The Seam device is pinned by `SEAM_DEVICE_ID`, not searched for.** If your Seam workspace ever has more than one lock, you want an explicit, known device — not "whichever one the API happens to list first."
- **The blackout/pause/capacity checks in `create-checkout` run cheapest-first.** The blackout window is a pure client-independent time check (no DB call) so it runs before the manual pause and capacity checks, which both hit Supabase. None of the three re-check inside the webhook — once someone's paid, the booking goes through; these only ever block *new* checkout attempts.
- **RLS is enabled with no policies.** That means the anon/public Supabase key gets zero access to any of these tables; only the secret `service_role` key (used only in Netlify Functions, never shipped to the browser) can touch them. This matters because these tables hold names, emails, IP addresses, and door codes.

## Setup

1. **Supabase** — create a project, then run `supabase/schema.sql` in the SQL Editor. Note: tables created via raw SQL don't get RLS enabled automatically the way the Table Editor GUI does — this schema handles that explicitly, but if you ever add a table by hand, remember to do the same.
2. **Square** — create a developer app at [developer.squareup.com](https://developer.squareup.com/apps). Start in the Sandbox tab for testing (free, fake money). Create a webhook subscription pointed at `https://your-site.netlify.app/.netlify/functions/square-webhook`, subscribed to `payment.updated` only.
3. **Seam** — create a workspace at [console.seam.co](https://console.seam.co) (a sandbox workspace is free and comes with virtual test locks — good for building against before you have real hardware). Connect your real lock via a Connect Webview once you're ready for production.
4. **Resend** — create an account at [resend.com](https://resend.com), grab an API key. You can test with the shared `onboarding@resend.dev` sender (delivers only to your own account's email), but verify your own domain before handling real customers, or every email risks landing in spam.
5. Copy `.env.example` to `.env`, fill in real values. See the comments in that file for exactly where each one comes from.
6. Deploy to Netlify. Set the same environment variables in Site configuration → Environment variables (local `.env` is never read by the deployed site).

## Customize for your business

- **Name**: `BUSINESS_NAME` env var (used in emails) — also edit the constant directly in `src/shared.jsx` (used in the page UI).
- **Price**: `PASS_PRICE_CENTS` env var, and the display price in `src/book.jsx` (`PASS_PRICE_LABEL`) — keep both in sync.
- **Daily capacity**: `DAILY_CAPACITY` env var.
- **Access window**: `BUSINESS_TIMEZONE` and `BUSINESS_CUTOFF_HOUR` — e.g. defaults give "now until 6am your time, next occurrence."
- **Overnight (or any recurring) blackout window**: `BOOKING_BLACKOUT_START_HOUR` / `BOOKING_BLACKOUT_END_HOUR` block new bookings during a recurring window — off by default. If you turn it on, also update the matching constants in `src/book.jsx` (the static frontend can't read server env vars).
- **Manual pause**: `pause.html` is an unlisted, password-protected page (`PAUSE_ADMIN_SECRET`) for pausing new bookings on demand — a quick errand, a vacation, maintenance — with a duration preset or "until I resume it," plus an optional custom message. Independent of the blackout window above.
- **Terms & Waiver copy**: `src/policy.jsx` is a structural starting point (self-service access, assumption of risk, release of liability, etc.), not finished legal text — see the warning at the top of that file.

## What's deliberately not included

This is the reusable core, not a full product. Left out on purpose:

- No membership/recurring billing, no desk selection, no waitlist — all straightforward to add on top of this, not included here to keep the template focused. The one bit of "admin" here is the single-toggle `pause.html` page (see above) — not a full dashboard.
- The confirmation email is minimal (code + expiry time). Add wifi details, house rules, parking info, an emergency contact, etc. in `square-webhook.js` if you want a fuller email.
- No SMS. Failure alerts and confirmation emails both go through Resend. Swap in Twilio (or similar) in `lib/alert-owner.js` if you'd rather be texted.

## License

MIT — see [LICENSE](LICENSE).
