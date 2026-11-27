create table public.merchants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  name text not null check (length(btrim(name)) between 1 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  recipient text not null check (recipient ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  store_key_hash text unique check (store_key_hash ~ '^[0-9a-f]{64}$'),
  unique (owner_id),
  unique (recipient)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id),
  merchant_name text not null,
  recipient text not null,
  channel text not null check (channel in ('counter', 'online')),
  base_units bigint not null check (base_units between 1 and 1000000000),
  order_reference text check (length(order_reference) <= 100),
  idempotency_key text not null check (length(idempotency_key) between 10 and 128),
  status text not null default 'open' check (status in ('open', 'confirming', 'paid', 'review')),
  signature text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  unique (merchant_id, idempotency_key)
);

create index payments_merchant_activity on public.payments (merchant_id, created_at desc, id desc);

create table public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id),
  payer_user_id uuid not null references auth.users(id),
  payer text not null check (payer ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  recipient text not null,
  base_units bigint not null,
  issued_slot bigint not null check (issued_slot >= 0),
  status text not null default 'reserved' check (status in ('reserved', 'verified', 'review')),
  observed_signature text check (observed_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
  checked_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index attempts_unresolved_payment on public.payment_attempts (payment_id)
  where status in ('reserved', 'review');
create unique index attempts_unresolved_tuple on public.payment_attempts (payer, recipient, base_units)
  where status in ('reserved', 'review');
create index attempts_pending_checks on public.payment_attempts (checked_at nulls first, created_at)
  where status = 'reserved';

create table public.verified_transfers (
  signature text primary key check (signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
  payment_id uuid not null unique references public.payments(id),
  attempt_id uuid not null unique references public.payment_attempts(id),
  slot bigint not null,
  recorded_at timestamptz not null default now()
);

alter table public.merchants enable row level security;
alter table public.payments enable row level security;
alter table public.payment_attempts enable row level security;
alter table public.verified_transfers enable row level security;

revoke all on public.merchants, public.payments, public.payment_attempts, public.verified_transfers from anon, authenticated;
grant select (id, name, slug, recipient) on public.merchants to authenticated;
grant select (id, merchant_id, merchant_name, channel, base_units, status, signature, created_at, expires_at, order_reference) on public.payments to authenticated;
grant all on public.merchants, public.payments, public.payment_attempts, public.verified_transfers to service_role;

create policy merchant_owner_read on public.merchants for select to authenticated using ((select auth.uid()) = owner_id);
create policy payment_owner_read on public.payments for select to authenticated using (
  exists (select 1 from public.merchants m where m.id = merchant_id and m.owner_id = (select auth.uid()))
);
-- Keep policy columns readable without exposing the store key digest.
grant select (owner_id) on public.merchants to authenticated;

create function public.create_checkout(
  p_merchant uuid, p_channel text, p_base_units bigint, p_order_reference text, p_idempotency_key text
) returns public.payments language plpgsql set search_path = '' as $$
declare
  result public.payments;
  merchant public.merchants;
begin
  select * into merchant from public.merchants where id = p_merchant for update;
  if not found then raise exception 'merchant_missing' using errcode = 'P0001'; end if;
  select * into result from public.payments
    where merchant_id = p_merchant and idempotency_key = p_idempotency_key;
  if found then
    if (result.channel, result.base_units, result.order_reference) is distinct from
       (p_channel, p_base_units, p_order_reference) then
      raise exception 'idempotency_conflict' using errcode = 'P0001';
    end if;
    return result;
  end if;
  insert into public.payments (merchant_id, merchant_name, recipient, channel, base_units, order_reference, idempotency_key)
    values (merchant.id, merchant.name, merchant.recipient, p_channel, p_base_units, p_order_reference, p_idempotency_key)
    returning * into result;
  return result;
end;
$$;

create function public.reserve_checkout(p_payment uuid, p_user uuid, p_payer text, p_issued_slot bigint)
returns public.payment_attempts language plpgsql set search_path = '' as $$
declare
  payment public.payments;
  attempt public.payment_attempts;
begin
  select * into payment from public.payments where id = p_payment for update;
  if not found then raise exception 'payment_missing' using errcode = 'P0001'; end if;
  if payment.status <> 'open' or payment.expires_at <= now() then
    raise exception 'payment_unavailable' using errcode = 'P0001';
  end if;
  if payment.recipient = p_payer then raise exception 'self_payment' using errcode = 'P0001'; end if;
  insert into public.payment_attempts (payment_id, payer_user_id, payer, recipient, base_units, issued_slot)
    values (p_payment, p_user, p_payer, payment.recipient, payment.base_units, p_issued_slot)
    returning * into attempt;
  update public.payments set status = 'confirming' where id = p_payment;
  return attempt;
end;
$$;

create function public.confirm_checkout(p_attempt uuid, p_signature text, p_slot bigint, p_block_time bigint)
returns public.payments language plpgsql set search_path = '' as $$
declare
  payment public.payments;
  attempt public.payment_attempts;
begin
  select * into attempt from public.payment_attempts where id = p_attempt;
  if not found then raise exception 'attempt_missing' using errcode = 'P0001'; end if;
  select * into payment from public.payments where id = attempt.payment_id for update;
  if payment.status = 'paid' then
    if payment.signature = p_signature then return payment; end if;
    raise exception 'payment_already_paid' using errcode = 'P0001';
  end if;
  if p_slot <= attempt.issued_slot then raise exception 'transaction_predates_attempt' using errcode = 'P0001'; end if;
  if attempt.status <> 'reserved' then return payment; end if;
  if p_block_time is null or to_timestamp(p_block_time) > payment.expires_at then
    update public.payment_attempts set status = 'review' where id = p_attempt;
    update public.payments set status = 'review' where id = payment.id returning * into payment;
    return payment;
  end if;
  insert into public.verified_transfers (signature, payment_id, attempt_id, slot)
    values (p_signature, payment.id, p_attempt, p_slot);
  update public.payment_attempts set status = 'verified' where id = p_attempt;
  update public.payments set status = 'paid', signature = p_signature where id = payment.id returning * into payment;
  return payment;
end;
$$;

revoke all on function public.create_checkout(uuid, text, bigint, text, text) from public, anon, authenticated;
revoke all on function public.reserve_checkout(uuid, uuid, text, bigint) from public, anon, authenticated;
revoke all on function public.confirm_checkout(uuid, text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.create_checkout(uuid, text, bigint, text, text) to service_role;
grant execute on function public.reserve_checkout(uuid, uuid, text, bigint) to service_role;
grant execute on function public.confirm_checkout(uuid, text, bigint, bigint) to service_role;

create table public.wallet_challenges (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id),
  address text not null check (address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  message text not null,
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  consumed_at timestamptz
);

create table public.merchant_wallet_links (
  merchant_id uuid primary key references public.merchants(id),
  address text not null unique,
  verified_at timestamptz not null default now()
);

alter table public.wallet_challenges enable row level security;
alter table public.merchant_wallet_links enable row level security;
revoke all on public.wallet_challenges, public.merchant_wallet_links from anon, authenticated;
grant all on public.wallet_challenges, public.merchant_wallet_links to service_role;

create function public.complete_wallet_link(p_merchant uuid, p_challenge uuid)
returns public.merchant_wallet_links language plpgsql set search_path = '' as $$
declare
  challenge public.wallet_challenges;
  result public.merchant_wallet_links;
begin
  update public.wallet_challenges set consumed_at = now()
    where id = p_challenge and merchant_id = p_merchant and consumed_at is null and expires_at > now()
    returning * into challenge;
  if not found then raise exception 'challenge_unavailable' using errcode = 'P0001'; end if;
  insert into public.merchant_wallet_links (merchant_id, address)
    values (p_merchant, challenge.address)
    on conflict (merchant_id) do update set address = excluded.address, verified_at = now()
    returning * into result;
  return result;
end;
$$;
revoke all on function public.complete_wallet_link(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_wallet_link(uuid, uuid) to service_role;

create function public.create_public_checkout(p_slug text, p_base_units bigint, p_idempotency_key text)
returns public.payments language plpgsql set search_path = '' as $$
declare
  v_merchant_id uuid;
  existing uuid;
  recent integer;
begin
  select id into v_merchant_id from public.merchants where slug = p_slug for update;
  if not found then raise exception 'merchant_missing' using errcode = 'P0001'; end if;
  select p.id into existing from public.payments p
    where p.merchant_id = v_merchant_id and idempotency_key = p_idempotency_key;
  if existing is null then
    select count(*) into recent from public.payments p where p.merchant_id = v_merchant_id
      and idempotency_key like 'public:%' and created_at > now() - interval '1 minute';
    if recent >= 20 then raise exception 'public_rate_limit' using errcode = 'P0001'; end if;
  end if;
  return public.create_checkout(v_merchant_id, 'counter', p_base_units, null, p_idempotency_key);
end;
$$;
revoke all on function public.create_public_checkout(text, bigint, text) from public, anon, authenticated;
grant execute on function public.create_public_checkout(text, bigint, text) to service_role;

create function public.review_checkout(p_attempt uuid) returns public.payments
language plpgsql set search_path = '' as $$
declare
  payment public.payments;
  attempt public.payment_attempts;
begin
  select * into attempt from public.payment_attempts where id = p_attempt;
  if not found then raise exception 'attempt_missing' using errcode = 'P0001'; end if;
  select * into payment from public.payments where id = attempt.payment_id for update;
  if payment.status <> 'confirming' then return payment; end if;
  update public.payment_attempts set status = 'review' where id = p_attempt and status = 'reserved';
  update public.payments set status = 'review' where id = payment.id returning * into payment;
  return payment;
end;
$$;
revoke all on function public.review_checkout(uuid) from public, anon, authenticated;
grant execute on function public.review_checkout(uuid) to service_role;

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.payments;
  end if;
end;
$$;
