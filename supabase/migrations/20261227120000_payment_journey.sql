-- SakhiBiz phase 2: one payment journey.
-- Money is always whole paise. All writes go through the functions below.
begin;

-- ---------------------------------------------------------------- tables

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  -- Tells two people with the same name apart, such as an area.
  note text check (length(note) <= 80),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.aliases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  customer_id uuid not null,
  alias text not null check (length(btrim(alias)) between 1 and 80),
  unique (user_id, customer_id, alias),
  foreign key (user_id, customer_id) references public.customers (user_id, id) on delete cascade
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  customer_id uuid not null,
  item text not null check (length(btrim(item)) between 1 and 80),
  total_paise bigint not null check (total_paise between 1 and 1000000000),
  created_at timestamptz not null default now(),
  unique (user_id, customer_id, id),
  foreign key (user_id, customer_id) references public.customers (user_id, id)
);

create table public.turns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  input_kind text not null check (input_kind in ('voice', 'typed')),
  language text not null check (language in ('kn', 'hi', 'en')),
  input_text text not null check (length(input_text) <= 1000),
  status text not null check (status in ('needs_clarification', 'pending_confirmation', 'confirmed', 'cancelled', 'failed')),
  reason text check (length(reason) <= 60),
  -- The proposal. Confirming reads these, never anything sent by the browser.
  customer_id uuid,
  order_id uuid,
  amount_paise bigint check (amount_paise between 1 and 1000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, customer_id, id),
  foreign key (user_id, customer_id, order_id) references public.orders (user_id, customer_id, id),
  check (
    status not in ('pending_confirmation', 'confirmed')
    or (customer_id is not null and order_id is not null and amount_paise is not null)
  )
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  customer_id uuid not null,
  -- One turn can create one payment, whatever else goes wrong.
  turn_id uuid not null unique,
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  received_at timestamptz not null default now(),
  voided_at timestamptz,
  unique (user_id, customer_id, id),
  foreign key (user_id, customer_id, turn_id) references public.turns (user_id, customer_id, id)
);

-- The two foreign keys share user_id and customer_id, so money can never reach
-- another user's order, or another customer's.
create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  customer_id uuid not null,
  payment_id uuid not null,
  order_id uuid not null,
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  unique (payment_id, order_id),
  foreign key (user_id, customer_id, payment_id) references public.payments (user_id, customer_id, id),
  foreign key (user_id, customer_id, order_id) references public.orders (user_id, customer_id, id)
);

create index on public.payment_allocations (user_id, customer_id, order_id);
create index on public.payments (user_id, received_at);
create index on public.turns (user_id, customer_id, order_id);

-- Balance = order total minus allocations of payments that were not voided.
create view public.order_balances with (security_invoker = true) as
select
  o.user_id,
  o.customer_id,
  o.id as order_id,
  o.item,
  o.total_paise,
  o.created_at,
  (o.total_paise - coalesce(sum(a.amount_paise) filter (where p.voided_at is null and p.id is not null), 0))::bigint as balance_paise
from public.orders o
left join public.payment_allocations a on a.user_id = o.user_id and a.order_id = o.id
left join public.payments p on p.id = a.payment_id
group by o.id;

-- ------------------------------------------------- row level security

alter table public.customers enable row level security;
alter table public.aliases enable row level security;
alter table public.orders enable row level security;
alter table public.turns enable row level security;
alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;

create policy "read own" on public.customers for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own" on public.aliases for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own" on public.orders for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own" on public.turns for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own" on public.payments for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own" on public.payment_allocations for select to authenticated using ((select auth.uid()) = user_id);

-- Signed-in users can read their own rows. Nobody can write to a table directly.
revoke all on public.customers, public.aliases, public.orders, public.turns, public.payments,
  public.payment_allocations, public.order_balances from public, anon, authenticated;
grant select on public.customers, public.aliases, public.orders, public.turns, public.payments,
  public.payment_allocations, public.order_balances to authenticated;

-- ---------------------------------------------------------------- reads

-- Her customers, the names they go by, and their unpaid orders.
create function public.payment_book() returns jsonb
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
    )
  ) order by c.name, c.note), '[]')
  from public.customers c
  where c.user_id = (select auth.uid());
$$;

-- Who owes what, and money received since midnight in India.
create function public.today_summary() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with owed as (
    select c.name, c.note, b.order_id, b.item, b.total_paise, b.balance_paise, b.created_at
    from public.order_balances b
    join public.customers c on c.user_id = b.user_id and c.id = b.customer_id
    where b.user_id = (select auth.uid()) and b.balance_paise > 0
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
    )
  );
$$;

-- --------------------------------------------------------------- writes

-- Stores a turn that proposes nothing.
create function public.record_turn(p_input_kind text, p_language text, p_input_text text, p_status text, p_reason text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('needs_clarification', 'failed') then
    raise exception 'status not allowed here' using errcode = '22023';
  end if;
  insert into public.turns (user_id, input_kind, language, input_text, status, reason)
  values (v_user, p_input_kind, p_language, p_input_text, p_status, p_reason)
  returning id into v_id;
  return v_id;
end;
$$;

-- Stores a proposal, after checking it against her own records. Saves no money.
create function public.propose_payment(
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

  insert into public.turns (user_id, input_kind, language, input_text, status, customer_id, order_id, amount_paise)
  values (v_user, p_input_kind, p_language, p_input_text, 'pending_confirmation', p_customer_id, p_order_id, p_amount_paise)
  returning id into v_turn;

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

-- What was saved for a confirmed turn, with the balance as it is now.
create function public.saved_payment(p_turn_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'paymentId', p.id, 'customerName', c.name, 'customerNote', c.note, 'item', b.item,
    'amountPaise', p.amount_paise, 'balancePaise', b.balance_paise
  )
  from public.payments p
  join public.turns t on t.user_id = p.user_id and t.id = p.turn_id
  join public.customers c on c.user_id = p.user_id and c.id = p.customer_id
  join public.order_balances b on b.user_id = p.user_id and b.order_id = t.order_id
  where p.turn_id = p_turn_id and p.user_id = (select auth.uid());
$$;

-- The only way a payment is ever saved. One transaction: all of it happens, or none.
create function public.confirm_turn(p_turn_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_turn public.turns%rowtype;
  v_balance bigint;
  v_payment uuid;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;

  -- A second confirmation of the same turn waits here until the first has finished.
  select * into v_turn from public.turns where id = p_turn_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if v_turn.status = 'confirmed' then
    return jsonb_build_object('result', 'already_confirmed', 'payment', public.saved_payment(p_turn_id));
  end if;
  if v_turn.status <> 'pending_confirmation' then return jsonb_build_object('result', 'not_pending'); end if;

  -- Any other payment for this order waits here.
  perform 1 from public.orders
  where id = v_turn.order_id and customer_id = v_turn.customer_id and user_id = v_user
  for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;

  -- Read after the lock, so this counts every payment that got there first.
  select balance_paise into strict v_balance from public.order_balances
  where order_id = v_turn.order_id and customer_id = v_turn.customer_id and user_id = v_user;

  if v_turn.amount_paise > v_balance then
    update public.turns set status = 'needs_clarification', reason = 'amount_too_high', updated_at = now() where id = p_turn_id;
    return jsonb_build_object('result', 'over_balance', 'balancePaise', v_balance);
  end if;

  insert into public.payments (user_id, customer_id, turn_id, amount_paise)
  values (v_user, v_turn.customer_id, p_turn_id, v_turn.amount_paise)
  returning id into v_payment;

  insert into public.payment_allocations (user_id, customer_id, payment_id, order_id, amount_paise)
  values (v_user, v_turn.customer_id, v_payment, v_turn.order_id, v_turn.amount_paise);

  update public.turns set status = 'confirmed', updated_at = now() where id = p_turn_id;

  return jsonb_build_object('result', 'confirmed', 'payment', public.saved_payment(p_turn_id));
end;
$$;

-- Used by both Cancel and Correct. A cancelled proposal can never be confirmed.
create function public.cancel_turn(p_turn_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_status text;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select status into v_status from public.turns where id = p_turn_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  if v_status = 'confirmed' then
    return jsonb_build_object('result', 'already_confirmed', 'payment', public.saved_payment(p_turn_id));
  end if;
  if v_status = 'pending_confirmation' then
    update public.turns set status = 'cancelled', updated_at = now() where id = p_turn_id;
  end if;
  return jsonb_build_object('result', 'cancelled');
end;
$$;

-- Deletes everything the signed-in user has and puts the invented data back.
create function public.reset_demo() returns void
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
  perform 1 from public.turns where user_id = v_user order by id for update;
  perform 1 from public.orders where user_id = v_user order by id for update;
  delete from public.payment_allocations where user_id = v_user;
  delete from public.payments where user_id = v_user;
  delete from public.turns where user_id = v_user;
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
        insert into public.turns (user_id, input_kind, language, input_text, status, customer_id, order_id, amount_paise)
        values (v_user, 'typed', 'en', 'Demo data', 'confirmed', v_customer, v_order, (v_item ->> 'paid')::bigint)
        returning id into v_turn;
        insert into public.payments (user_id, customer_id, turn_id, amount_paise, received_at)
        values (v_user, v_customer, v_turn, (v_item ->> 'paid')::bigint, now() - interval '3 days')
        returning id into v_payment;
        insert into public.payment_allocations (user_id, customer_id, payment_id, order_id, amount_paise)
        values (v_user, v_customer, v_payment, v_order, (v_item ->> 'paid')::bigint);
      end if;
    end loop;
  end loop;
end;
$$;

revoke execute on function
  public.payment_book(), public.today_summary(), public.saved_payment(uuid),
  public.record_turn(text, text, text, text, text),
  public.propose_payment(text, text, text, uuid, uuid, bigint),
  public.confirm_turn(uuid), public.cancel_turn(uuid), public.reset_demo()
from public, anon, authenticated;
grant execute on function
  public.payment_book(), public.today_summary(), public.saved_payment(uuid),
  public.record_turn(text, text, text, text, text),
  public.propose_payment(text, text, text, uuid, uuid, bigint),
  public.confirm_turn(uuid), public.cancel_turn(uuid), public.reset_demo()
to authenticated;

commit;
