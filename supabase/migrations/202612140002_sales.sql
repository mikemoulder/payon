-- Sales paid with any token. A shop prices an order in its own currency, the customer pays with whatever token
-- they hold, and the merchant's wallet receives exact USDC. PayOn's payment server writes these rows; the
-- merchant dashboard reads them. Devnet rows are practice sales and are never added to real money.
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id),
  idempotency_key text not null check (length(idempotency_key) between 10 and 128),
  order_reference text check (length(order_reference) <= 100),
  network text not null check (network in ('mainnet', 'devnet')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  fiat_minor bigint not null check (fiat_minor > 0),
  usdc bigint not null check (usdc > 0),
  -- The signed bill the customer is paying now, and its SHA-256. A sale keeps one bill at a time.
  bill_token text not null check (length(bill_token) <= 240),
  bill_id text not null unique check (bill_id ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'confirming', 'paid')),
  signature text unique check (signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
  payer text check (payer ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  paid_symbol text check (length(paid_symbol) <= 20),
  paid_amount numeric check (paid_amount >= 0),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (merchant_id, idempotency_key),
  check (status = 'open' or signature is not null)
);
create index sales_recent on public.sales (merchant_id, created_at desc);
alter table public.sales enable row level security;
revoke all on public.sales from anon, authenticated;
grant select, insert, update on public.sales to service_role;
