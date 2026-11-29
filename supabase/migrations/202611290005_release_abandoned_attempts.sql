-- Abandoned Pollar attempts.
--
-- A Pollar attempt is reserved before the buyer's wallet sends anything, and the
-- (payer, recipient, amount) guard keeps it unique so payer-history recovery can never
-- match one transfer to two checkouts. If the buyer closes Pollar's confirmation and no
-- transfer is ever sent, the attempt used to stay reserved forever: the checkout read
-- "Payment sent" and that buyer could never pay the same store the same amount again.
--
-- An attempt may now be abandoned, but only when the server has already searched the
-- payer's finalized history since the attempt and found no matching transfer, the
-- checkout expired at least two minutes earlier (a transfer finalizes in seconds, so one
-- sent before expiry has been seen by then), and no wallet reported a signature for it.
-- The checkout returns to open, so it reads as expired, and it stays closed to new
-- attempts like any expired checkout. A transfer that still arrives later matches no
-- attempt and is never counted.

alter table public.payment_attempts drop constraint payment_attempts_status_check;
alter table public.payment_attempts add constraint payment_attempts_status_check
  check (status in ('reserved', 'verified', 'review', 'abandoned'));
alter table public.payment_attempts add column abandoned_at timestamptz;

create function public.abandon_checkout_attempt(p_attempt uuid)
returns public.payments language plpgsql set search_path = '' as $$
declare
  payment public.payments;
  attempt public.payment_attempts;
begin
  select * into attempt from public.payment_attempts where id = p_attempt;
  if not found then raise exception 'attempt_missing' using errcode = 'P0001'; end if;
  select * into payment from public.payments where id = attempt.payment_id for update;
  -- Re-read under the payment lock: a concurrent confirm may have settled it.
  select * into attempt from public.payment_attempts where id = p_attempt;
  if attempt.status <> 'reserved' or payment.status <> 'confirming' then return payment; end if;
  if attempt.method <> 'pollar' then raise exception 'attempt_not_abandonable' using errcode = 'P0001'; end if;
  if attempt.observed_signature is not null then raise exception 'attempt_not_abandonable' using errcode = 'P0001'; end if;
  if payment.expires_at > now() - interval '2 minutes' then raise exception 'attempt_not_abandonable' using errcode = 'P0001'; end if;
  update public.payment_attempts set status = 'abandoned', abandoned_at = now() where id = p_attempt;
  update public.payments set status = 'open' where id = payment.id returning * into payment;
  return payment;
end;
$$;

revoke all on function public.abandon_checkout_attempt(uuid) from public, anon, authenticated;
grant execute on function public.abandon_checkout_attempt(uuid) to service_role;
