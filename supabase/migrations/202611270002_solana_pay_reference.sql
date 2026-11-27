-- Any-wallet checkout through Solana Pay transfer requests.
--
-- A Pollar attempt binds a verified buyer identity and wallet before the transfer.
-- A Solana Pay attempt cannot know the payer in advance, so it binds a unique
-- reference public key instead. The buyer's wallet adds that key to the transfer
-- and the server finds and attributes the transaction by it. The payer becomes
-- known only after the finalized transfer is verified.

alter table public.payment_attempts
  add column method text not null default 'pollar' check (method in ('pollar', 'solana_pay')),
  add column reference text unique check (reference ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  alter column payer_user_id drop not null,
  alter column payer drop not null,
  add constraint attempts_method_binding check (
    (method = 'pollar' and payer_user_id is not null and payer is not null and reference is null)
    or (method = 'solana_pay' and payer_user_id is null and reference is not null)
  );

-- The payer-tuple guard exists because Pollar recovery scans the payer's history by
-- amount and recipient. Solana Pay attempts are found by reference, and their payer
-- is only recorded after verification, so they stay outside that guard.
drop index public.attempts_unresolved_tuple;
create unique index attempts_unresolved_tuple on public.payment_attempts (payer, recipient, base_units)
  where status in ('reserved', 'review') and method = 'pollar';

create function public.reserve_reference_checkout(p_payment uuid, p_reference text, p_issued_slot bigint)
returns public.payment_attempts language plpgsql set search_path = '' as $$
declare
  payment public.payments;
  attempt public.payment_attempts;
begin
  select * into payment from public.payments where id = p_payment for update;
  if not found then raise exception 'payment_missing' using errcode = 'P0001'; end if;
  -- Reopening the page returns the same reference, so a QR already on screen stays valid.
  select * into attempt from public.payment_attempts
    where payment_id = p_payment and method = 'solana_pay' and status in ('reserved', 'review');
  if found then return attempt; end if;
  if payment.status <> 'open' or payment.expires_at <= now() then
    raise exception 'payment_unavailable' using errcode = 'P0001';
  end if;
  insert into public.payment_attempts (payment_id, method, reference, recipient, base_units, issued_slot)
    values (p_payment, 'solana_pay', p_reference, payment.recipient, payment.base_units, p_issued_slot)
    returning * into attempt;
  update public.payments set status = 'confirming' where id = p_payment;
  return attempt;
end;
$$;

-- Records the payer observed on chain, then applies the shared finality rules.
create function public.confirm_reference_checkout(
  p_attempt uuid, p_signature text, p_payer text, p_slot bigint, p_block_time bigint
) returns public.payments language plpgsql set search_path = '' as $$
declare
  attempt public.payment_attempts;
begin
  if p_payer !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' then raise exception 'payer_invalid' using errcode = 'P0001'; end if;
  select * into attempt from public.payment_attempts where id = p_attempt for update;
  if not found or attempt.method <> 'solana_pay' then raise exception 'attempt_missing' using errcode = 'P0001'; end if;
  if attempt.recipient = p_payer then raise exception 'self_payment' using errcode = 'P0001'; end if;
  if attempt.status = 'reserved' then
    update public.payment_attempts set payer = p_payer where id = p_attempt;
  end if;
  return public.confirm_checkout(p_attempt, p_signature, p_slot, p_block_time);
end;
$$;

revoke all on function public.reserve_reference_checkout(uuid, text, bigint) from public, anon, authenticated;
revoke all on function public.confirm_reference_checkout(uuid, text, text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.reserve_reference_checkout(uuid, text, bigint) to service_role;
grant execute on function public.confirm_reference_checkout(uuid, text, text, bigint, bigint) to service_role;
