-- SakhiBiz phase 6: taking back a confirmed entry that was wrong.
-- Run after 20261228090000_demo_reset_guard.sql. It is one transaction: all of it happens, or none.
-- Nothing is ever deleted. The original stays, is marked as taken back, and no longer counts.
-- Locks are taken in the same order as everywhere else: turn, payments, order.
begin;

-- ---------------------------------------------------------------- tables

alter table public.turns
  drop constraint turns_status_check,
  add constraint turns_status_check check (status in
    ('needs_clarification', 'pending_confirmation', 'confirmed', 'cancelled', 'failed', 'reversed')),
  drop constraint turns_check,
  add constraint turns_check check (
    status not in ('pending_confirmation', 'confirmed', 'reversed')
    or coalesce(
      customer_id is not null
      and order_paise between 0 and amount_paise
      and (order_id is null) = (order_paise = 0)
      and (kind = 'payment' or order_paise = amount_paise),
      false
    )
  );

-- payments.voided_at has been there since phase 2. Using an advance needs the same.
alter table public.payment_allocations add column voided_at timestamptz;

alter table public.ledger_events
  add column reason text check (reason in ('wrong_amount', 'wrong_customer', 'wrong_order', 'duplicate', 'mistake')),
  drop constraint ledger_events_event_check,
  add constraint ledger_events_event_check check (event in
    ('proposed', 'corrected', 'cancelled', 'replaced', 'expired', 'confirmed', 'payment_saved', 'advance_saved', 'advance_used', 'reversed')),
  add constraint reversal_has_reason check ((event = 'reversed') = (reason is not null));
-- One entry can be taken back once, whatever else goes wrong.
create unique index one_reversal_per_turn on public.ledger_events (turn_id) where event = 'reversed';

-- ---------------------------------------------------------------- sums

create or replace view public.order_balances with (security_invoker = true) as
select
  o.user_id,
  o.customer_id,
  o.id as order_id,
  o.item,
  o.total_paise,
  o.created_at,
  (o.total_paise - coalesce(sum(a.amount_paise) filter (where p.voided_at is null and p.id is not null and a.voided_at is null), 0))::bigint as balance_paise
from public.orders o
left join public.payment_allocations a on a.user_id = o.user_id and a.order_id = o.id
left join public.payments p on p.id = a.payment_id
group by o.id;

create or replace view public.unused_advances with (security_invoker = true) as
select p.user_id, p.customer_id, p.id as payment_id, p.received_at,
  (p.amount_paise - coalesce(sum(a.amount_paise), 0))::bigint as left_paise
from public.payments p
left join public.payment_allocations a on a.payment_id = p.id and a.voided_at is null
where p.voided_at is null
group by p.id
having p.amount_paise > coalesce(sum(a.amount_paise), 0);

create or replace function private.check_allocation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_payment bigint;
  v_order bigint;
begin
  select amount_paise into v_payment from public.payments where id = new.payment_id for update;
  select total_paise into v_order from public.orders where id = new.order_id for update;
  if (select sum(amount_paise) from public.payment_allocations where payment_id = new.payment_id and voided_at is null) > v_payment then
    raise exception 'allocations are more than the payment' using errcode = '23514';
  end if;
  if (select sum(a.amount_paise) from public.payment_allocations a join public.payments p on p.id = a.payment_id
      where a.order_id = new.order_id and p.voided_at is null and a.voided_at is null) > v_order then
    raise exception 'allocations are more than the order' using errcode = '23514';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------- reads

-- One saved entry, and what taking it back would change, worked out from the records as they are now.
create function public.saved_entry(p_turn_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'turnId', t.id, 'kind', t.kind, 'savedAt', e.at,
    'customerName', c.name, 'customerNote', c.note, 'item', b.item,
    'amountPaise', t.amount_paise, 'orderPaise', t.order_paise,
    'balanceBeforePaise', b.balance_paise, 'balanceAfterPaise', b.balance_paise + t.order_paise,
    'advanceBeforePaise', x.advance,
    'advanceAfterPaise', case t.kind when 'payment' then x.advance - (t.amount_paise - t.order_paise) else x.advance + t.amount_paise end,
    -- Part of this money is an advance that was used since. That use has to be taken back first.
    'advanceInUse', exists (
      select 1 from public.payments p
      join public.payment_allocations a on a.payment_id = p.id and a.voided_at is null and a.turn_id <> t.id
      where p.turn_id = t.id and p.user_id = t.user_id
    ),
    'reversed', (
      select jsonb_build_object('at', r.at, 'reason', r.reason) from public.ledger_events r
      where r.user_id = t.user_id and r.turn_id = t.id and r.event = 'reversed'
    )
  )
  from public.turns t
  join public.customers c on c.user_id = t.user_id and c.id = t.customer_id
  join public.ledger_events e on e.user_id = t.user_id and e.turn_id = t.id and e.event = 'confirmed'
  left join public.order_balances b on b.user_id = t.user_id and b.order_id = t.order_id
  cross join lateral (
    select coalesce(sum(u.left_paise), 0)::bigint as advance from public.unused_advances u
    where u.user_id = t.user_id and u.customer_id = t.customer_id
  ) x
  where t.id = p_turn_id and t.user_id = (select auth.uid()) and t.status in ('confirmed', 'reversed');
$$;

-- The newest 20 entries, also those that were taken back.
create function public.recent_entries() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(public.saved_entry(e.turn_id) order by e.id desc), '[]')
  from (
    select id, turn_id from public.ledger_events
    where user_id = (select auth.uid()) and event = 'confirmed'
    order by id desc limit 20
  ) e;
$$;

-- --------------------------------------------------------------- writes

-- Takes back one confirmed entry. She sends why, and the balance and advance that were on her screen.
-- If those changed, nothing happens and she gets the new figures.
create function public.reverse_turn(p_turn_id uuid, p_reason text, p_balance_paise bigint, p_advance_paise bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_turn public.turns%rowtype;
  v_entry jsonb;
  v_payment uuid;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_reason is null or p_reason not in ('wrong_amount', 'wrong_customer', 'wrong_order', 'duplicate', 'mistake') then
    raise exception 'reason not allowed' using errcode = '22023';
  end if;

  -- A second attempt for the same entry waits here until the first has finished.
  select * into v_turn from public.turns where id = p_turn_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if v_turn.status = 'reversed' then
    return jsonb_build_object('result', 'already_reversed', 'entry', public.saved_entry(p_turn_id));
  end if;
  if v_turn.status <> 'confirmed' then return jsonb_build_object('result', 'not_found'); end if;

  -- Any other use of this customer's advances, and any other money for this order, waits here.
  perform 1 from public.payments
  where user_id = v_user and customer_id = v_turn.customer_id
  order by received_at, id for update;
  if v_turn.order_id is not null then
    perform 1 from public.orders where id = v_turn.order_id and user_id = v_user for update;
  end if;

  -- Read after the locks, so this counts everything that got there first.
  v_entry := public.saved_entry(p_turn_id);
  -- Demo data was seeded without a confirmation, so there is nothing of hers to take back.
  if v_entry is null then return jsonb_build_object('result', 'not_found'); end if;
  if (v_entry ->> 'balanceBeforePaise')::bigint is distinct from p_balance_paise
    or (v_entry ->> 'advanceBeforePaise')::bigint is distinct from p_advance_paise then
    return jsonb_build_object('result', 'stale', 'entry', v_entry);
  end if;
  if (v_entry ->> 'advanceInUse')::boolean then return jsonb_build_object('result', 'advance_in_use', 'entry', v_entry); end if;

  insert into public.ledger_events (user_id, event, turn_id, payment_id, amount_paise, reason)
  values (v_user, 'reversed', p_turn_id,
    (select id from public.payments where user_id = v_user and turn_id = p_turn_id), v_turn.amount_paise, p_reason)
  returning payment_id into v_payment;
  update public.payment_allocations set voided_at = now() where user_id = v_user and turn_id = p_turn_id;
  update public.payments set voided_at = now() where id = v_payment;
  update public.turns set status = 'reversed', updated_at = now() where id = p_turn_id;

  if (v_entry ->> 'balanceAfterPaise')::bigint is distinct from (
      select balance_paise from public.order_balances where user_id = v_user and order_id = v_turn.order_id)
    or (v_entry ->> 'advanceAfterPaise')::bigint is distinct from (
      select coalesce(sum(left_paise), 0) from public.unused_advances where user_id = v_user and customer_id = v_turn.customer_id) then
    raise exception 'the reversal does not add up' using errcode = '23514';
  end if;
  return jsonb_build_object('result', 'reversed', 'entry', public.saved_entry(p_turn_id));
end;
$$;

revoke execute on function
  public.saved_entry(uuid), public.recent_entries(), public.reverse_turn(uuid, text, bigint, bigint)
from public, anon, authenticated;
grant execute on function
  public.saved_entry(uuid), public.recent_entries(), public.reverse_turn(uuid, text, bigint, bigint)
to authenticated;

commit;
