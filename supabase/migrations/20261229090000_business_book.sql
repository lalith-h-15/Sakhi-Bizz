-- SakhiBiz Passport: the complete business book.
-- Orders, expenses, other income, refunds, customers, review lists, history, reports, receipts and evidence.
-- Run after 20261228150000_reversals.sql. It is one transaction: all of it happens, or none.
-- It adds columns, tables and functions. It deletes no record.
--
-- Every saved event is one row in turns, whatever its kind. That is the only list of what happened.
-- Locks are taken in this order everywhere: list, turn, payments, orders.
begin;

-- ---------------------------------------------------------------- tables

alter table public.customers add column updated_at timestamptz not null default now();
create index on public.customers (user_id, name);

alter table public.orders
  add column status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  add column ordered_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  add column due_on date;
update public.orders set ordered_on = (created_at at time zone 'Asia/Kolkata')::date;
create index on public.orders (user_id, ordered_on);
create index on public.orders (user_id, due_on) where status = 'open';

-- What she said that has not been saved yet: several events, each with its own answer or question.
-- It holds no money and approves nothing. confirm_batch checks everything again.
create table public.batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'closed')),
  -- Goes up with every change, so an old screen cannot confirm a newer list.
  version integer not null default 1,
  language text not null check (language in ('kn', 'hi', 'en')),
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 40 and length(items::text) <= 200000),
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index one_open_batch on public.batches (user_id) where status = 'open';

alter table public.turns
  add column happened_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  add column batch_id uuid,
  add column batch_item_id uuid,
  add column description text check (length(description) <= 200),
  add column method text check (method in ('cash', 'upi', 'bank', 'other')),
  add column category text check (category in ('materials', 'transport', 'rent', 'electricity', 'labour', 'other')),
  -- The order total before this event changed it.
  add column before_paise bigint check (before_paise between 1 and 1000000000),
  -- The state of the order before this event changed it.
  add column before_status text check (before_status in ('open', 'done')),
  add foreign key (user_id, batch_id) references public.batches (user_id, id),
  drop constraint turns_kind_check,
  add constraint turns_kind_check check (kind in
    ('payment', 'use_advance', 'order', 'order_change', 'order_done', 'order_cancel', 'expense', 'income', 'refund', 'customer')),
  drop constraint turns_check,
  add constraint turns_check check (
    status not in ('pending_confirmation', 'confirmed', 'reversed')
    or coalesce(
      case
        when kind in ('payment', 'use_advance') then
          customer_id is not null
          and order_paise between 0 and amount_paise
          and (order_id is null) = (order_paise = 0)
          and (kind = 'payment' or order_paise = amount_paise)
        when kind in ('expense', 'income') then customer_id is null and amount_paise is not null
        when kind = 'refund' then customer_id is not null and amount_paise is not null
        when kind = 'customer' then customer_id is not null
        else customer_id is not null and order_id is not null and amount_paise is not null
      end,
      false
    )
  );
update public.turns t set happened_on = (coalesce(
  (select p.received_at from public.payments p where p.turn_id = t.id), t.updated_at) at time zone 'Asia/Kolkata')::date;
-- One event of a list can be saved once, whatever else goes wrong.
create unique index one_turn_per_event on public.turns (user_id, batch_item_id) where batch_item_id is not null;
create index on public.turns (user_id, happened_on desc) where status in ('confirmed', 'reversed');

-- The day she says the money came, which can be earlier than the day she tells it.
alter table public.payments add column received_on date;
update public.payments set received_on = (received_at at time zone 'Asia/Kolkata')::date;
create function private.payment_day() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.received_on is null then
    select happened_on into new.received_on from public.turns where id = new.turn_id;
  end if;
  return new;
end;
$$;
create trigger payment_day before insert on public.payments for each row execute function private.payment_day();
alter table public.payments alter column received_on set not null;
create index on public.payments (user_id, received_on);

-- When an order gets smaller, an allocation is marked as void and a smaller one takes its place.
alter table public.payment_allocations drop constraint payment_allocations_payment_id_order_id_turn_id_key;
create unique index one_live_allocation on public.payment_allocations (payment_id, order_id, turn_id) where voided_at is null;
-- Which event took how much of this money off the order. Taking that event back puts it on again, and older reports still count it.
-- The event is written a moment after the money is freed, so this is checked at the end.
alter table public.payment_allocations
  add column released_by uuid,
  add column released_paise bigint check (released_paise between 1 and amount_paise),
  add check ((released_by is null) = (released_paise is null) and (released_by is null or voided_at is not null)),
  add foreign key (user_id, released_by) references public.turns (user_id, id) deferrable initially deferred;
create index on public.payment_allocations (released_by) where released_by is not null;

-- Money that belongs to no customer: business expenses, and income such as scrap cloth sold.
create table public.cash_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  turn_id uuid not null unique,
  kind text not null check (kind in ('expense', 'income')),
  category text not null check (category in ('materials', 'transport', 'rent', 'electricity', 'labour', 'other')),
  description text check (length(description) <= 200),
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  happened_on date not null,
  voided_at timestamptz,
  foreign key (user_id, turn_id) references public.turns (user_id, id)
);
create index on public.cash_entries (user_id, happened_on);

-- Money given back to a customer. It can only come from money that customer paid.
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  customer_id uuid not null,
  turn_id uuid not null unique,
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  refunded_on date not null,
  voided_at timestamptz,
  unique (user_id, customer_id, id),
  foreign key (user_id, customer_id, turn_id) references public.turns (user_id, customer_id, id)
);
create index on public.refunds (user_id, refunded_on);
create table public.refund_parts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  customer_id uuid not null,
  refund_id uuid not null,
  payment_id uuid not null,
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  voided_at timestamptz,
  unique (refund_id, payment_id),
  foreign key (user_id, customer_id, refund_id) references public.refunds (user_id, customer_id, id),
  foreign key (user_id, customer_id, payment_id) references public.payments (user_id, customer_id, id)
);
create index on public.refund_parts (payment_id);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  turn_id uuid not null unique,
  seq integer not null,
  number text not null,
  issued_at timestamptz not null default now(),
  unique (user_id, seq),
  foreign key (user_id, turn_id) references public.turns (user_id, id)
);

-- Without a row here, an entry is only what she said herself. Nothing adds a row by itself.
create table public.evidence_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  turn_id uuid not null,
  level text not null check (level in ('document_supported', 'reconciled', 'shg_attested')),
  added_by uuid not null,
  added_at timestamptz not null default now(),
  file_type text check (file_type in ('image/jpeg', 'image/png', 'application/pdf')),
  file bytea check (octet_length(file) <= 700000),
  foreign key (user_id, turn_id) references public.turns (user_id, id),
  check ((level = 'document_supported') = (file is not null and file_type is not null)),
  -- Nobody can attest their own records.
  check (level <> 'shg_attested' or added_by <> user_id)
);
create index on public.evidence_records (user_id, turn_id);
create unique index one_attestation on public.evidence_records (turn_id, added_by) where level = 'shg_attested';

-- Who may attest for whom. Only the project owner writes here, in the SQL editor.
create table private.shg_attesters (
  attester_id uuid not null references auth.users (id) on delete cascade,
  member_id uuid not null references auth.users (id) on delete cascade,
  primary key (attester_id, member_id),
  check (attester_id <> member_id)
);
alter table private.shg_attesters enable row level security;
revoke all on private.shg_attesters from public, anon, authenticated;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  owner_name text check (length(owner_name) <= 80),
  business_name text check (length(business_name) <= 80),
  language text not null check (language in ('kn', 'hi', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------- row level security

do $$
declare v_table text;
begin
  foreach v_table in array array['batches', 'cash_entries', 'refunds', 'refund_parts', 'receipts', 'evidence_records', 'profiles'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('create policy "read own" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated', v_table);
    execute format('grant select on public.%I to authenticated', v_table);
  end loop;
end;
$$;

-- ---------------------------------------------------------------- sums

create or replace view public.order_balances with (security_invoker = true) as
select
  o.user_id,
  o.customer_id,
  o.id as order_id,
  o.item,
  o.total_paise,
  o.created_at,
  -- A cancelled order is owed nothing.
  (case when o.status = 'cancelled' then 0
    else o.total_paise - coalesce(sum(a.amount_paise) filter (where p.voided_at is null and p.id is not null and a.voided_at is null), 0) end)::bigint as balance_paise,
  o.status,
  o.ordered_on,
  o.due_on,
  coalesce(sum(a.amount_paise) filter (where p.voided_at is null and p.id is not null and a.voided_at is null), 0)::bigint as paid_paise
from public.orders o
left join public.payment_allocations a on a.user_id = o.user_id and a.order_id = o.id
left join public.payments p on p.id = a.payment_id
group by o.id;

create or replace view public.unused_advances with (security_invoker = true) as
select p.user_id, p.customer_id, p.id as payment_id, p.received_at, (p.amount_paise - u.used)::bigint as left_paise
from public.payments p
cross join lateral (
  select coalesce((select sum(a.amount_paise) from public.payment_allocations a where a.payment_id = p.id and a.voided_at is null), 0)
    + coalesce((select sum(r.amount_paise) from public.refund_parts r where r.payment_id = p.id and r.voided_at is null), 0) as used
) u
where p.voided_at is null and p.amount_paise > u.used;

-- ---------------------------------------------------------------- guards

create or replace function private.check_allocation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_payment bigint;
  v_order bigint;
begin
  select amount_paise into v_payment from public.payments where id = new.payment_id for update;
  select case when status = 'cancelled' then 0 else total_paise end into v_order from public.orders where id = new.order_id for update;
  if (select sum(amount_paise) from public.payment_allocations where payment_id = new.payment_id and voided_at is null)
    + coalesce((select sum(amount_paise) from public.refund_parts where payment_id = new.payment_id and voided_at is null), 0) > v_payment then
    raise exception 'allocations are more than the payment' using errcode = '23514';
  end if;
  if (select sum(a.amount_paise) from public.payment_allocations a join public.payments p on p.id = a.payment_id
      where a.order_id = new.order_id and p.voided_at is null and a.voided_at is null) > v_order then
    raise exception 'allocations are more than the order' using errcode = '23514';
  end if;
  return null;
end;
$$;

create function private.check_refund_part() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_payment public.payments%rowtype;
begin
  select * into v_payment from public.payments where id = new.payment_id for update;
  if new.voided_at is null and (v_payment.voided_at is not null
    or coalesce((select sum(amount_paise) from public.payment_allocations where payment_id = new.payment_id and voided_at is null), 0)
      + (select sum(amount_paise) from public.refund_parts where payment_id = new.payment_id and voided_at is null) > v_payment.amount_paise) then
    raise exception 'refunds are more than the payment' using errcode = '23514';
  end if;
  return null;
end;
$$;
create trigger check_refund_part after insert or update on public.refund_parts
  for each row execute function private.check_refund_part();

create function private.check_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select coalesce(sum(a.amount_paise), 0) from public.payment_allocations a join public.payments p on p.id = a.payment_id
      where a.order_id = new.id and p.voided_at is null and a.voided_at is null)
    > (case when new.status = 'cancelled' then 0 else new.total_paise end) then
    raise exception 'the order is smaller than the money on it' using errcode = '23514';
  end if;
  return null;
end;
$$;
create trigger check_order after update of total_paise, status on public.orders
  for each row execute function private.check_order();

-- ---------------------------------------------------------------- one entry

-- One saved entry, whatever its kind, and what taking it back would change, from the records as they are now.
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

-- Everything about one entry, for its own page.
create function public.entry_detail(p_turn_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select public.saved_entry(t.id) || jsonb_build_object(
    'said', t.input_text, 'inputKind', t.input_kind,
    'events', (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'event', e.event, 'amountPaise', e.amount_paise, 'reason', e.reason) order by e.id), '[]')
      from public.ledger_events e where e.user_id = t.user_id and e.turn_id = t.id),
    'proofs', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'level', v.level, 'at', v.added_at, 'hasFile', v.file is not null) order by v.added_at), '[]')
      from public.evidence_records v where v.user_id = t.user_id and v.turn_id = t.id)
  )
  from public.turns t
  where t.id = p_turn_id and t.user_id = (select auth.uid()) and t.status in ('confirmed', 'reversed')
    and exists (select 1 from public.ledger_events e where e.turn_id = t.id and e.event = 'confirmed');
$$;

-- ---------------------------------------------------------------- lists and reports

-- Saved entries, newest day first. p_before_* is the last entry of the page before.
create function public.entry_history(
  p_from date default null, p_to date default null, p_customer_id uuid default null, p_kinds text[] default null,
  p_status text default null, p_search text default null, p_before_on date default null, p_before_seq bigint default null, p_limit integer default 30
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with page as (
    select t.id, t.happened_on, e.id as seq
    from public.turns t
    join public.ledger_events e on e.user_id = t.user_id and e.turn_id = t.id and e.event = 'confirmed'
    where t.user_id = (select auth.uid()) and t.status in ('confirmed', 'reversed')
      and (p_from is null or t.happened_on >= p_from) and (p_to is null or t.happened_on <= p_to)
      and (p_customer_id is null or t.customer_id = p_customer_id)
      and (p_kinds is null or t.kind = any (p_kinds))
      and (p_status is null or t.status = p_status)
      and (p_before_on is null or (t.happened_on, e.id) < (p_before_on, p_before_seq))
      and (coalesce(btrim(p_search), '') = '' or position(lower(btrim(p_search)) in lower(concat_ws(' ', t.description,
        -- Several entries of one recording share its words, so those would find all of them.
        case when t.batch_id is null then t.input_text end,
        (select concat_ws(' ', c.name, c.note, (select string_agg(a.alias, ' ') from public.aliases a where a.user_id = c.user_id and a.customer_id = c.id))
          from public.customers c where c.user_id = t.user_id and c.id = t.customer_id),
        (select o.item from public.orders o where o.user_id = t.user_id and o.id = t.order_id),
        (select q.number from public.receipts q where q.turn_id = t.id)))) > 0)
    order by t.happened_on desc, e.id desc
    limit least(greatest(coalesce(p_limit, 30), 1), 500) + 1
  ), kept as (
    select * from page order by happened_on desc, seq desc limit least(greatest(coalesce(p_limit, 30), 1), 500)
  )
  select jsonb_build_object(
    'entries', (select coalesce(jsonb_agg(public.saved_entry(id) order by happened_on desc, seq desc), '[]') from kept),
    'more', (select count(*) from page) > (select count(*) from kept)
  );
$$;

-- What happened in a period, worked out from the saved records with every correction made since.
-- Her orders as they were at the end of a day: the price of that day, and also those that were cancelled later.
-- An order that was itself taken back was a mistake and never counts.
create function public.orders_on(p_day date) returns table (id uuid, customer_id uuid, total_paise bigint, ordered_on date)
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

create function public.business_report(p_from date, p_to date) returns jsonb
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

create or replace function public.today_summary() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with owed as (
    select c.id as customer_id, c.name, c.note, b.order_id, b.item, b.total_paise, b.balance_paise, b.created_at, b.due_on
    from public.order_balances b
    join public.customers c on c.user_id = b.user_id and c.id = b.customer_id
    where b.user_id = (select auth.uid()) and b.balance_paise > 0
  ), advances as (
    select c.id, c.name, c.note, sum(u.left_paise)::bigint as left_paise
    from public.unused_advances u
    join public.customers c on c.user_id = u.user_id and c.id = u.customer_id
    where u.user_id = (select auth.uid())
    group by c.id
  )
  select jsonb_build_object(
    'day', to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
    'owedPaise', (select coalesce(sum(balance_paise), 0) from owed),
    'receivedPaise', (
      select coalesce(sum(p.amount_paise), 0) from public.payments p
      where p.user_id = (select auth.uid()) and p.voided_at is null and p.received_on = (now() at time zone 'Asia/Kolkata')::date
    ),
    'orders', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', order_id, 'customerId', customer_id, 'customerName', name, 'customerNote', note, 'item', item,
        'totalPaise', total_paise, 'balancePaise', balance_paise
      ) order by name, note, created_at, item), '[]') from owed
    ),
    'dueSoon', (
      select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'customerId', c.id, 'customerName', c.name, 'item', o.item, 'dueOn', to_char(o.due_on, 'YYYY-MM-DD')) order by o.due_on, c.name), '[]')
      from public.orders o join public.customers c on c.user_id = o.user_id and c.id = o.customer_id
      where o.user_id = (select auth.uid()) and o.status = 'open' and o.due_on <= (now() at time zone 'Asia/Kolkata')::date + 7
    ),
    'advances', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'customerId', id, 'customerName', name, 'customerNote', note, 'leftPaise', left_paise
      ) order by name, note), '[]') from advances
    )
  );
$$;

create function public.customer_list(p_search text default null, p_offset integer default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with found as (
    select c.id, c.name, c.note from public.customers c
    where c.user_id = (select auth.uid()) and (coalesce(btrim(p_search), '') = '' or position(lower(btrim(p_search)) in lower(concat_ws(' ', c.name, c.note,
      (select string_agg(a.alias, ' ') from public.aliases a where a.user_id = c.user_id and a.customer_id = c.id)))) > 0)
  ), page as (select * from found order by lower(name), note, id limit 50 offset greatest(coalesce(p_offset, 0), 0))
  select jsonb_build_object('count', (select count(*) from found), 'customers', coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'note', c.note,
    'duePaise', (select coalesce(sum(b.balance_paise), 0) from public.order_balances b where b.user_id = (select auth.uid()) and b.customer_id = c.id),
    'openOrders', (select count(*) from public.orders o where o.user_id = (select auth.uid()) and o.customer_id = c.id and o.status = 'open'),
    'advancePaise', (select coalesce(sum(u.left_paise), 0) from public.unused_advances u where u.user_id = (select auth.uid()) and u.customer_id = c.id)
  ) order by lower(c.name), c.note, c.id), '[]')) from page c;
$$;

create function public.customer_detail(p_customer_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'note', c.note,
    'aliases', (select coalesce(jsonb_agg(a.alias order by a.alias), '[]') from public.aliases a where a.user_id = c.user_id and a.customer_id = c.id),
    'duePaise', (select coalesce(sum(b.balance_paise), 0) from public.order_balances b where b.user_id = c.user_id and b.customer_id = c.id),
    'advancePaise', (select coalesce(sum(u.left_paise), 0) from public.unused_advances u where u.user_id = c.user_id and u.customer_id = c.id),
    'orderedPaise', (select coalesce(sum(o.total_paise), 0) from public.orders o where o.user_id = c.user_id and o.customer_id = c.id and o.status <> 'cancelled'),
    'receivedPaise', (select coalesce(sum(p.amount_paise), 0) from public.payments p where p.user_id = c.user_id and p.customer_id = c.id and p.voided_at is null),
    'refundPaise', (select coalesce(sum(r.amount_paise), 0) from public.refunds r where r.user_id = c.user_id and r.customer_id = c.id and r.voided_at is null),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', b.order_id, 'item', b.item, 'totalPaise', b.total_paise, 'paidPaise', b.paid_paise,
        'balancePaise', b.balance_paise, 'status', b.status, 'orderedOn', to_char(b.ordered_on, 'YYYY-MM-DD'), 'dueOn', to_char(b.due_on, 'YYYY-MM-DD'))
        order by b.ordered_on desc, b.created_at desc), '[]')
      from public.order_balances b where b.user_id = c.user_id and b.customer_id = c.id)
  )
  from public.customers c where c.id = p_customer_id and c.user_id = (select auth.uid());
$$;

create function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ownerName', (select owner_name from public.profiles where user_id = auth.uid()),
    'businessName', (select business_name from public.profiles where user_id = auth.uid()),
    'language', (select language from public.profiles where user_id = auth.uid()),
    'canClear', exists (select 1 from private.demo_users where user_id = auth.uid()),
    'hasEntries', exists (select 1 from public.ledger_events where user_id = auth.uid() and event = 'confirmed')
      or exists (select 1 from public.customers where user_id = auth.uid())
  );
$$;

-- What a lender or a group leader may want to see. It counts what kind of proof there is. It judges nothing.
create function public.passport(p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with e as (
    select t.id, t.kind, t.customer_id, t.happened_on, t.amount_paise,
      (select coalesce(array_agg(distinct v.level), '{}') from public.evidence_records v where v.user_id = t.user_id and v.turn_id = t.id) as levels
    from public.turns t
    where t.user_id = (select auth.uid()) and t.status = 'confirmed' and t.happened_on between p_from and p_to and t.kind <> 'customer'
      and exists (select 1 from public.ledger_events x where x.user_id = t.user_id and x.turn_id = t.id and x.event = 'confirmed')
  )
  select jsonb_build_object(
    'report', public.business_report(p_from, p_to),
    'firstOn', (select to_char(min(happened_on), 'YYYY-MM-DD') from e),
    'activeDays', (select count(distinct happened_on) from e),
    'activeMonths', (select count(distinct date_trunc('month', happened_on)) from e),
    'customerCount', (select count(distinct customer_id) from e where customer_id is not null),
    'returningCount', (select count(*) from (select customer_id from e where kind = 'order' group by customer_id having count(*) > 1) r),
    'evidence', jsonb_build_object(
      'self_reported', (select count(*) from e where levels = '{}'),
      'document_supported', (select count(*) from e where 'document_supported' = any (levels)),
      'reconciled', (select count(*) from e where 'reconciled' = any (levels)),
      'shg_attested', (select count(*) from e where 'shg_attested' = any (levels)))
  );
$$;

-- ---------------------------------------------------------------- review lists

-- Everything needed to understand what she said against her own records.
create function public.batch_context() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'today', to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
    'batch', (select jsonb_build_object('id', b.id, 'version', b.version, 'items', b.items)
      from public.batches b where b.user_id = (select auth.uid()) and b.status = 'open'),
    'customers', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'note', c.note,
        'aliases', (select coalesce(jsonb_agg(a.alias order by a.alias), '[]') from public.aliases a where a.user_id = c.user_id and a.customer_id = c.id),
        'advancePaise', (select coalesce(sum(u.left_paise), 0) from public.unused_advances u where u.user_id = c.user_id and u.customer_id = c.id)
      ) order by c.name, c.note, c.id), '[]') from public.customers c where c.user_id = (select auth.uid())),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', b.order_id, 'customerId', b.customer_id, 'item', b.item, 'totalPaise', b.total_paise,
        'paidPaise', b.paid_paise, 'balancePaise', b.balance_paise, 'status', b.status) order by b.created_at, b.item, b.order_id), '[]')
      from public.order_balances b where b.user_id = (select auth.uid()) and b.status <> 'cancelled'
        and (b.status = 'open' or b.balance_paise > 0 or b.created_at > now() - interval '180 days')),
    -- To notice something that was already saved.
    'recent', (select coalesce(jsonb_agg(jsonb_build_object('kind', t.kind, 'customerId', t.customer_id, 'amountPaise', t.amount_paise,
        'on', to_char(t.happened_on, 'YYYY-MM-DD'), 'item', t.description, 'category', t.category, 'at', t.updated_at) order by t.updated_at desc), '[]')
      from public.turns t where t.user_id = (select auth.uid()) and t.status = 'confirmed' and t.updated_at > now() - interval '24 hours')
  );
$$;

-- Puts a list in place of the open one. Saves no money. p_batch_id null starts a list.
create function public.save_batch(p_batch_id uuid, p_version integer, p_language text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_version integer;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'a list is needed' using errcode = '22023'; end if;
  if p_batch_id is null then
    if jsonb_array_length(p_items) = 0 then return jsonb_build_object('result', 'closed'); end if;
    -- A list takes the place of an unfinished single payment. Nothing of that was saved.
    perform private.close_conversation(v.id, 'replaced') from (
      select id from public.conversations where user_id = v_user and status = 'open' for update) v;
    insert into public.batches (user_id, language, items) values (v_user, p_language, p_items)
    on conflict do nothing returning id, version into v_id, v_version;
  elsif jsonb_array_length(p_items) = 0 then
    update public.batches set status = 'closed', items = '[]', version = version + 1, last_activity_at = now()
    where id = p_batch_id and user_id = v_user and status = 'open' and version = p_version;
    return jsonb_build_object('result', case when found then 'closed' else 'stale' end);
  else
    update public.batches set items = p_items, language = p_language, version = version + 1, last_activity_at = now()
    where id = p_batch_id and user_id = v_user and status = 'open' and version = p_version
    returning id, version into v_id, v_version;
  end if;
  if v_id is null then return jsonb_build_object('result', 'stale'); end if;
  return jsonb_build_object('result', 'saved', 'id', v_id, 'version', v_version);
end;
$$;

-- ---------------------------------------------------------------- saving

-- Frees money from an order until only p_keep is left on it. The freed money becomes the customer's advance.
-- p_by is the event that does it, so that taking it back can put the money on the order again.
create function private.release_money(p_user uuid, p_order_id uuid, p_keep bigint, p_by uuid) returns void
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
create function private.put_money_back(p_user uuid, p_order_id uuid, p_by uuid) returns void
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

-- Refuses one event of a list, and with it the whole list. confirm_batch turns this into an answer.
create function private.refuse(p_item jsonb, p_why text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', p_why using errcode = 'SB001', detail = p_item ->> 'id';
end;
$$;

-- Saves one event. Every id, amount and date is checked again here, against the records as they are now.
create function private.post_event(p_user uuid, p_batch public.batches, p_item jsonb) returns uuid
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

-- Saves the chosen events of a list. One transaction: all of them, or none.
create function public.confirm_batch(p_batch_id uuid, p_version integer, p_item_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_batch public.batches%rowtype;
  v_chosen jsonb;
  v_item jsonb;
  v_people uuid[];
  v_rest jsonb;
  v_why text;
  v_which text;
  v_repeat boolean;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if coalesce(cardinality(p_item_ids), 0) not between 1 and 40 then raise exception 'choose what to save' using errcode = '22023'; end if;
  -- A second confirmation of the same list waits here until the first has finished.
  select * into v_batch from public.batches where id = p_batch_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;

  v_repeat := (select count(distinct batch_item_id) from public.turns where user_id = v_user and batch_id = p_batch_id and batch_item_id = any (p_item_ids))
    = (select count(distinct x) from unnest(p_item_ids) x);
  if not v_repeat then
    if v_batch.status <> 'open' or v_batch.version is distinct from p_version then return jsonb_build_object('result', 'stale'); end if;
    select jsonb_agg(i order by array_position(
      array['customer', 'order', 'order_change', 'payment', 'use_advance', 'order_done', 'order_cancel', 'refund', 'income', 'expense'], i -> 'post' ->> 'kind'), n)
    into v_chosen from jsonb_array_elements(v_batch.items) with ordinality z (i, n) where (i ->> 'id')::uuid = any (p_item_ids);
    -- An event with an open question has no post, and can never be saved.
    if coalesce(jsonb_array_length(v_chosen), 0) <> (select count(distinct x) from unnest(p_item_ids) x)
      or exists (select 1 from jsonb_array_elements(v_chosen) i where jsonb_typeof(i -> 'post') is distinct from 'object') then
      return jsonb_build_object('result', 'stale');
    end if;

    select array_agg(distinct (i -> 'post' ->> 'customerId')::uuid) into v_people from jsonb_array_elements(v_chosen) i;
    perform 1 from public.payments where user_id = v_user and customer_id = any (v_people) order by received_at, id for update;
    perform 1 from public.orders where user_id = v_user and customer_id = any (v_people) order by id for update;

    begin
      for v_item in select value from jsonb_array_elements(v_chosen) loop
        perform private.post_event(v_user, v_batch, v_item);
      end loop;
    exception when sqlstate 'SB001' then
      get stacked diagnostics v_why = message_text, v_which = pg_exception_detail;
      return jsonb_build_object('result', 'refused', 'why', v_why, 'itemId', v_which);
    end;

    select coalesce(jsonb_agg(i order by n), '[]') into v_rest
    from jsonb_array_elements(v_batch.items) with ordinality z (i, n) where not (i ->> 'id')::uuid = any (p_item_ids);
    update public.batches set version = version + 1, last_activity_at = now(), items = v_rest,
      status = case when jsonb_array_length(v_rest) = 0 then 'closed' else 'open' end
    where id = p_batch_id;
  end if;

  return jsonb_build_object('result', case when v_repeat then 'already_saved' else 'saved' end, 'entries', (
    select jsonb_agg(public.saved_entry(t.id) || jsonb_build_object('itemId', t.batch_item_id) order by e.id)
    from public.turns t join public.ledger_events e on e.turn_id = t.id and e.event = 'confirmed'
    where t.user_id = v_user and t.batch_item_id = any (p_item_ids)));
end;
$$;

-- Takes back one confirmed entry of any kind. Nothing is deleted.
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

-- ---------------------------------------------------------------- customers, profile, receipts, evidence

-- The old name stays as another name for her, so nothing she said before stops working.
create function public.update_customer(p_customer_id uuid, p_name text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old text;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 1 and 80 then return jsonb_build_object('result', 'bad_input'); end if;
  select name into v_old from public.customers where id = p_customer_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if v_old <> btrim(p_name) then
    insert into public.aliases (user_id, customer_id, alias) values (v_user, p_customer_id, v_old) on conflict do nothing;
  end if;
  update public.customers set name = btrim(p_name), note = nullif(left(btrim(p_note), 80), ''), updated_at = now() where id = p_customer_id;
  return jsonb_build_object('result', 'saved');
end;
$$;

create function public.save_profile(p_owner_name text, p_business_name text, p_language text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into public.profiles (user_id, owner_name, business_name, language)
  values (auth.uid(), nullif(btrim(p_owner_name), ''), nullif(btrim(p_business_name), ''), p_language)
  on conflict (user_id) do update set owner_name = excluded.owner_name, business_name = excluded.business_name,
    language = excluded.language, updated_at = now();
end;
$$;

-- Gives a saved payment or refund its receipt number, once, and returns what goes on the receipt.
create function public.issue_receipt(p_turn_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_turn public.turns%rowtype;
  v_receipt public.receipts%rowtype;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into v_turn from public.turns where id = p_turn_id and user_id = v_user for update;
  if not found or v_turn.status not in ('confirmed', 'reversed') or v_turn.kind not in ('payment', 'refund') or public.saved_entry(p_turn_id) is null then
    return jsonb_build_object('result', 'not_found');
  end if;
  if v_turn.status = 'reversed' then return jsonb_build_object('result', 'reversed'); end if;
  select * into v_receipt from public.receipts where turn_id = p_turn_id;
  if not found then
    -- One number at a time for each user.
    perform pg_advisory_xact_lock(hashtextextended('receipt:' || v_user::text, 0));
    insert into public.receipts (user_id, turn_id, seq, number)
    select v_user, p_turn_id, n, 'SB-' || upper(left(md5(v_user::text), 6)) || '-' || lpad(n::text, 4, '0')
    from (select coalesce(max(seq), 0) + 1 as n from public.receipts where user_id = v_user) s
    returning * into v_receipt;
  end if;
  return jsonb_build_object('result', 'issued', 'number', v_receipt.number, 'issuedAt', v_receipt.issued_at,
    'entry', public.saved_entry(p_turn_id), 'profile', public.my_profile());
end;
$$;

-- She attaches a photo or a bill. That says a document exists, not that everything in it was checked.
create function public.add_document(p_turn_id uuid, p_file_type text, p_file_base64 text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform 1 from public.turns where id = p_turn_id and user_id = v_user and status = 'confirmed' and kind <> 'customer' for update;
  if not found or public.saved_entry(p_turn_id) is null then return jsonb_build_object('result', 'not_found'); end if;
  if (select count(*) from public.evidence_records where user_id = v_user and turn_id = p_turn_id and level = 'document_supported') >= 3 then
    return jsonb_build_object('result', 'too_many');
  end if;
  insert into public.evidence_records (user_id, turn_id, level, added_by, file_type, file)
  values (v_user, p_turn_id, 'document_supported', v_user, p_file_type, decode(p_file_base64, 'base64'));
  return jsonb_build_object('result', 'added');
end;
$$;

create function public.document_file(p_evidence_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('type', file_type, 'base64', encode(file, 'base64'))
  from public.evidence_records where id = p_evidence_id and user_id = (select auth.uid()) and file is not null;
$$;

-- Only someone the project owner has named for this member can attest, and never for herself.
create function public.attest_entry(p_turn_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_member uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select t.user_id into v_member from public.turns t
  join private.shg_attesters s on s.member_id = t.user_id and s.attester_id = auth.uid()
  where t.id = p_turn_id and t.status = 'confirmed' and t.kind <> 'customer';
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  insert into public.evidence_records (user_id, turn_id, level, added_by) values (v_member, p_turn_id, 'shg_attested', auth.uid())
  on conflict do nothing;
  return jsonb_build_object('result', 'attested');
end;
$$;

-- ---------------------------------------------------------------- a clean account

-- Empties the account of a named demo user. It puts nothing back: no invented customer, order or payment.
create or replace function private.reset_demo_data() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  -- Let anything that is already running finish first.
  perform 1 from public.batches where user_id = v_user order by id for update;
  perform 1 from public.conversations where user_id = v_user order by id for update;
  perform 1 from public.turns where user_id = v_user order by id for update;
  perform 1 from public.payments where user_id = v_user order by received_at, id for update;
  perform 1 from public.orders where user_id = v_user order by id for update;
  perform set_config('sakhibiz.resetting', v_user::text, true);
  delete from public.ledger_events where user_id = v_user;
  delete from public.evidence_records where user_id = v_user;
  delete from public.receipts where user_id = v_user;
  delete from public.refund_parts where user_id = v_user;
  delete from public.refunds where user_id = v_user;
  delete from public.cash_entries where user_id = v_user;
  delete from public.payment_allocations where user_id = v_user;
  delete from public.payments where user_id = v_user;
  update public.turns set replaced_by = null where user_id = v_user and replaced_by is not null;
  delete from public.turns where user_id = v_user;
  delete from public.batches where user_id = v_user;
  delete from public.conversations where user_id = v_user;
  delete from public.orders where user_id = v_user;
  delete from public.customers where user_id = v_user;
  delete from public.profiles where user_id = v_user;
  perform set_config('sakhibiz.resetting', '', true);
end;
$$;

-- ---------------------------------------------------------------- who may call what

revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare v_function regprocedure;
begin
  for v_function in
    select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
      'entry_detail', 'entry_history', 'orders_on', 'business_report', 'customer_list', 'customer_detail', 'my_profile', 'passport', 'batch_context',
      'save_batch', 'confirm_batch', 'update_customer', 'save_profile', 'issue_receipt', 'add_document', 'document_file', 'attest_entry')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to authenticated', v_function);
  end loop;
end;
$$;

commit;
