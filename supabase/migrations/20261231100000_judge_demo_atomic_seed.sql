-- SakhiBiz Judge Demo: atomic reset-and-seed RPC.
-- Strictly restricted to users explicitly listed in private.demo_users.
-- Runs the reset and all seed operations inside a single PostgreSQL transaction so
-- a failure at any step rolls back cleanly with zero partial state ever exposed.
-- Does NOT modify existing tables, RLS policies, or real entrepreneur accounts.
begin;

create or replace function public.reset_and_seed_demo(p_today date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
  v_cat_blouse uuid;
  v_cat_fall uuid;
  v_cat_zip uuid;
  v_batch jsonb;
  v_confirm jsonb;
  v_items jsonb;
  v_item_ids uuid[] := array[
    '11111111-1111-4111-8111-000000000001'::uuid,
    '11111111-1111-4111-8111-000000000002'::uuid,
    '11111111-1111-4111-8111-000000000003'::uuid,
    '11111111-1111-4111-8111-000000000004'::uuid,
    '11111111-1111-4111-8111-000000000005'::uuid,
    '11111111-1111-4111-8111-000000000006'::uuid,
    '11111111-1111-4111-8111-000000000007'::uuid,
    '11111111-1111-4111-8111-000000000008'::uuid,
    '11111111-1111-4111-8111-000000000009'::uuid,
    '11111111-1111-4111-8111-000000000010'::uuid,
    '11111111-1111-4111-8111-000000000011'::uuid
  ];
  v_lakshmi_pay_turn uuid;
  v_materials_turn uuid;
  v_import jsonb;
  v_doc jsonb;
  v_decision jsonb;
  v_row_id uuid;
  v_file_hash text := encode(sha256(convert_to('SYNTHETIC-judge-demo-upi.csv:' || v_today::text, 'UTF8')), 'hex');
  v_receipt_png text := 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (select 1 from private.demo_users where user_id = v_user) then
    raise exception 'not a demo user' using errcode = '42501';
  end if;

  -- 1. Clean reset inside the SAME transaction (rolled back automatically on any later error).
  perform private.reset_demo_data();

  -- 2. Business profile, explicitly marked practice = true.
  perform public.save_business(jsonb_build_object(
    'ownerName', 'Asha Devi (Demo)',
    'businessName', 'Asha Tailoring House (SakhiBiz Judge Demo)',
    'language', 'en',
    'businessType', 'tailoring',
    'homeBased', true,
    'entryPreference', 'voice',
    'practice', true
  ));

  -- 3. Catalogue items (4 deterministic services/products).
  v_cat_blouse := (public.save_catalogue_item(null, jsonb_build_object(
    'name', 'Blouse stitching', 'otherNames', 'blouse, choli', 'kind', 'service', 'unit', 'piece',
    'category', 'Tailoring', 'active', true, 'pricePaise', 45000, 'from', (v_today - 60)::text
  )) ->> 'id')::uuid;

  v_cat_fall := (public.save_catalogue_item(null, jsonb_build_object(
    'name', 'Saree fall & pico', 'otherNames', 'fall, pico', 'kind', 'service', 'unit', 'piece',
    'category', 'Tailoring', 'active', true, 'pricePaise', 15000, 'from', (v_today - 60)::text
  )) ->> 'id')::uuid;

  perform public.save_catalogue_item(null, jsonb_build_object(
    'name', 'Kurta set', 'otherNames', 'kurta, salwar', 'kind', 'product', 'unit', 'piece',
    'category', 'Tailoring', 'active', true, 'pricePaise', 95000, 'from', (v_today - 60)::text
  ));

  v_cat_zip := (public.save_catalogue_item(null, jsonb_build_object(
    'name', 'Zip repair', 'otherNames', 'zipper, chain', 'kind', 'service', 'unit', 'piece',
    'category', 'Repairs', 'active', true, 'pricePaise', 9000, 'from', (v_today - 60)::text
  )) ->> 'id')::uuid;

  -- 4. Coherent synthetic orders, payments, advance & expenses through existing validated RPCs.
  v_items := jsonb_build_array(
    -- Paid order: Lakshmi (2x ₹450 = ₹900, paid in full by UPI)
    jsonb_build_object(
      'id', v_item_ids[1], 'said', '[DEMO] Lakshmi ordered 2 blouse stitching for 900', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', null,
      'event', jsonb_build_object('type', 'order', 'name', 'Lakshmi', 'latin', null, 'item', 'Blouse stitching', 'amountPaise', 90000, 'isAdvance', false, 'on', (v_today - 12)::text, 'dueOn', null, 'category', null, 'method', null, 'purpose', 'business', 'quantityMilli', 2000),
      'post', jsonb_build_object('kind', 'order', 'on', (v_today - 12)::text, 'amountPaise', 90000, 'item', 'Blouse stitching', 'customerId', null, 'newCustomer', 'Lakshmi', 'newKey', 'lakshmi', 'aliases', jsonb_build_array('Lakshmi akka'), 'remember', 'Near temple (demo)', 'orderId', null, 'forItem', null, 'restAsAdvance', false, 'dueOn', null, 'method', null, 'category', null, 'catalogueItemId', v_cat_blouse, 'quantityMilli', 2000)
    ),
    jsonb_build_object(
      'id', v_item_ids[2], 'said', '[DEMO] Lakshmi paid 900 by UPI for blouse stitching', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', v_item_ids[1],
      'event', jsonb_build_object('type', 'payment', 'name', 'Lakshmi', 'latin', null, 'item', 'Blouse stitching', 'amountPaise', 90000, 'isAdvance', false, 'on', (v_today - 12)::text, 'dueOn', null, 'category', null, 'method', 'upi', 'purpose', 'business', 'quantityMilli', null),
      'post', jsonb_build_object('kind', 'payment', 'on', (v_today - 12)::text, 'amountPaise', 90000, 'item', 'Blouse stitching', 'customerId', null, 'newCustomer', 'Lakshmi', 'newKey', 'lakshmi', 'aliases', '[]'::jsonb, 'remember', null, 'orderId', null, 'forItem', v_item_ids[1], 'restAsAdvance', false, 'dueOn', null, 'method', 'upi', 'category', null, 'catalogueItemId', null, 'quantityMilli', null)
    ),
    -- Partially paid & overdue order: Meena (₹800 total, ₹300 paid, ₹500 owed)
    jsonb_build_object(
      'id', v_item_ids[3], 'said', '[DEMO] Meena ordered blouse stitching for 800', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', null,
      'event', jsonb_build_object('type', 'order', 'name', 'Meena', 'latin', null, 'item', 'Blouse stitching', 'amountPaise', 80000, 'isAdvance', false, 'on', (v_today - 8)::text, 'dueOn', (v_today - 1)::text, 'category', null, 'method', null, 'purpose', 'business', 'quantityMilli', 1000),
      'post', jsonb_build_object('kind', 'order', 'on', (v_today - 8)::text, 'amountPaise', 80000, 'item', 'Blouse stitching', 'customerId', null, 'newCustomer', 'Meena', 'newKey', 'meena', 'aliases', jsonb_build_array('Meena di'), 'remember', 'Tailoring regular (demo)', 'orderId', null, 'forItem', null, 'restAsAdvance', false, 'dueOn', (v_today - 1)::text, 'method', null, 'category', null, 'catalogueItemId', v_cat_blouse, 'quantityMilli', 1000)
    ),
    jsonb_build_object(
      'id', v_item_ids[4], 'said', '[DEMO] Meena paid 300 by UPI for blouse stitching', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', v_item_ids[3],
      'event', jsonb_build_object('type', 'payment', 'name', 'Meena', 'latin', null, 'item', 'Blouse stitching', 'amountPaise', 30000, 'isAdvance', false, 'on', (v_today - 8)::text, 'dueOn', null, 'category', null, 'method', 'upi', 'purpose', 'business', 'quantityMilli', null),
      'post', jsonb_build_object('kind', 'payment', 'on', (v_today - 8)::text, 'amountPaise', 30000, 'item', 'Blouse stitching', 'customerId', null, 'newCustomer', 'Meena', 'newKey', 'meena', 'aliases', '[]'::jsonb, 'remember', null, 'orderId', null, 'forItem', v_item_ids[3], 'restAsAdvance', false, 'dueOn', null, 'method', 'upi', 'category', null, 'catalogueItemId', null, 'quantityMilli', null)
    ),
    -- Unpaid & due-soon order: Fatima (₹500)
    jsonb_build_object(
      'id', v_item_ids[5], 'said', '[DEMO] Fatima ordered saree fall & pico for 500', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', null,
      'event', jsonb_build_object('type', 'order', 'name', 'Fatima', 'latin', null, 'item', 'Saree fall & pico', 'amountPaise', 50000, 'isAdvance', false, 'on', (v_today - 5)::text, 'dueOn', (v_today + 3)::text, 'category', null, 'method', null, 'purpose', 'business', 'quantityMilli', 1000),
      'post', jsonb_build_object('kind', 'order', 'on', (v_today - 5)::text, 'amountPaise', 50000, 'item', 'Saree fall & pico', 'customerId', null, 'newCustomer', 'Fatima', 'newKey', 'fatima', 'aliases', jsonb_build_array('Fatima bi'), 'remember', 'Market road (demo)', 'orderId', null, 'forItem', null, 'restAsAdvance', false, 'dueOn', (v_today + 3)::text, 'method', null, 'category', null, 'catalogueItemId', v_cat_fall, 'quantityMilli', 1000)
    ),
    -- Paid order: Anita (₹90 cash)
    jsonb_build_object(
      'id', v_item_ids[6], 'said', '[DEMO] Anita ordered zip repair for 90', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', null,
      'event', jsonb_build_object('type', 'order', 'name', 'Anita', 'latin', null, 'item', 'Zip repair', 'amountPaise', 9000, 'isAdvance', false, 'on', (v_today - 1)::text, 'dueOn', null, 'category', null, 'method', null, 'purpose', 'business', 'quantityMilli', 1000),
      'post', jsonb_build_object('kind', 'order', 'on', (v_today - 1)::text, 'amountPaise', 9000, 'item', 'Zip repair', 'customerId', null, 'newCustomer', 'Anita', 'newKey', 'anita', 'aliases', '[]'::jsonb, 'remember', 'School lane (demo)', 'orderId', null, 'forItem', null, 'restAsAdvance', false, 'dueOn', null, 'method', null, 'category', null, 'catalogueItemId', v_cat_zip, 'quantityMilli', 1000)
    ),
    jsonb_build_object(
      'id', v_item_ids[7], 'said', '[DEMO] Anita paid 90 cash for zip repair', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', v_item_ids[6],
      'event', jsonb_build_object('type', 'payment', 'name', 'Anita', 'latin', null, 'item', 'Zip repair', 'amountPaise', 9000, 'isAdvance', false, 'on', (v_today - 1)::text, 'dueOn', null, 'category', null, 'method', 'cash', 'purpose', 'business', 'quantityMilli', null),
      'post', jsonb_build_object('kind', 'payment', 'on', (v_today - 1)::text, 'amountPaise', 9000, 'item', 'Zip repair', 'customerId', null, 'newCustomer', 'Anita', 'newKey', 'anita', 'aliases', '[]'::jsonb, 'remember', null, 'orderId', null, 'forItem', v_item_ids[6], 'restAsAdvance', false, 'dueOn', null, 'method', 'cash', 'category', null, 'catalogueItemId', null, 'quantityMilli', null)
    ),
    -- Advance without order: Sujata (₹1,000 UPI)
    jsonb_build_object(
      'id', v_item_ids[8], 'said', '[DEMO] Sujata gave 1000 advance by UPI', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', null,
      'event', jsonb_build_object('type', 'payment', 'name', 'Sujata', 'latin', null, 'item', null, 'amountPaise', 100000, 'isAdvance', true, 'on', (v_today - 3)::text, 'dueOn', null, 'category', null, 'method', 'upi', 'purpose', 'business', 'quantityMilli', null),
      'post', jsonb_build_object('kind', 'payment', 'on', (v_today - 3)::text, 'amountPaise', 100000, 'item', null, 'customerId', null, 'newCustomer', 'Sujata', 'newKey', 'sujata', 'aliases', '[]'::jsonb, 'remember', 'Demo advance customer', 'orderId', null, 'forItem', null, 'restAsAdvance', false, 'dueOn', null, 'method', 'upi', 'category', null, 'catalogueItemId', null, 'quantityMilli', null)
    ),
    -- Business expenses: ₹850 + ₹120 + ₹430 = ₹1,400
    jsonb_build_object(
      'id', v_item_ids[9], 'said', '[DEMO] Spent 850 on lining cloth at Priya Textiles by UPI', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', null,
      'event', jsonb_build_object('type', 'expense', 'name', null, 'latin', null, 'item', 'PRIYA TEXTILES lining cloth', 'amountPaise', 85000, 'isAdvance', false, 'on', (v_today - 6)::text, 'dueOn', null, 'category', 'materials', 'method', 'upi', 'purpose', 'business', 'quantityMilli', null),
      'post', jsonb_build_object('kind', 'expense', 'on', (v_today - 6)::text, 'amountPaise', 85000, 'item', 'PRIYA TEXTILES lining cloth', 'customerId', null, 'newCustomer', null, 'newKey', null, 'aliases', '[]'::jsonb, 'remember', null, 'orderId', null, 'forItem', null, 'restAsAdvance', false, 'dueOn', null, 'method', 'upi', 'category', 'materials', 'catalogueItemId', null, 'quantityMilli', null)
    ),
    jsonb_build_object(
      'id', v_item_ids[10], 'said', '[DEMO] Spent 120 on auto to market in cash', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', null,
      'event', jsonb_build_object('type', 'expense', 'name', null, 'latin', null, 'item', 'Auto to market', 'amountPaise', 12000, 'isAdvance', false, 'on', (v_today - 2)::text, 'dueOn', null, 'category', 'transport', 'method', 'cash', 'purpose', 'business', 'quantityMilli', null),
      'post', jsonb_build_object('kind', 'expense', 'on', (v_today - 2)::text, 'amountPaise', 12000, 'item', 'Auto to market', 'customerId', null, 'newCustomer', null, 'newKey', null, 'aliases', '[]'::jsonb, 'remember', null, 'orderId', null, 'forItem', null, 'restAsAdvance', false, 'dueOn', null, 'method', 'cash', 'category', 'transport', 'catalogueItemId', null, 'quantityMilli', null)
    ),
    jsonb_build_object(
      'id', v_item_ids[11], 'said', '[DEMO] Spent 430 on shop electricity by UPI', 'inputKind', 'typed', 'picks', '{}'::jsonb, 'forItem', null,
      'event', jsonb_build_object('type', 'expense', 'name', null, 'latin', null, 'item', 'Shop electricity', 'amountPaise', 43000, 'isAdvance', false, 'on', (v_today - 2)::text, 'dueOn', null, 'category', 'rent', 'method', 'upi', 'purpose', 'business', 'quantityMilli', null),
      'post', jsonb_build_object('kind', 'expense', 'on', (v_today - 2)::text, 'amountPaise', 43000, 'item', 'Shop electricity', 'customerId', null, 'newCustomer', null, 'newKey', null, 'aliases', '[]'::jsonb, 'remember', null, 'orderId', null, 'forItem', null, 'restAsAdvance', false, 'dueOn', null, 'method', 'upi', 'category', 'rent', 'catalogueItemId', null, 'quantityMilli', null)
    )
  );

  v_batch := public.save_batch(null, null, 'en', v_items);
  if (v_batch ->> 'result') is distinct from 'saved' then
    raise exception 'demo_seed_batch_save_failed';
  end if;

  v_confirm := public.confirm_batch((v_batch ->> 'id')::uuid, (v_batch ->> 'version')::integer, v_item_ids);
  if (v_confirm ->> 'result') is distinct from 'saved' then
    raise exception 'demo_seed_batch_confirm_failed:%', coalesce(v_confirm ->> 'result', 'null');
  end if;

  select (entry ->> 'turnId')::uuid into v_lakshmi_pay_turn
  from jsonb_array_elements(v_confirm -> 'entries') entry
  where (entry ->> 'itemId')::uuid = v_item_ids[2];

  select (entry ->> 'turnId')::uuid into v_materials_turn
  from jsonb_array_elements(v_confirm -> 'entries') entry
  where (entry ->> 'itemId')::uuid = v_item_ids[9];

  -- 5. Attach synthetic demo PNG receipt to Priya Textiles ₹850 expense (document_supported).
  if v_materials_turn is null then
    raise exception 'demo_seed_document_target_missing';
  end if;
  v_doc := public.add_document(v_materials_turn, 'image/png', v_receipt_png);
  if (v_doc ->> 'result') is distinct from 'added' then
    raise exception 'demo_seed_document_failed:%', coalesce(v_doc ->> 'result', 'null');
  end if;

  -- 6. Import synthetic UPI statement (reconciled, unknown ₹2,000, personal, open expense, open hint).
  v_import := public.import_statement(
    jsonb_build_object(
      'source', 'upi', 'name', 'SYNTHETIC-judge-demo-upi.csv', 'hash', v_file_hash,
      'mapping', jsonb_build_object('date', 0, 'reference', 1, 'counterparty', 2, 'type', 3, 'amount', 4, 'description', 5)
    ),
    jsonb_build_array(
      jsonb_build_object('line', 2, 'on', (v_today - 12)::text, 'direction', 'in', 'amountPaise', 90000, 'reference', 'DEMO00000101', 'counterparty', 'LAKSHMI', 'description', 'SYNTHETIC DEMO UPI blouse stitching', 'fingerprint', md5('upi|' || (v_today - 12)::text || '|in|90000|DEMO00000101')),
      jsonb_build_object('line', 3, 'on', (v_today - 6)::text, 'direction', 'out', 'amountPaise', 85000, 'reference', 'DEMO00000102', 'counterparty', 'PRIYA TEXTILES', 'description', 'SYNTHETIC DEMO UPI lining cloth', 'fingerprint', md5('upi|' || (v_today - 6)::text || '|out|85000|DEMO00000102')),
      jsonb_build_object('line', 4, 'on', (v_today - 5)::text, 'direction', 'in', 'amountPaise', 200000, 'reference', 'DEMO00000103', 'counterparty', null, 'description', 'SYNTHETIC DEMO UPI incoming payment - unknown sender', 'fingerprint', md5('upi|' || (v_today - 5)::text || '|in|200000|DEMO00000103')),
      jsonb_build_object('line', 5, 'on', (v_today - 4)::text, 'direction', 'out', 'amountPaise', 100000, 'reference', 'DEMO00000104', 'counterparty', 'ANU SISTER', 'description', 'SYNTHETIC DEMO family transfer', 'fingerprint', md5('upi|' || (v_today - 4)::text || '|out|100000|DEMO00000104')),
      jsonb_build_object('line', 6, 'on', (v_today - 3)::text, 'direction', 'out', 'amountPaise', 64000, 'reference', 'DEMO00000105', 'counterparty', 'RAVI KIRANA STORE', 'description', 'SYNTHETIC DEMO groceries or shop supplies', 'fingerprint', md5('upi|' || (v_today - 3)::text || '|out|64000|DEMO00000105')),
      jsonb_build_object('line', 7, 'on', (v_today - 1)::text, 'direction', 'in', 'amountPaise', 9000, 'reference', 'DEMO00000106', 'counterparty', 'SHAKER', 'description', 'SYNTHETIC DEMO UPI payment', 'fingerprint', md5('upi|' || (v_today - 1)::text || '|in|9000|DEMO00000106'))
    ),
    '[]'::jsonb,
    true
  );
  if (v_import ->> 'result') is distinct from 'imported' then
    raise exception 'demo_seed_statement_failed';
  end if;

  -- 7. Link matched rows & classify unknown/personal rows.
  select id into v_row_id from public.statement_rows where user_id = v_user and reference = 'DEMO00000101';
  if v_row_id is null or v_lakshmi_pay_turn is null then
    raise exception 'demo_seed_decision_target_missing:DEMO00000101';
  end if;
  v_decision := public.decide_row(v_row_id, jsonb_build_object('do', 'link', 'turnId', v_lakshmi_pay_turn));
  if (v_decision ->> 'result') is distinct from 'done' then
    raise exception 'demo_seed_decision_failed:DEMO00000101:%', coalesce(v_decision ->> 'result', 'null');
  end if;

  select id into v_row_id from public.statement_rows where user_id = v_user and reference = 'DEMO00000102';
  if v_row_id is null or v_materials_turn is null then
    raise exception 'demo_seed_decision_target_missing:DEMO00000102';
  end if;
  v_decision := public.decide_row(v_row_id, jsonb_build_object('do', 'link', 'turnId', v_materials_turn));
  if (v_decision ->> 'result') is distinct from 'done' then
    raise exception 'demo_seed_decision_failed:DEMO00000102:%', coalesce(v_decision ->> 'result', 'null');
  end if;

  select id into v_row_id from public.statement_rows where user_id = v_user and reference = 'DEMO00000103';
  if v_row_id is null then
    raise exception 'demo_seed_decision_target_missing:DEMO00000103';
  end if;
  v_decision := public.decide_row(v_row_id, jsonb_build_object('do', 'set', 'state', 'unknown'));
  if (v_decision ->> 'result') is distinct from 'done' then
    raise exception 'demo_seed_decision_failed:DEMO00000103:%', coalesce(v_decision ->> 'result', 'null');
  end if;

  select id into v_row_id from public.statement_rows where user_id = v_user and reference = 'DEMO00000104';
  if v_row_id is null then
    raise exception 'demo_seed_decision_target_missing:DEMO00000104';
  end if;
  v_decision := public.decide_row(v_row_id, jsonb_build_object('do', 'set', 'state', 'personal'));
  if (v_decision ->> 'result') is distinct from 'done' then
    raise exception 'demo_seed_decision_failed:DEMO00000104:%', coalesce(v_decision ->> 'result', 'null');
  end if;

  return jsonb_build_object('ok', true, 'seeded', 11, 'statementRows', 6);
end;
$$;

revoke execute on function public.reset_and_seed_demo(date) from public, anon, authenticated;
grant execute on function public.reset_and_seed_demo(date) to authenticated;

commit;
