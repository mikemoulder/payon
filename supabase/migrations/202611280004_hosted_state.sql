-- State that lived in memory or on local disk, moved into Postgres for serverless hosting,
-- where no instance keeps memory or files between requests.
--
-- 1. The Tollmark demo shop's order book. Tollmark stands in for a merchant's own store, and a
--    real store would keep orders in its own database; the demo borrows a table here so it needs no
--    second database. Only the service role reads or writes it.
-- 2. The shared demo store's withdrawal ledger, so its 20 USDC-an-hour limit holds across every
--    server instance instead of per instance.

create table public.tollmark_orders (
  payment_id uuid primary key,
  item text not null check (item ~ '^[a-z0-9-]{1,40}$'),
  size text not null check (size ~ '^[A-Z]{1,3}$'),
  amount bigint not null check (amount > 0),
  checkout_url text not null check (checkout_url ~ '^https?://'),
  created_at timestamptz not null default now(),
  packed_at timestamptz,
  signature text check (signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$')
);

create table public.demo_withdrawals (
  id bigint generated always as identity primary key,
  amount bigint not null check (amount > 0),
  at timestamptz not null default now()
);
create index demo_withdrawals_recent on public.demo_withdrawals (at desc);

alter table public.tollmark_orders enable row level security;
alter table public.demo_withdrawals enable row level security;
revoke all on public.tollmark_orders, public.demo_withdrawals from anon, authenticated;
grant all on public.tollmark_orders, public.demo_withdrawals to service_role;

-- Records a demo withdrawal only if the last hour's total plus this one stays within the limit.
-- The advisory lock makes concurrent calls take turns, so two withdrawals cannot both squeeze in.
create function public.reserve_demo_withdrawal(p_amount bigint, p_limit bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  spent bigint;
begin
  if p_amount <= 0 or p_limit <= 0 then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtext('demo_withdrawals'));
  select coalesce(sum(amount), 0) into spent from public.demo_withdrawals where at > now() - interval '1 hour';
  if spent + p_amount > p_limit then
    return false;
  end if;
  insert into public.demo_withdrawals (amount) values (p_amount);
  return true;
end;
$$;

revoke all on function public.reserve_demo_withdrawal(bigint, bigint) from public, anon, authenticated;
grant execute on function public.reserve_demo_withdrawal(bigint, bigint) to service_role;
