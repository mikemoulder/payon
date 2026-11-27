-- Direct payments to the merchant's settlement wallet from the printed store sign.
--
-- The sign carries only the wallet address, so a customer can pay any amount of USDC
-- or SOL from any Solana wallet. Those payments have no checkout to match. The server
-- scans the wallet and its canonical USDC account for finalized incoming transfers
-- and records each one here, exactly as it arrived on chain. Transfers that a
-- checkout already verified are excluded when activity is read, so a sale never
-- appears twice.

create table public.wallet_deposits (
  merchant_id uuid not null references public.merchants(id),
  signature text not null check (signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
  asset text not null check (asset in ('USDC', 'SOL')),
  base_units bigint not null check (base_units > 0),
  source text check (source ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  slot bigint not null check (slot >= 0),
  block_time timestamptz,
  recorded_at timestamptz not null default now(),
  primary key (merchant_id, signature, asset)
);
create index wallet_deposits_recent on public.wallet_deposits (merchant_id, slot desc);

-- One row per merchant: where each address scan stopped, and when it last ran.
create table public.wallet_scans (
  merchant_id uuid primary key references public.merchants(id),
  wallet_cursor text check (wallet_cursor ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
  token_cursor text check (token_cursor ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
  scanned_at timestamptz not null default 'epoch'
);

alter table public.wallet_deposits enable row level security;
alter table public.wallet_scans enable row level security;
revoke all on public.wallet_deposits, public.wallet_scans from anon, authenticated;
grant select on public.wallet_deposits to authenticated;
grant all on public.wallet_deposits, public.wallet_scans to service_role;

create policy deposit_owner_read on public.wallet_deposits for select to authenticated using (
  exists (select 1 from public.merchants m where m.id = merchant_id and m.owner_id = (select auth.uid()))
);

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.wallet_deposits;
  end if;
end;
$$;
