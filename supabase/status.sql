-- Shows the state of a SakhiBiz database. It only reads, so run it before AND after a migration and compare.
-- It works on every version of the database, also when newer tables do not exist yet.
with
tables (n, name) as (values (1, 'customers'), (2, 'aliases'), (3, 'orders'), (4, 'turns'), (5, 'payments'), (6, 'payment_allocations'), (7, 'ledger_events'), (8, 'conversations'),
  (9, 'order_balances'), (10, 'unused_advances'), (11, 'batches'), (12, 'cash_entries'), (13, 'refunds'), (14, 'refund_parts'), (15, 'receipts'), (16, 'evidence_records'), (17, 'profiles'),
  (18, 'catalogue_items'), (19, 'catalogue_prices'), (20, 'statement_imports'), (21, 'statement_rows'), (22, 'reconciliations'), (23, 'shares'), (24, 'reviews'), (25, 'passports'), (26, 'audit_events')),
counts as (
  select n, name, case when to_regclass('public.' || name) is null then 'not there yet'
    else (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.' || quote_ident(name), false, true, '')))[1]::text end as value
  from tables
),
sums (n, name, value) as (values
  (30, 'money received, in paise', (xpath('/row/c/text()', query_to_xml('select coalesce(sum(amount_paise), 0) as c from public.payments', false, true, '')))[1]::text),
  (31, 'order totals, in paise', (xpath('/row/c/text()', query_to_xml('select coalesce(sum(total_paise), 0) as c from public.orders', false, true, '')))[1]::text),
  (32, 'still owed, in paise', (xpath('/row/c/text()', query_to_xml('select coalesce(sum(balance_paise), 0) as c from public.order_balances', false, true, '')))[1]::text),
  (33, 'payments without their own turn', (xpath('/row/c/text()', query_to_xml('select count(*) - count(distinct turn_id) as c from public.payments', false, true, '')))[1]::text)
),
steps (n, name, value) as (values
  (40, 'file 1, payment_journey', to_regclass('public.payments') is not null),
  (41, 'file 2, conversations_and_advances', to_regclass('public.conversations') is not null),
  (42, 'file 3, demo_reset_guard', to_regclass('private.demo_users') is not null),
  (43, 'file 4, reversals', to_regprocedure('public.reverse_turn(uuid, text, bigint, bigint)') is not null),
  (44, 'file 5, business_book', to_regclass('public.batches') is not null and to_regprocedure('public.confirm_batch(uuid, integer, uuid[])') is not null),
  (45, 'file 6, catalogue_statements_reviews', to_regclass('public.statement_rows') is not null and to_regprocedure('public.passport_check(uuid)') is not null),
  (46, 'onboarding_completed (20270101150000)', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'onboarding_completed_at')),
  (47, 'business_details (20270102090000)', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'business_place'))
)
select n, name as what, value from counts
union all select n, name, value from sums
union all select n, name, case when value then 'applied' else 'NOT applied' end from steps
order by n;
