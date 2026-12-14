-- PayOn (customer app). One payment may be in flight for a bill at a time.
--
-- A bill is a signed token and lives in its QR code, so it needs no row of its own. This
-- table holds only the claim taken when a signed payment is sent. The primary key is what
-- stops two phones paying the same bill at once. The payment itself is always read from Solana.
create table public.pay_submissions (
  bill_id text primary key check (bill_id ~ '^[0-9a-f]{64}$'),
  signature text not null check (signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
  last_valid_block_height bigint not null check (last_valid_block_height > 0),
  created_at timestamptz not null default now()
);

-- Only PayOn's server reads or writes claims, with the secret key.
alter table public.pay_submissions enable row level security;
revoke all on public.pay_submissions from anon, authenticated;
grant select, insert, update on public.pay_submissions to service_role;
