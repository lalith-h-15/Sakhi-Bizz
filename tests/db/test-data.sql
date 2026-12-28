-- Invented customers, orders and payments for the automated tests. It is never part of a migration,
-- so it cannot exist in a real project.
create function public.seed_test_data() returns void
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

  perform private.reset_demo_data();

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
        insert into public.turns (user_id, input_kind, language, input_text, status, customer_id, order_id, amount_paise, order_paise, happened_on)
        values (v_user, 'typed', 'en', 'Demo data', 'confirmed', v_customer, v_order, (v_item ->> 'paid')::bigint, (v_item ->> 'paid')::bigint, (now() at time zone 'Asia/Kolkata')::date - 3)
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
revoke execute on function public.seed_test_data() from public, anon;
grant execute on function public.seed_test_data() to authenticated;
