# Self-Serve Day-Pass Booking Template

A working reference implementation for a self-service space (coworking, studio, gym, etc.) that sells single-day access passes online, with no staff required at check-in. A customer pays, gets a real-time door/access code by email, and can get in immediately — no membership, no human in the loop.

Built and battle-tested against a real production deployment (real payments, a real smart lock, a real customer) before being extracted into this generic template.

## How it works

```
Customer fills out /book
      │
      ▼
POST /accept-waiver ──► writes a waiver_acceptances row
      │
      ▼
POST /create-checkout ──► checks capacity, creates a Square payment link
      │                    tagged with the waiver's id as order.reference_id
      ▼
Customer pays on Square's hosted checkout
      │
      ▼
Square sends payment.updated ──► POST /square-webhook
      │
      ├─ verifies the webhook signature
      ├─ dedupes on square_payment_id (Square retries webhooks — this
      │  stops a retry from creating a second booking/code)
      ├─ re-checks capacity as a backstop (rare race condition: two
      │  people paying for the last spot in the same instant)
      ├─ creates a time-bound access code via Seam (a smart-lock API
      │  that supports Schlage, Yale, Kwikset, and others)
      ├─ writes the confirmed booking to Supabase
      └─ emails the customer their code via Resend
```

If anything fails partway through, the booking gets marked `failed` and an alert email goes to the business owner with enough detail to fix it manually (usually: issue a refund, or hand-deliver a code). Nothing fails silently.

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
- **Terms & Waiver copy**: `src/policy.jsx` is a structural starting point (self-service access, assumption of risk, release of liability, etc.), not finished legal text — see the warning at the top of that file.

## What's deliberately not included

This is the reusable core, not a full product. Left out on purpose:

- No membership/recurring billing, no admin dashboard, no desk selection, no waitlist — all straightforward to add on top of this, not included here to keep the template focused.
- The confirmation email is minimal (code + expiry time). Add wifi details, house rules, parking info, an emergency contact, etc. in `square-webhook.js` if you want a fuller email.
- No SMS. Failure alerts and confirmation emails both go through Resend. Swap in Twilio (or similar) in `lib/alert-owner.js` if you'd rather be texted.

## License

MIT — see [LICENSE](LICENSE).
