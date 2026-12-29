-- Forward corrective patch: OLD migration 5 (pre-60ca595) -> REPAIRED migration 5 (60ca595).
-- Run ONCE ONLY on a database where OLD 20261229090000_business_book.sql is already applied
-- and migration 6 (20261230090000_catalogue_statements_reviews.sql) is NOT yet applied.
-- One transaction: all of it happens, or none. Deletes and modifies no existing records.
--
-- Derived verbatim from: git diff c2c31a1..60ca595 -- supabase/migrations/20261229090000_business_book.sql
begin;

-- Safety guard: refuse to run unless OLD migration 5 prerequisites exist and migration 6 is NOT applied.
do $$
begin
  if to_regclass('public.batches') is null or to_regprocedure('public.confirm_batch(uuid, integer, uuid[])') is null then
    raise exception 'Prerequisite missing: migration 5 (business_book) is not applied.';
  end if;
  if to_regclass('public.statement_rows') is not null or to_regprocedure('public.passport_check(uuid)') is not null then
    raise exception 'Refusing to patch: migration 6 (catalogue_statements_reviews) is already applied.';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'turns' and column_name = 'before_status'
  ) then
    raise exception 'Refusing to patch: public.turns.before_status already exists (migration 5 may already be repaired).';
  end if;
end;
$$;

-- 1. Missing column on public.turns (AUD-07)
-- The state of the order before this event changed it.
alter table public.turns
  add column before_status text check (before_status in ('open', 'done'));

-- 2. Missing columns, constraints, deferred foreign key, and partial index on public.payment_allocations (AUD-07, AUD-08)
-- Which event took how much of this money off the order. Taking that event back puts it on again, and older reports still count it.
-- The event is written a moment after the money is freed, so this is checked at the end.
alter table public.payment_allocations
  add column released_by uuid,
  add column released_paise bigint check (released_paise between 1 and amount_paise),
  add check ((released_by is null) = (released_paise is null) and (released_by is null or voided_at is not null)),
  add foreign key (user_id, released_by) references public.turns (user_id, id) deferrable initially deferred;
create index on public.payment_allocations (released_by) where released_by is not null;

-- 3. Updated public.saved_entry (exact repaired definition from 60ca595)
create or replace function public.saved_entry(p_turn_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'turnId', t.id, 'kind', t.kind, 'savedAt', e.at, 'on', to_char(t.happened_on, 'YYYY-MM-DD'), 'seq', e.id,
    'customerId', c.id, 'customerName', c.name, 'customerNote', c.note,
    'orderId', t.order_id, 'item', coalesce(b.item, t.description),
    'amountPaise', coalesce(t.amount_paise, 0), 'orderPaise', coalesce(t.order_paise, 0), 'beforePaise', t.before_paise,
    'method', t.method, 'category', t.category,
    'balanceBeforePaise', b.balance_paise,
    'balanceAfterPaise', case
      when b.order_id is null then null
      when t.kind in ('payment', 'use_advance') then b.balance_paise + x.on_order
      when t.kind = 'order' then 0
      when t.kind in ('order_change', 'refund') then greatest(t.before_paise - b.paid_paise, 0) - y.put_back
      when t.kind = 'order_cancel' then b.total_paise - b.paid_paise - y.put_back
      else b.balance_paise end,
    'advanceBeforePaise', x.advance,
    'advanceAfterPaise', case t.kind
      when 'payment' then x.advance - x.unused
      when 'use_advance' then x.advance + x.on_order
      when 'refund' then x.advance + t.amount_paise - y.put_back
      when 'order_change' then x.advance + greatest(b.paid_paise - t.before_paise, 0) - y.put_back
      when 'order_cancel' then x.advance - y.put_back
      else x.advance end,
    -- Part of this money was used or given back since. That has to be taken back first.
    'advanceInUse', t.kind = 'payment' and x.in_use,
    'blocked', case
      when t.status = 'reversed' then null
      when t.kind = 'customer' then 'not_money'
      when t.kind = 'payment' and x.in_use then 'advance_in_use'
      when t.kind = 'order' and b.paid_paise > 0 then 'order_has_money'
      when t.kind in ('order', 'order_change', 'order_cancel', 'order_done', 'refund') and t.order_id is not null and exists (
        select 1 from public.turns n join public.ledger_events ne on ne.turn_id = n.id and ne.event = 'confirmed'
        where n.user_id = t.user_id and n.order_id = t.order_id and n.status = 'confirmed' and ne.id > e.id
          and n.kind in ('order_change', 'order_cancel', 'order_done', 'refund')
      ) then 'order_changed_since'
    end,
    'reversed', (
      select jsonb_build_object('at', r.at, 'reason', r.reason) from public.ledger_events r
      where r.user_id = t.user_id and r.turn_id = t.id and r.event = 'reversed'
    ),
    'evidence', (
      select coalesce(jsonb_agg(distinct v.level), '[]') from public.evidence_records v where v.user_id = t.user_id and v.turn_id = t.id
    ),
    'receipt', (select number from public.receipts q where q.user_id = t.user_id and q.turn_id = t.id)
  )
  from public.turns t
  join public.ledger_events e on e.user_id = t.user_id and e.turn_id = t.id and e.event = 'confirmed'
  left join public.customers c on c.user_id = t.user_id and c.id = t.customer_id
  left join public.order_balances b on b.user_id = t.user_id and b.order_id = t.order_id
  cross join lateral (
    select
      (select coalesce(sum(u.left_paise), 0) from public.unused_advances u where u.user_id = t.user_id and u.customer_id = t.customer_id)::bigint as advance,
      (select coalesce(sum(u.left_paise), 0) from public.unused_advances u join public.payments p on p.id = u.payment_id where p.turn_id = t.id)::bigint as unused,
      (select coalesce(sum(a.amount_paise), 0) from public.payment_allocations a where a.user_id = t.user_id and a.turn_id = t.id and a.voided_at is null)::bigint as on_order,
      exists (
        select 1 from public.payments p
        where p.turn_id = t.id and p.user_id = t.user_id and (
          exists (select 1 from public.payment_allocations a where a.payment_id = p.id and a.voided_at is null and a.turn_id <> t.id)
          or exists (select 1 from public.refund_parts r where r.payment_id = p.id and r.voided_at is null))
      ) as in_use
  ) x
  -- Money this event took off the order goes back on it, as far as it is still unused and the order has room for it.
  cross join lateral (
    select case when t.status <> 'confirmed' or b.order_id is null then 0 else least(
      greatest(coalesce(t.before_paise, b.total_paise) - b.paid_paise, 0),
      (select coalesce(sum(least(g.freed, coalesce(u.left_paise, 0) + coalesce(r.amount_paise, 0))), 0)
       from (select a.payment_id, sum(a.released_paise) as freed from public.payment_allocations a
             where a.user_id = t.user_id and a.released_by = t.id group by a.payment_id) g
       left join public.unused_advances u on u.payment_id = g.payment_id
       left join public.refund_parts r on r.payment_id = g.payment_id and r.voided_at is null
         and r.refund_id = (select f.id from public.refunds f where f.turn_id = t.id))
    ) end::bigint as put_back
  ) y
  where t.id = p_turn_id and t.user_id = (select auth.uid()) and t.status in ('confirmed', 'reversed');
$$;

-- 4. Missing public.orders_on(date) (AUD-08, exact repaired definition from 60ca595)
-- Her orders as they were at the end of a day: the price of that day, and also those that were cancelled later.
-- An order that was itself taken back was a mistake and never counts.
create or replace function public.orders_on(p_day date) returns table (id uuid, customer_id uuid, total_paise bigint, ordered_on date)
language sql stable security invoker set search_path = '' as $$
  with changes as (
    select t.order_id, e.id as n, t.happened_on, t.before_paise, t.kind = 'order_cancel' or (t.kind = 'refund' and t.amount_paise = t.before_paise) as cancels,
      case when t.kind = 'order_change' then t.amount_paise when t.kind = 'refund' and t.amount_paise < t.before_paise then t.before_paise - t.amount_paise else t.before_paise end as after_paise
    from public.turns t join public.ledger_events e on e.user_id = t.user_id and e.turn_id = t.id and e.event = 'confirmed'
    where t.user_id = (select auth.uid()) and t.status = 'confirmed' and t.order_id is not null and t.kind in ('order_change', 'refund', 'order_cancel')
  )
  select o.id, o.customer_id, coalesce(
      (select c.after_paise from changes c where c.order_id = o.id and c.before_paise is not null and c.happened_on <= p_day order by c.n desc limit 1),
      (select c.before_paise from changes c where c.order_id = o.id and c.before_paise is not null order by c.n limit 1),
      o.total_paise), o.ordered_on
  from public.orders o
  where o.user_id = (select auth.uid()) and o.ordered_on <= p_day
    and (o.status <> 'cancelled' or exists (select 1 from changes c where c.order_id = o.id and c.cancels and c.happened_on > p_day));
$$;

-- 5. Updated public.business_report(date, date) (exact repaired definition from 60ca595)
create or replace function public.business_report(p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with me as (select auth.uid() as id),
  t as (
    select t.* from public.turns t, me where t.user_id = me.id and t.status = 'confirmed' and t.happened_on between p_from and p_to
      and exists (select 1 from public.ledger_events e where e.user_id = t.user_id and e.turn_id = t.id and e.event = 'confirmed')
  ),
  pay as (select p.* from public.payments p, me where p.user_id = me.id and p.voided_at is null and p.received_on between p_from and p_to),
  ord as (select * from public.orders_on(p_to)),
  -- Everything that was on orders at the end of the period, in the order it came. Money that was freed only later was still on them.
  put as (
    select a.order_id, a.turn_id, a.amount_paise, ord.total_paise, w.happened_on,
      sum(a.amount_paise) over (partition by a.order_id order by w.happened_on, a.created_at, a.id) as so_far
    from (
      select l.id, l.payment_id, l.order_id, l.turn_id, l.created_at, l.amount_paise from public.payment_allocations l join me on l.user_id = me.id where l.voided_at is null
      union all
      select f.id, f.payment_id, f.order_id, f.turn_id, f.created_at, f.released_paise from public.payment_allocations f join me on f.user_id = me.id
      join public.turns r on r.id = f.released_by and r.status = 'confirmed' and r.happened_on > p_to
    ) a
    join public.payments p on p.id = a.payment_id and p.voided_at is null
    join ord on ord.id = a.order_id
    join public.turns w on w.id = a.turn_id and w.status = 'confirmed' and w.happened_on <= p_to
  ),
  paid as (
    select pay.id, pay.amount_paise,
      exists (select 1 from put where put.turn_id = pay.turn_id) as on_order,
      exists (select 1 from put where put.turn_id = pay.turn_id and put.so_far >= put.total_paise) as clears
    from pay
  ),
  due as (
    select ord.customer_id, sum(greatest(ord.total_paise - coalesce((select sum(amount_paise) from put where put.order_id = ord.id), 0), 0))::bigint as paise
    from ord group by ord.customer_id
  ),
  cash as (select c.* from public.cash_entries c, me where c.user_id = me.id and c.voided_at is null and c.happened_on between p_from and p_to),
  back as (select r.* from public.refunds r, me where r.user_id = me.id and r.voided_at is null and r.refunded_on between p_from and p_to),
  undone as (
    select t.amount_paise from public.ledger_events e join public.turns t on t.id = e.turn_id join me on e.user_id = me.id
    where e.event = 'reversed' and (e.at at time zone 'Asia/Kolkata')::date between p_from and p_to
  ),
  people as (
    select c.id, c.name, c.note,
      coalesce((select sum(total_paise) from ord where ord.customer_id = c.id and ordered_on >= p_from), 0)::bigint as ordered,
      coalesce((select sum(amount_paise) from pay where pay.customer_id = c.id), 0)::bigint as received,
      coalesce((select sum(amount_paise) from back where back.customer_id = c.id), 0)::bigint as refunded,
      coalesce((select paise from due where due.customer_id = c.id), 0)::bigint as due
    from public.customers c, me where c.user_id = me.id
  ),
  days as (
    select day, sum(received)::bigint as received, sum(spent)::bigint as spent, sum(refunded)::bigint as refunded, sum(other)::bigint as other, sum(ordered)::bigint as ordered
    from (
      select received_on as day, amount_paise as received, 0 as spent, 0 as refunded, 0 as other, 0 as ordered from pay
      union all select happened_on, 0, case kind when 'expense' then amount_paise else 0 end, 0, case kind when 'income' then amount_paise else 0 end, 0 from cash
      union all select refunded_on, 0, 0, amount_paise, 0, 0 from back
      union all select ordered_on, 0, 0, 0, 0, total_paise from ord where ordered_on >= p_from
    ) z group by day
  )
  select jsonb_build_object(
    'from', to_char(p_from, 'YYYY-MM-DD'), 'to', to_char(p_to, 'YYYY-MM-DD'),
    'receivedPaise', (select coalesce(sum(amount_paise), 0) from pay),
    'paymentCount', (select count(*) from paid),
    'fullCount', (select count(*) from paid where clears),
    'partialCount', (select count(*) from paid where on_order and not clears),
    'advanceCount', (select count(*) from paid where not on_order),
    'refundPaise', (select coalesce(sum(amount_paise), 0) from back), 'refundCount', (select count(*) from back),
    'incomePaise', (select coalesce(sum(amount_paise), 0) from cash where kind = 'income'), 'incomeCount', (select count(*) from cash where kind = 'income'),
    'expensePaise', (select coalesce(sum(amount_paise), 0) from cash where kind = 'expense'), 'expenseCount', (select count(*) from cash where kind = 'expense'),
    'expenses', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'paise', paise, 'count', n) order by paise desc, category), '[]')
      from (select category, sum(amount_paise)::bigint as paise, count(*) as n from cash where kind = 'expense' group by category) g),
    'orderCount', (select count(*) from ord where ordered_on >= p_from), 'orderValuePaise', (select coalesce(sum(total_paise), 0) from ord where ordered_on >= p_from),
    'doneCount', (select count(*) from t where kind = 'order_done'), 'cancelledCount', (select count(*) from t where kind = 'order_cancel'),
    'reversedCount', (select count(*) from undone), 'reversedPaise', (select coalesce(sum(amount_paise), 0) from undone),
    'duePaise', (select coalesce(sum(paise), 0) from due),
    'entryCount', (select count(*) from t where kind <> 'customer'),
    'customers', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'note', note, 'orderedPaise', ordered, 'receivedPaise', received,
        'refundPaise', refunded, 'duePaise', due) order by received desc, due desc, name), '[]')
      from people where ordered > 0 or received > 0 or refunded > 0 or due > 0),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', to_char(day, 'YYYY-MM-DD'), 'receivedPaise', received, 'expensePaise', spent,
        'refundPaise', refunded, 'incomePaise', other, 'orderValuePaise', ordered) order by day desc), '[]') from days)
  );
$$;

-- 6. Replace 3-arg private.release_money with 4-arg version and add missing private.put_money_back (exact repaired definitions from 60ca595)
drop function if exists private.release_money(uuid, uuid, bigint);

-- Frees money from an order until only p_keep is left on it. The freed money becomes the customer's advance.
-- p_by is the event that does it, so that taking it back can put the money on the order again.
create or replace function private.release_money(p_user uuid, p_order_id uuid, p_keep bigint, p_by uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_extra bigint;
  v_cut bigint;
  v_row record;
begin
  select coalesce(sum(a.amount_paise), 0) - p_keep into v_extra from public.payment_allocations a
  join public.payments p on p.id = a.payment_id
  where a.user_id = p_user and a.order_id = p_order_id and a.voided_at is null and p.voided_at is null;
  for v_row in
    select a.* from public.payment_allocations a join public.payments p on p.id = a.payment_id
    where a.user_id = p_user and a.order_id = p_order_id and a.voided_at is null and p.voided_at is null
    order by a.created_at desc, a.id
  loop
    exit when v_extra <= 0;
    v_cut := least(v_extra, v_row.amount_paise);
    update public.payment_allocations set voided_at = now(), released_by = p_by, released_paise = case when p_by is not null then v_cut end where id = v_row.id;
    if v_cut < v_row.amount_paise then
      insert into public.payment_allocations (user_id, customer_id, payment_id, order_id, turn_id, created_at, amount_paise)
      values (p_user, v_row.customer_id, v_row.payment_id, v_row.order_id, v_row.turn_id, v_row.created_at, v_row.amount_paise - v_cut);
    end if;
    v_extra := v_extra - v_cut;
  end loop;
end;
$$;

-- Puts money back on the order that one event had taken off it: what is still unused, and no more than the order has room for.
create or replace function private.put_money_back(p_user uuid, p_order_id uuid, p_by uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_row record;
  v_part bigint;
  v_live bigint;
begin
  for v_row in
    select * from public.payment_allocations where user_id = p_user and order_id = p_order_id and released_by = p_by order by created_at, id
  loop
    select least(v_row.released_paise, u.left_paise, (select b.balance_paise from public.order_balances b where b.user_id = p_user and b.order_id = p_order_id))
    into v_part from public.unused_advances u where u.user_id = p_user and u.payment_id = v_row.payment_id;
    continue when coalesce(v_part, 0) < 1;
    v_live := null;
    update public.payment_allocations set voided_at = now()
    where payment_id = v_row.payment_id and order_id = p_order_id and turn_id = v_row.turn_id and voided_at is null returning amount_paise into v_live;
    insert into public.payment_allocations (user_id, customer_id, payment_id, order_id, turn_id, created_at, amount_paise)
    values (p_user, v_row.customer_id, v_row.payment_id, p_order_id, v_row.turn_id, v_row.created_at, v_part + coalesce(v_live, 0));
  end loop;
end;
$$;

-- 7. Updated private.post_event (exact repaired definition from 60ca595)
create or replace function private.post_event(p_user uuid, p_batch public.batches, p_item jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_post jsonb := p_item -> 'post';
  v_kind text := v_post ->> 'kind';
  v_on date := (v_post ->> 'on')::date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_amount bigint := (v_post ->> 'amountPaise')::bigint;
  v_what text := nullif(btrim(v_post ->> 'item'), '');
  v_customer uuid := (v_post ->> 'customerId')::uuid;
  v_new text := nullif(btrim(v_post ->> 'newCustomer'), '');
  v_order public.orders%rowtype;
  v_order_id uuid := (v_post ->> 'orderId')::uuid;
  v_turn uuid;
  v_balance bigint;
  v_left bigint;
  v_part bigint;
  v_before bigint;
  v_id uuid;
  v_result text;
  v_source record;
begin
  if v_on is null or v_on > v_today or v_on < v_today - 3660 then perform private.refuse(p_item, 'bad_date'); end if;
  if v_kind not in ('customer', 'order_done', 'order_cancel') and (v_amount is null or v_amount not between 1 and 1000000000) then
    perform private.refuse(p_item, 'bad_amount');
  end if;

  -- Who. A new customer is made once, also when several events of the list are about her.
  if v_kind not in ('expense', 'income') then
    if v_customer is null and v_new is not null then
      select t.customer_id into v_customer from public.turns t
      where t.user_id = p_user and t.batch_id = p_batch.id and t.customer_id is not null and t.batch_item_id in (
        select (i ->> 'id')::uuid from jsonb_array_elements(p_batch.items) i where i -> 'post' ->> 'newKey' = v_post ->> 'newKey')
      limit 1;
      if v_customer is null then
        insert into public.customers (user_id, name) values (p_user, left(v_new, 80)) returning id into v_customer;
        insert into public.aliases (user_id, customer_id, alias)
        select p_user, v_customer, a from (
          select distinct left(btrim(value), 80) as a from jsonb_array_elements_text(coalesce(v_post -> 'aliases', '[]'))) z
        where a <> '' and a <> v_new;
      end if;
    end if;
    if v_customer is null or not exists (select 1 from public.customers where id = v_customer and user_id = p_user) then
      perform private.refuse(p_item, 'not_found');
    end if;
    -- She said that this other name is the same person. It is remembered once she confirms.
    if nullif(btrim(v_post ->> 'remember'), '') is not null then
      insert into public.aliases (user_id, customer_id, alias) values (p_user, v_customer, left(btrim(v_post ->> 'remember'), 80)) on conflict do nothing;
    end if;
  end if;

  -- Which order. It can be one that was saved a moment ago from the same list.
  if v_post ->> 'forItem' is not null then
    select t.order_id into v_order_id from public.turns t
    where t.user_id = p_user and t.batch_item_id = (v_post ->> 'forItem')::uuid and t.kind = 'order';
    if v_order_id is null then perform private.refuse(p_item, 'needs_order'); end if;
  end if;
  if v_order_id is not null then
    select * into v_order from public.orders where id = v_order_id and user_id = p_user and customer_id = v_customer for update;
    if not found or v_order.status = 'cancelled' then perform private.refuse(p_item, 'not_found'); end if;
  elsif v_kind in ('order_change', 'order_done', 'order_cancel', 'use_advance') then
    perform private.refuse(p_item, 'not_found');
  end if;

  if v_kind = 'order' then
    if v_what is null then perform private.refuse(p_item, 'not_found'); end if;
    insert into public.orders (user_id, customer_id, item, total_paise, ordered_on, due_on, status)
    values (p_user, v_customer, left(v_what, 80), v_amount, v_on, (v_post ->> 'dueOn')::date, 'open')
    returning * into v_order;
    v_order_id := v_order.id;
  end if;

  if v_kind in ('payment', 'use_advance') then
    v_balance := null;
    v_part := 0;
    if v_order_id is not null then
      select balance_paise into v_balance from public.order_balances where user_id = p_user and order_id = v_order_id;
      v_part := least(v_amount, v_balance);
      if v_part < v_amount and (v_kind = 'use_advance' or not coalesce((v_post ->> 'restAsAdvance')::boolean, false)) then
        perform private.refuse(p_item, 'over_balance');
      end if;
      if v_part < 1 then perform private.refuse(p_item, 'over_balance'); end if;
    end if;
    insert into public.turns (user_id, batch_id, batch_item_id, input_kind, language, input_text, status, kind, customer_id, order_id,
      amount_paise, order_paise, happened_on, description, method)
    values (p_user, p_batch.id, (p_item ->> 'id')::uuid, p_item ->> 'inputKind', p_batch.language, left(p_item ->> 'said', 1000), 'pending_confirmation', v_kind,
      v_customer, v_order_id, v_amount, v_part, v_on, left(v_what, 200), v_post ->> 'method')
    returning id into v_turn;
    -- The same function that saves a single payment.
    v_result := public.confirm_turn(v_turn) ->> 'result';
    if v_result is distinct from 'confirmed' then perform private.refuse(p_item, coalesce(v_result, 'not_found')); end if;
    return v_turn;
  end if;

  v_turn := gen_random_uuid();
  if v_kind = 'order_change' then
    v_before := v_order.total_paise;
    perform private.release_money(p_user, v_order_id, v_amount, v_turn);
    update public.orders set total_paise = v_amount where id = v_order_id;
  elsif v_kind = 'order_cancel' then
    v_amount := v_order.total_paise;
    perform private.release_money(p_user, v_order_id, 0, v_turn);
    update public.orders set status = 'cancelled' where id = v_order_id;
  elsif v_kind = 'order_done' then
    v_amount := v_order.total_paise;
    if v_order.status = 'done' then perform private.refuse(p_item, 'already_done'); end if;
    update public.orders set status = 'done' where id = v_order_id;
  elsif v_kind = 'refund' and v_order_id is not null then
    -- Money back on an order also lowers its price, so she does not suddenly owe it again.
    v_before := v_order.total_paise;
    select paid_paise into v_part from public.order_balances where user_id = p_user and order_id = v_order_id;
    if v_amount > v_part then perform private.refuse(p_item, 'over_available'); end if;
    perform private.release_money(p_user, v_order_id, v_part - v_amount, v_turn);
    if v_amount = v_order.total_paise then update public.orders set status = 'cancelled' where id = v_order_id;
    else update public.orders set total_paise = total_paise - v_amount where id = v_order_id; end if;
  elsif v_kind not in ('order', 'refund', 'expense', 'income', 'customer') then
    perform private.refuse(p_item, 'not_found');
  end if;

  insert into public.turns (id, user_id, batch_id, batch_item_id, input_kind, language, input_text, status, kind, customer_id, order_id,
    amount_paise, happened_on, description, method, category, before_paise, before_status)
  values (v_turn, p_user, p_batch.id, (p_item ->> 'id')::uuid, p_item ->> 'inputKind', p_batch.language, left(p_item ->> 'said', 1000), 'confirmed', v_kind,
    v_customer, v_order_id, v_amount, v_on, left(v_what, 200), v_post ->> 'method',
    case when v_kind in ('expense', 'income') then coalesce(v_post ->> 'category', 'other') end, v_before,
    case when v_kind in ('order_change', 'order_done', 'order_cancel', 'refund') then v_order.status end);
  insert into public.ledger_events (user_id, event, turn_id, amount_paise) values (p_user, 'confirmed', v_turn, coalesce(v_amount, 0));

  if v_kind in ('expense', 'income') then
    insert into public.cash_entries (user_id, turn_id, kind, category, description, amount_paise, happened_on)
    values (p_user, v_turn, v_kind, coalesce(v_post ->> 'category', 'other'), left(v_what, 200), v_amount, v_on);
  elsif v_kind = 'refund' then
    insert into public.refunds (user_id, customer_id, turn_id, amount_paise, refunded_on)
    values (p_user, v_customer, v_turn, v_amount, v_on) returning id into v_id;
    v_left := v_amount;
    for v_source in
      select payment_id, left_paise from public.unused_advances
      where user_id = p_user and customer_id = v_customer order by received_at, payment_id
    loop
      exit when v_left = 0;
      v_part := least(v_left, v_source.left_paise);
      insert into public.refund_parts (user_id, customer_id, refund_id, payment_id, amount_paise)
      values (p_user, v_customer, v_id, v_source.payment_id, v_part);
      v_left := v_left - v_part;
    end loop;
    if v_left > 0 then perform private.refuse(p_item, 'over_available'); end if;
  end if;
  return v_turn;
end;
$$;

-- 8. Updated public.reverse_turn (exact repaired definition from 60ca595)
create or replace function public.reverse_turn(p_turn_id uuid, p_reason text, p_balance_paise bigint, p_advance_paise bigint) returns jsonb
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

  -- Any other use of this customer's money, and any other change to this order, waits here.
  perform 1 from public.payments
  where user_id = v_user and customer_id = v_turn.customer_id
  order by received_at, id for update;
  if v_turn.order_id is not null then
    perform 1 from public.orders where id = v_turn.order_id and user_id = v_user for update;
  end if;

  -- Read after the locks, so this counts everything that got there first.
  v_entry := public.saved_entry(p_turn_id);
  -- Without a confirmation there is nothing of hers to take back.
  if v_entry is null then return jsonb_build_object('result', 'not_found'); end if;
  if (v_entry ->> 'balanceBeforePaise')::bigint is distinct from p_balance_paise
    or (v_entry ->> 'advanceBeforePaise')::bigint is distinct from p_advance_paise then
    return jsonb_build_object('result', 'stale', 'entry', v_entry);
  end if;
  if (v_entry ->> 'advanceInUse')::boolean then return jsonb_build_object('result', 'advance_in_use', 'entry', v_entry); end if;
  if v_entry ->> 'blocked' is not null then return jsonb_build_object('result', 'blocked', 'entry', v_entry); end if;

  insert into public.ledger_events (user_id, event, turn_id, payment_id, amount_paise, reason)
  values (v_user, 'reversed', p_turn_id,
    (select id from public.payments where user_id = v_user and turn_id = p_turn_id), coalesce(v_turn.amount_paise, 0), p_reason)
  returning payment_id into v_payment;
  update public.turns set status = 'reversed', updated_at = now() where id = p_turn_id;

  if v_turn.kind in ('payment', 'use_advance') then
    update public.payment_allocations set voided_at = now() where user_id = v_user and turn_id = p_turn_id and voided_at is null;
    update public.payments set voided_at = now() where id = v_payment;
  elsif v_turn.kind in ('expense', 'income') then
    update public.cash_entries set voided_at = now() where user_id = v_user and turn_id = p_turn_id;
  elsif v_turn.kind = 'order' then
    update public.orders set status = 'cancelled' where id = v_turn.order_id and user_id = v_user;
  elsif v_turn.kind in ('order_cancel', 'order_done') then
    update public.orders set status = coalesce(v_turn.before_status, 'open') where id = v_turn.order_id and user_id = v_user;
    perform private.put_money_back(v_user, v_turn.order_id, p_turn_id);
  elsif v_turn.kind = 'order_change' then
    perform private.release_money(v_user, v_turn.order_id, v_turn.before_paise, null);
    update public.orders set total_paise = v_turn.before_paise where id = v_turn.order_id and user_id = v_user;
    perform private.put_money_back(v_user, v_turn.order_id, p_turn_id);
  elsif v_turn.kind = 'refund' then
    update public.refund_parts set voided_at = now() where user_id = v_user
      and refund_id = (select id from public.refunds where user_id = v_user and turn_id = p_turn_id);
    update public.refunds set voided_at = now() where user_id = v_user and turn_id = p_turn_id;
    if v_turn.order_id is not null then
      update public.orders set total_paise = v_turn.before_paise, status = coalesce(v_turn.before_status, 'open')
      where id = v_turn.order_id and user_id = v_user;
      perform private.put_money_back(v_user, v_turn.order_id, p_turn_id);
    end if;
  end if;

  if v_turn.customer_id is not null and (
    (v_entry ->> 'balanceAfterPaise')::bigint is distinct from (
      select balance_paise from public.order_balances where user_id = v_user and order_id = v_turn.order_id)
    or (v_entry ->> 'advanceAfterPaise')::bigint is distinct from (
      select coalesce(sum(left_paise), 0) from public.unused_advances where user_id = v_user and customer_id = v_turn.customer_id)) then
    raise exception 'the reversal does not add up' using errcode = '23514';
  end if;
  return jsonb_build_object('result', 'reversed', 'entry', public.saved_entry(p_turn_id));
end;
$$;

-- 9. Exact permissions (matching repaired migration 5)
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.orders_on(date) from public, anon, authenticated;
grant execute on function public.orders_on(date) to authenticated;

commit;
