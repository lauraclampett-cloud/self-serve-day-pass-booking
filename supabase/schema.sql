-- Self-serve day-pass booking — data layer
-- Run this in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Tables are created in dependency order (a table is created before anything
-- that references it).

-- =========================================================================
-- 1. waiver_acceptances
--    An immutable log: one row every time someone accepts the liability
--    waiver. Bookings point at the specific acceptance that covered them,
--    so you can always prove which waiver version a customer agreed to.
-- =========================================================================
create table if not exists public.waiver_acceptances (
  id              uuid primary key default gen_random_uuid(),
  name            text,
  email           text,
  waiver_version  text,
  ip_address      text,
  accepted_at     timestamptz not null default now()
);

-- =========================================================================
-- 2. bookings
--    The core record: one row per reservation. Carries the whole lifecycle
--    from "pending" through payment, waiver, and the Seam door code.
-- =========================================================================
create table if not exists public.bookings (
  id                    uuid primary key default gen_random_uuid(),
  name                  text,
  email                 text,
  starts_at             timestamptz,
  ends_at               timestamptz,
  -- constrained to the four known states; anything else is rejected
  status                text not null default 'pending'
                          check (status in ('pending', 'confirmed', 'cancelled', 'failed')),
  waiver_acceptance_id  uuid references public.waiver_acceptances (id),
  square_payment_id     text,
  seam_code_id          text,
  door_pin              text,
  created_at            timestamptz not null default now(),
  confirmed_at          timestamptz
);

-- =========================================================================
-- 3. processed_payments
--    Idempotency guard for the Square webhook. The PRIMARY KEY on
--    square_payment_id means a second webhook for the same payment fails to
--    insert (duplicate key) instead of creating a second booking. That
--    failed insert is your signal to skip — Square retries webhooks.
-- =========================================================================
create table if not exists public.processed_payments (
  square_payment_id  text primary key,
  booking_id         uuid references public.bookings (id),
  processed_at       timestamptz not null default now()
);

-- =========================================================================
-- 4. booking_pause
--    Single-row switch (id is always 1) letting the owner manually block new
--    bookings on demand — stepping away for a bit, a vacation, maintenance,
--    whatever — on top of the optional scheduled blackout window.
--    paused_until is optional; when null the pause holds until manually
--    resumed via the /pause page.
-- =========================================================================
create table if not exists public.booking_pause (
  id            int primary key default 1 check (id = 1),
  paused        boolean not null default false,
  paused_until  timestamptz,
  message       text,
  updated_at    timestamptz not null default now()
);

insert into public.booking_pause (id, paused)
values (1, false)
on conflict (id) do nothing;

-- =========================================================================
-- Row Level Security
-- IMPORTANT: tables created via raw SQL do NOT get RLS enabled automatically
-- (only the Table Editor GUI does that). Without RLS, these tables are
-- readable through the public API with the anon key — and these rows hold
-- names, emails, IP addresses, and door PINs. So we enable RLS explicitly.
--
-- With RLS ON and no policies: the anon/authenticated keys get ZERO access,
-- and only the secret service_role key (which bypasses RLS) can read/write.
-- That is exactly the backend-only model you want. Do NOT add a policy
-- unless you deliberately want the browser to touch these tables.
-- =========================================================================
alter table public.waiver_acceptances enable row level security;
alter table public.bookings           enable row level security;
alter table public.processed_payments enable row level security;
alter table public.booking_pause      enable row level security;

-- =========================================================================
-- Grants
-- With "Automatically expose new tables" OFF (recommended), new tables get
-- NO Data API grants by default — including for the backend's service_role.
-- So grant service_role explicitly. anon/authenticated are intentionally left
-- with nothing, so these tables are unreachable with the public key even
-- before RLS is considered.
-- =========================================================================
grant all privileges on public.waiver_acceptances to service_role;
grant all privileges on public.bookings           to service_role;
grant all privileges on public.processed_payments to service_role;
grant all privileges on public.booking_pause      to service_role;
