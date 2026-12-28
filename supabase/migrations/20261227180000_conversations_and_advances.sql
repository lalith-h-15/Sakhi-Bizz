-- SakhiBiz phase 3: conversations and customer advances.
-- Run after 20261227120000_payment_journey.sql. It is one transaction: all of it happens, or none.
-- Locks are always taken in this order: conversation, turn, payments, order.
begin;

-- Helpers live here. Supabase's API does not offer this schema, and nobody else may use it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------- tables

-- What is known so far, and what was asked. It holds no money and approves nothing.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_reason text check (closed_reason in ('confirmed', 'cancelled', 'replaced', 'expired')),
  language text not null check (language in ('kn', 'hi', 'en')),
  -- Goes up with every step, so an answer to an old question is refused.
  version integer not null default 0,
  kind text not null default 'payment' check (kind in ('payment', 'use_advance')),
  customer_id uuid,
  order_id uuid,
  -- The item as she said it, until it is matched to an order.
  item text check (length(item) <= 80),
  amount_paise bigint check (amount_paise between 1 and 1000000000),
  as_advance boolean not null default false,
  question jsonb check (length(question::text) <= 8000),
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array' and length(options::text) <= 20000),
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, customer_id) references public.customers (user_id, id),
  foreign key (user_id, customer_id, order_id) references public.orders (user_id, customer_id, id),
  check (order_id is null or customer_id is not null),
  check ((status = 'closed') = (closed_reason is not null))
);
create unique index one_open_conversation on public.conversations (user_id) where status = 'open';

alter table public.turns
  add column conversation_id uuid,
  add column kind text not null default 'payment' check (kind in ('payment', 'use_advance')),
  -- The part that goes to the order. The rest of a payment is an advance.
  add column order_paise bigint,
  add column replaced_by uuid;
update public.turns set order_paise = amount_paise where order_id is not null;
alter table public.turns
  add unique (user_id, id),
  add foreign key (user_id, conversation_id) references public.conversations (user_id, id),
  add foreign key (user_id, replaced_by) references public.turns (user_id, id),
  drop constraint turns_input_kind_check,
  add constraint turns_input_kind_check check (input_kind in ('voice', 'typed', 'tap')),
  drop constraint turns_check,
  add constraint turns_check check (
    status not in ('pending_confirmation', 'confirmed')
    or coalesce(
      customer_id is not null
      and order_paise between 0 and amount_paise
      and (order_id is null) = (order_paise = 0)
      and (kind = 'payment' or order_paise = amount_paise),
      false
    )
  );
create unique index one_live_card on public.turns (user_id)
  where status = 'pending_confirmation' and conversation_id is not null;
create index on public.turns (user_id, conversation_id);

-- Every allocation names the turn she confirmed. An advance can go to one order more than once.
alter table public.payment_allocations
  add column turn_id uuid,
  add column created_at timestamptz not null default now();
update public.payment_allocations a set turn_id = p.turn_id, created_at = p.received_at
from public.payments p where p.id = a.payment_id;
alter table public.payment_allocations
  alter column turn_id set not null,
  drop constraint payment_allocations_payment_id_order_id_key,
  add unique (payment_id, order_id, turn_id),
  add foreign key (user_id, customer_id, turn_id) references public.turns (user_id, customer_id, id);

-- What happened and when. Rows are only ever added.
create table public.ledger_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  event text not null check (event in
    ('proposed', 'corrected', 'cancelled', 'replaced', 'expired', 'confirmed', 'payment_saved', 'advance_saved', 'advance_used')),
  turn_id uuid not null,
  payment_id uuid references public.payments (id),
  amount_paise bigint not null,
  foreign key (user_id, turn_id) references public.turns (user_id, id)
);
create index on public.ledger_events (user_id, turn_id);

-- The part of each payment that no order has used.
create view public.unused_advances with (security_invoker = true) as
select p.user_id, p.customer_id, p.id as payment_id, p.received_at,
  (p.amount_paise - coalesce(sum(a.amount_paise), 0))::bigint as left_paise
from public.payments p
left join public.payment_allocations a on a.payment_id = p.id
where p.voided_at is null
group by p.id
having p.amount_paise > coalesce(sum(a.amount_paise), 0);

-- ------------------------------------------------- row level security

alter table public.conversations enable row level security;
alter table public.ledger_events enable row level security;
create policy "read own" on public.conversations for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own" on public.ledger_events for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.conversations, public.ledger_events, public.unused_advances from public, anon, authenticated;
grant select on public.conversations, public.ledger_events, public.unused_advances to authenticated;

-- ---------------------------------------------------------------- guards

-- The last line of defence. It holds even if a function above it is wrong.
create function private.check_allocation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_payment bigint;
  v_order bigint;
begin
  select amount_paise into v_payment from public.payments where id = new.payment_id for update;
  select total_paise into v_order from public.orders where id = new.order_id for update;
  if (select sum(amount_paise) from public.payment_allocations where payment_id = new.payment_id) > v_payment then
    raise exception 'allocations are more than the payment' using errcode = '23514';
  end if;
  if (select sum(a.amount_paise) from public.payment_allocations a join public.payments p on p.id = a.payment_id
      where a.order_id = new.order_id and p.voided_at is null) > v_order then
    raise exception 'allocations are more than the order' using errcode = '23514';
  end if;
  return null;
end;
$$;
create trigger check_allocation after insert or update on public.payment_allocations
  for each row execute function private.check_allocation();

-- History can only go away with the demo reset, or together with the user.
create function private.keep_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and (
    current_setting('sakhibiz.resetting', true) = old.user_id::text
    or not exists (select 1 from auth.users where id = old.user_id)
  ) then
    return old;
  end if;
  raise exception 'history cannot be changed' using errcode = '42501';
end;
$$;
create trigger keep_history before update or delete on public.ledger_events
  for each row execute function private.keep_history();

-- ---------------------------------------------------------------- helpers

create function private.is_expired(p_last_activity timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_last_activity < now() - interval '30 minutes';
$$;

-- Kills the live card of a conversation, if there is one.
create function private.drop_card(p_conversation_id uuid, p_why text) returns void
language plpgsql set search_path = '' as $$
begin
  with dropped as (
    update public.turns set status = 'cancelled', reason = p_why, updated_at = now()
    where conversation_id = p_conversation_id and status = 'pending_confirmation'
    returning id, user_id, amount_paise
  )
  insert into public.ledger_events (user_id, event, turn_id, amount_paise)
  select user_id, p_why, id, amount_paise from dropped;
end;
$$;

create function private.close_conversation(p_conversation_id uuid, p_why text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_why <> 'confirmed' then perform private.drop_card(p_conversation_id, p_why); end if;
  update public.conversations set status = 'closed', closed_reason = p_why, version = version + 1
  where id = p_conversation_id;
end;
$$;

-- Finds the conversation this step belongs to and locks it, or starts one.
-- Null means that things changed since the caller looked.
create function private.start_step(p_user uuid, p_conversation_id uuid, p_version integer, p_restart boolean, p_language text)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_open public.conversations%rowtype;
  v_id uuid;
begin
  select * into v_open from public.conversations where user_id = p_user and status = 'open' for update;
  if found and private.is_expired(v_open.last_activity_at) then
    perform private.close_conversation(v_open.id, 'expired');
    v_open := null;
  end if;
  if v_open.id is distinct from p_conversation_id then return null; end if;
  if v_open.id is not null then
    if v_open.version is distinct from p_version then return null; end if;
    if not coalesce(p_restart, false) then return v_open.id; end if;
    perform private.close_conversation(v_open.id, 'replaced');
  end if;
  insert into public.conversations (user_id, language) values (p_user, p_language)
  on conflict do nothing returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- reads

create or replace function public.payment_book() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'note', c.note,
    'aliases', (
      select coalesce(jsonb_agg(a.alias order by a.alias), '[]')
      from public.aliases a where a.user_id = c.user_id and a.customer_id = c.id
    ),
    'orders', (
      select coalesce(jsonb_agg(jsonb_build_object('id', b.order_id, 'item', b.item, 'balancePaise', b.balance_paise)
        order by b.created_at, b.item), '[]')
      from public.order_balances b
      where b.user_id = c.user_id and b.customer_id = c.id and b.balance_paise > 0
    ),
    'advancePaise', (
      select coalesce(sum(u.left_paise), 0) from public.unused_advances u
      where u.user_id = c.user_id and u.customer_id = c.id
    )
  ) order by c.name, c.note), '[]')
  from public.customers c
  where c.user_id = (select auth.uid());
$$;

create or replace function public.today_summary() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with owed as (
    select c.name, c.note, b.order_id, b.item, b.total_paise, b.balance_paise, b.created_at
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
      where p.user_id = (select auth.uid()) and p.voided_at is null
        and p.received_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
    ),
    'orders', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', order_id, 'customerName', name, 'customerNote', note, 'item', item,
        'totalPaise', total_paise, 'balancePaise', balance_paise
      ) order by name, note, created_at, item), '[]') from owed
    ),
    'advances', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'customerId', id, 'customerName', name, 'customerNote', note, 'leftPaise', left_paise
      ) order by name, note), '[]') from advances
    )
  );
$$;

-- What a card shows, worked out from the records as they are now.
create function public.turn_card(p_turn_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'turnId', t.id, 'kind', t.kind,
    'customerName', c.name, 'customerNote', c.note, 'item', b.item,
    'amountPaise', t.amount_paise, 'orderPaise', t.order_paise,
    'balanceBeforePaise', b.balance_paise, 'balanceAfterPaise', b.balance_paise - t.order_paise,
    'advanceBeforePaise', x.advance,
    'advanceAfterPaise', case t.kind when 'payment' then x.advance + t.amount_paise - t.order_paise else x.advance - t.amount_paise end
  )
  from public.turns t
  join public.customers c on c.user_id = t.user_id and c.id = t.customer_id
  left join public.order_balances b on b.user_id = t.user_id and b.order_id = t.order_id
  cross join lateral (
    select coalesce(sum(u.left_paise), 0)::bigint as advance from public.unused_advances u
    where u.user_id = t.user_id and u.customer_id = t.customer_id
  ) x
  where t.id = p_turn_id and t.user_id = (select auth.uid());
$$;

create or replace function public.saved_payment(p_turn_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    -- Using an advance creates no payment, so it has no payment id.
    'paymentId', p.id, 'customerName', c.name, 'customerNote', c.note, 'item', b.item,
    'amountPaise', t.amount_paise, 'balancePaise', b.balance_paise,
    'kind', t.kind, 'orderPaise', t.order_paise,
    'advancePaise', (
      select coalesce(sum(u.left_paise), 0) from public.unused_advances u
      where u.user_id = t.user_id and u.customer_id = t.customer_id
    )
  )
  from public.turns t
  join public.customers c on c.user_id = t.user_id and c.id = t.customer_id
  left join public.payments p on p.user_id = t.user_id and p.turn_id = t.id
  left join public.order_balances b on b.user_id = t.user_id and b.order_id = t.order_id
  where t.id = p_turn_id and t.user_id = (select auth.uid()) and t.status = 'confirmed';
$$;

-- The conversation to carry on with, or null. The card is null while a question is open.
create function public.open_conversation() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', v.id, 'version', v.version, 'kind', v.kind,
    'customerId', v.customer_id, 'orderId', v.order_id, 'item', v.item,
    'amountPaise', v.amount_paise, 'asAdvance', v.as_advance,
    'question', v.question, 'options', v.options,
    'card', (
      select public.turn_card(t.id) from public.turns t
      where t.user_id = v.user_id and t.conversation_id = v.id and t.status = 'pending_confirmation'
    )
  )
  from public.conversations v
  where v.user_id = (select auth.uid()) and v.status = 'open' and not private.is_expired(v.last_activity_at);
$$;

-- --------------------------------------------------------------- writes

-- Remembers what is known so far and the question she was asked. Any live card stops working.
create function public.ask_question(
  p_conversation_id uuid, p_version integer, p_restart boolean,
  p_input_kind text, p_language text, p_input_text text,
  p_kind text, p_customer_id uuid, p_order_id uuid, p_item text, p_amount_paise bigint, p_as_advance boolean,
  p_question jsonb, p_options jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_version integer;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_question ->> 'ask' is null then raise exception 'a question is needed' using errcode = '22023'; end if;
  v_id := private.start_step(v_user, p_conversation_id, p_version, p_restart, p_language);
  if v_id is null then return jsonb_build_object('result', 'stale'); end if;

  perform private.drop_card(v_id, 'corrected');
  update public.conversations set
    version = version + 1, last_activity_at = now(), language = p_language,
    kind = p_kind, customer_id = p_customer_id, order_id = p_order_id, item = p_item,
    amount_paise = p_amount_paise, as_advance = p_as_advance, question = p_question, options = p_options
  where id = v_id returning version into v_version;
  insert into public.turns (user_id, conversation_id, input_kind, language, input_text, status, reason)
  values (v_user, v_id, p_input_kind, p_language, p_input_text, 'needs_clarification', p_question ->> 'ask');
  return jsonb_build_object('result', 'asked', 'id', v_id, 'version', v_version);
end;
$$;

-- Stores a card for a payment, an advance, or the use of an advance. Saves no money.
-- p_order_id null: all of it is an advance. p_rest_as_advance: she chose to keep what is over the balance as an advance.
-- For use_advance, p_amount_paise null means as much as can be used.
create function public.propose_step(
  p_conversation_id uuid, p_version integer, p_restart boolean,
  p_input_kind text, p_language text, p_input_text text,
  p_kind text, p_customer_id uuid, p_order_id uuid, p_amount_paise bigint, p_rest_as_advance boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_turn uuid;
  v_balance bigint;
  v_advance bigint;
  v_amount bigint := p_amount_paise;
  v_to_order bigint;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('payment', 'use_advance') then
    raise exception 'kind not allowed' using errcode = '22023';
  end if;

  -- Checked first, so a refusal leaves the conversation as it was.
  if not exists (select 1 from public.customers where user_id = v_user and id = p_customer_id) then
    return jsonb_build_object('result', 'not_found');
  end if;
  if p_order_id is not null then
    select balance_paise into v_balance from public.order_balances
    where user_id = v_user and customer_id = p_customer_id and order_id = p_order_id;
    if not found then return jsonb_build_object('result', 'not_found'); end if;
  end if;

  if p_kind = 'use_advance' then
    if p_order_id is null then return jsonb_build_object('result', 'not_found'); end if;
    select coalesce(sum(left_paise), 0) into v_advance from public.unused_advances
    where user_id = v_user and customer_id = p_customer_id;
    v_amount := coalesce(v_amount, least(v_advance, v_balance));
    if v_amount > least(v_advance, v_balance) or least(v_advance, v_balance) = 0 then
      return jsonb_build_object('result', 'over_available', 'availablePaise', greatest(least(v_advance, v_balance), 0));
    end if;
    v_to_order := v_amount;
  elsif p_order_id is null then
    v_to_order := 0;
  elsif v_amount > v_balance then
    if not coalesce(p_rest_as_advance, false) or v_balance < 1 then
      return jsonb_build_object('result', 'over_balance', 'balancePaise', v_balance);
    end if;
    v_to_order := v_balance;
  else
    v_to_order := v_amount;
  end if;
  if v_amount is null or v_amount < 1 then return jsonb_build_object('result', 'bad_amount'); end if;

  v_id := private.start_step(v_user, p_conversation_id, p_version, p_restart, p_language);
  if v_id is null then return jsonb_build_object('result', 'stale'); end if;
  perform private.drop_card(v_id, 'corrected');

  insert into public.turns (user_id, conversation_id, input_kind, language, input_text, status, kind, customer_id, order_id, amount_paise, order_paise)
  values (v_user, v_id, p_input_kind, p_language, p_input_text, 'pending_confirmation', p_kind, p_customer_id, p_order_id, v_amount, v_to_order)
  returning id into v_turn;
  update public.turns set replaced_by = v_turn
  where conversation_id = v_id and status = 'cancelled' and reason = 'corrected' and replaced_by is null;
  update public.conversations set
    version = version + 1, last_activity_at = now(), language = p_language,
    kind = p_kind, customer_id = p_customer_id, order_id = p_order_id, item = null,
    amount_paise = p_amount_paise, as_advance = (p_order_id is null), question = null, options = '[]'
  where id = v_id;
  insert into public.ledger_events (user_id, event, turn_id, amount_paise) values (v_user, 'proposed', v_turn, v_amount);
  return jsonb_build_object('result', 'proposed', 'card', public.turn_card(v_turn));
end;
$$;

-- Phase 2's way to propose, without a conversation. Same answers as before.
create or replace function public.propose_payment(
  p_input_kind text, p_language text, p_input_text text,
  p_customer_id uuid, p_order_id uuid, p_amount_paise bigint
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_order record;
  v_turn uuid;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;

  select c.name, c.note, b.item, b.balance_paise into v_order
  from public.order_balances b
  join public.customers c on c.user_id = b.user_id and c.id = b.customer_id
  where b.user_id = v_user and b.customer_id = p_customer_id and b.order_id = p_order_id;

  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if p_amount_paise is null or p_amount_paise < 1 then return jsonb_build_object('result', 'bad_amount'); end if;
  if p_amount_paise > v_order.balance_paise then
    return jsonb_build_object('result', 'over_balance', 'balancePaise', v_order.balance_paise);
  end if;

  insert into public.turns (user_id, input_kind, language, input_text, status, customer_id, order_id, amount_paise, order_paise)
  values (v_user, p_input_kind, p_language, p_input_text, 'pending_confirmation', p_customer_id, p_order_id, p_amount_paise, p_amount_paise)
  returning id into v_turn;
  insert into public.ledger_events (user_id, event, turn_id, amount_paise) values (v_user, 'proposed', v_turn, p_amount_paise);

  return jsonb_build_object(
    'result', 'proposed',
    'turnId', v_turn,
    'customerName', v_order.name,
    'customerNote', v_order.note,
    'item', v_order.item,
    'amountPaise', p_amount_paise,
    'balanceBeforePaise', v_order.balance_paise,
    'balanceAfterPaise', v_order.balance_paise - p_amount_paise
  );
end;
$$;

-- The only way money is ever saved or an advance is used. One transaction: all of it happens, or none.
create or replace function public.confirm_turn(p_turn_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_turn public.turns%rowtype;
  v_talk public.conversations%rowtype;
  v_balance bigint;
  v_advance bigint;
  v_left bigint;
  v_part bigint;
  v_payment uuid;
  v_source record;
  v_refusal jsonb;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;

  -- A turn never moves to another conversation, so this can be read before locking.
  select v.* into v_talk from public.conversations v
  join public.turns t on t.user_id = v.user_id and t.conversation_id = v.id
  where t.id = p_turn_id and t.user_id = v_user for update of v;
  -- A second confirmation of the same turn waits here until the first has finished.
  select * into v_turn from public.turns where id = p_turn_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if v_turn.status = 'confirmed' then
    return jsonb_build_object('result', 'already_confirmed', 'payment', public.saved_payment(p_turn_id));
  end if;
  if v_turn.status <> 'pending_confirmation' then return jsonb_build_object('result', 'not_pending'); end if;
  if v_talk.id is not null and private.is_expired(v_talk.last_activity_at) then
    perform private.close_conversation(v_talk.id, 'expired');
    return jsonb_build_object('result', 'not_pending');
  end if;

  -- Any other use of this customer's advances waits here.
  if v_turn.kind = 'use_advance' then
    perform 1 from public.payments
    where user_id = v_user and customer_id = v_turn.customer_id
    order by received_at, id for update;
  end if;
  -- Any other money for this order waits here.
  if v_turn.order_id is not null then
    perform 1 from public.orders
    where id = v_turn.order_id and customer_id = v_turn.customer_id and user_id = v_user
    for update;
    if not found then return jsonb_build_object('result', 'not_found'); end if;
  end if;

  -- Read after the locks, so this counts everything that got there first.
  if v_turn.order_id is not null then
    select balance_paise into strict v_balance from public.order_balances
    where order_id = v_turn.order_id and customer_id = v_turn.customer_id and user_id = v_user;
  end if;
  if v_turn.kind = 'use_advance' then
    select coalesce(sum(left_paise), 0) into v_advance from public.unused_advances
    where user_id = v_user and customer_id = v_turn.customer_id;
    if v_turn.amount_paise > least(v_advance, v_balance) then
      v_refusal := jsonb_build_object('result', 'over_available', 'availablePaise', least(v_advance, v_balance));
    end if;
  elsif v_turn.order_paise > v_balance then
    v_refusal := jsonb_build_object('result', 'over_balance', 'balancePaise', v_balance);
  end if;
  if v_refusal is not null then
    update public.turns set status = 'needs_clarification', reason = 'amount_too_high', updated_at = now() where id = p_turn_id;
    update public.conversations set version = version + 1, last_activity_at = now(), question = '{"ask": "change"}', options = '[]'
    where id = v_talk.id;
    return v_refusal;
  end if;

  insert into public.ledger_events (user_id, event, turn_id, amount_paise) values (v_user, 'confirmed', p_turn_id, v_turn.amount_paise);

  if v_turn.kind = 'payment' then
    insert into public.payments (user_id, customer_id, turn_id, amount_paise)
    values (v_user, v_turn.customer_id, p_turn_id, v_turn.amount_paise)
    returning id into v_payment;
    insert into public.ledger_events (user_id, event, turn_id, payment_id, amount_paise)
    values (v_user, 'payment_saved', p_turn_id, v_payment, v_turn.amount_paise);
    if v_turn.order_paise > 0 then
      insert into public.payment_allocations (user_id, customer_id, payment_id, order_id, turn_id, amount_paise)
      values (v_user, v_turn.customer_id, v_payment, v_turn.order_id, p_turn_id, v_turn.order_paise);
    end if;
    if v_turn.amount_paise > v_turn.order_paise then
      insert into public.ledger_events (user_id, event, turn_id, payment_id, amount_paise)
      values (v_user, 'advance_saved', p_turn_id, v_payment, v_turn.amount_paise - v_turn.order_paise);
    end if;
  else
    -- Oldest advance first.
    v_left := v_turn.amount_paise;
    for v_source in
      select payment_id, left_paise from public.unused_advances
      where user_id = v_user and customer_id = v_turn.customer_id
      order by received_at, payment_id
    loop
      exit when v_left = 0;
      v_part := least(v_left, v_source.left_paise);
      insert into public.payment_allocations (user_id, customer_id, payment_id, order_id, turn_id, amount_paise)
      values (v_user, v_turn.customer_id, v_source.payment_id, v_turn.order_id, p_turn_id, v_part);
      insert into public.ledger_events (user_id, event, turn_id, payment_id, amount_paise)
      values (v_user, 'advance_used', p_turn_id, v_source.payment_id, v_part);
      v_left := v_left - v_part;
    end loop;
    if v_left <> 0 then raise exception 'the advance does not add up' using errcode = '23514'; end if;
  end if;

  update public.turns set status = 'confirmed', updated_at = now() where id = p_turn_id;
  if v_talk.id is not null then perform private.close_conversation(v_talk.id, 'confirmed'); end if;
  return jsonb_build_object('result', 'confirmed', 'payment', public.saved_payment(p_turn_id));
end;
$$;

-- Correct and Cancel both kill the card for good. Correct keeps the conversation, Cancel ends it.
create function private.end_card(p_turn_id uuid, p_why text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_talk uuid;
  v_status text;
  v_amount bigint;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select v.id into v_talk from public.conversations v
  join public.turns t on t.user_id = v.user_id and t.conversation_id = v.id
  where t.id = p_turn_id and t.user_id = v_user for update of v;
  select status, amount_paise into v_status, v_amount from public.turns where id = p_turn_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if v_status = 'confirmed' then
    return jsonb_build_object('result', 'already_confirmed', 'payment', public.saved_payment(p_turn_id));
  end if;
  if v_status = 'pending_confirmation' then
    if v_talk is null then
      update public.turns set status = 'cancelled', reason = p_why, updated_at = now() where id = p_turn_id;
      insert into public.ledger_events (user_id, event, turn_id, amount_paise) values (v_user, p_why, p_turn_id, v_amount);
    elsif p_why = 'corrected' then
      perform private.drop_card(v_talk, 'corrected');
      update public.conversations set version = version + 1, last_activity_at = now(), question = '{"ask": "change"}', options = '[]'
      where id = v_talk;
    else
      perform private.close_conversation(v_talk, 'cancelled');
    end if;
  end if;
  return jsonb_build_object('result', 'cancelled');
end;
$$;

create or replace function public.cancel_turn(p_turn_id uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select private.end_card(p_turn_id, 'cancelled');
$$;
create function public.correct_turn(p_turn_id uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select private.end_card(p_turn_id, 'corrected');
$$;

-- Ends whatever is open, when she wants to start over.
create function public.cancel_conversation() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select id into v_id from public.conversations where user_id = auth.uid() and status = 'open' for update;
  if found then perform private.close_conversation(v_id, 'cancelled'); end if;
end;
$$;

create or replace function public.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_seed record;
  v_customer uuid;
  v_order uuid;
  v_turn uuid;
  v_payment uuid;
  v_item jsonb;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;

  -- Let a confirmation that is already running finish first.
  perform 1 from public.conversations where user_id = v_user order by id for update;
  perform 1 from public.turns where user_id = v_user order by id for update;
  perform 1 from public.payments where user_id = v_user order by received_at, id for update;
  perform 1 from public.orders where user_id = v_user order by id for update;
  perform set_config('sakhibiz.resetting', v_user::text, true);
  delete from public.ledger_events where user_id = v_user;
  perform set_config('sakhibiz.resetting', '', true);
  delete from public.payment_allocations where user_id = v_user;
  delete from public.payments where user_id = v_user;
  delete from public.turns where user_id = v_user;
  delete from public.conversations where user_id = v_user;
  delete from public.orders where user_id = v_user;
  delete from public.customers where user_id = v_user;

  for v_seed in
    select * from (values
      ('Lakshmi', 'Gandhi Nagar',
        array['Laxmi', 'ಲಕ್ಷ್ಮಿ', 'ಲಕ್ಷ್ಮೀ', 'लक्ष्मी', 'Gandhinagar', 'ಗಾಂಧಿನಗರ', 'ಗಾಂಧಿ ನಗರ', 'गांधीनगर', 'गांधी नगर'],
        '[{"item": "Silk blouse", "total": 120000, "paid": 0}]'::jsonb),
      ('Lakshmi', 'Jayanagar',
        array['Laxmi', 'ಲಕ್ಷ್ಮಿ', 'ಲಕ್ಷ್ಮೀ', 'लक्ष्मी', 'Jaya Nagar', 'ಜಯನಗರ', 'जयनगर'],
        '[{"item": "Churidar", "total": 150000, "paid": 50000}]'::jsonb),
      ('Meena', null, array['Mina', 'ಮೀನಾ', 'ಮೀನ', 'मीना'],
        '[{"item": "Blouse", "total": 80000, "paid": 30000}]'::jsonb),
      ('Fatima', null, array['Fathima', 'ಫಾತಿಮಾ', 'ಫಾತಿಮ', 'फ़ातिमा', 'फातिमा'],
        '[{"item": "Lehenga", "total": 450000, "paid": 0}, {"item": "Blouse", "total": 90000, "paid": 0}]'::jsonb)
    ) as s (name, note, aliases, orders)
  loop
    insert into public.customers (user_id, name, note) values (v_user, v_seed.name, v_seed.note) returning id into v_customer;
    insert into public.aliases (user_id, customer_id, alias) select v_user, v_customer, unnest(v_seed.aliases);
    for v_item in select value from jsonb_array_elements(v_seed.orders) loop
      insert into public.orders (user_id, customer_id, item, total_paise, created_at)
      values (v_user, v_customer, v_item ->> 'item', (v_item ->> 'total')::bigint, now() - interval '5 days')
      returning id into v_order;
      if (v_item ->> 'paid')::bigint > 0 then
        insert into public.turns (user_id, input_kind, language, input_text, status, customer_id, order_id, amount_paise, order_paise)
        values (v_user, 'typed', 'en', 'Demo data', 'confirmed', v_customer, v_order, (v_item ->> 'paid')::bigint, (v_item ->> 'paid')::bigint)
        returning id into v_turn;
        insert into public.payments (user_id, customer_id, turn_id, amount_paise, received_at)
        values (v_user, v_customer, v_turn, (v_item ->> 'paid')::bigint, now() - interval '3 days')
        returning id into v_payment;
        insert into public.payment_allocations (user_id, customer_id, payment_id, order_id, turn_id, created_at, amount_paise)
        values (v_user, v_customer, v_payment, v_order, v_turn, now() - interval '3 days', (v_item ->> 'paid')::bigint);
      end if;
    end loop;
  end loop;
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.turn_card(uuid), public.open_conversation(),
  public.ask_question(uuid, integer, boolean, text, text, text, text, uuid, uuid, text, bigint, boolean, jsonb, jsonb),
  public.propose_step(uuid, integer, boolean, text, text, text, text, uuid, uuid, bigint, boolean),
  public.correct_turn(uuid), public.cancel_conversation()
from public, anon, authenticated;
grant execute on function
  public.turn_card(uuid), public.open_conversation(),
  public.ask_question(uuid, integer, boolean, text, text, text, text, uuid, uuid, text, bigint, boolean, jsonb, jsonb),
  public.propose_step(uuid, integer, boolean, text, text, text, text, uuid, uuid, bigint, boolean),
  public.correct_turn(uuid), public.cancel_conversation()
to authenticated;

commit;
