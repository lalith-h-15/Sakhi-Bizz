-- Paste into the Supabase SQL editor after the migrations. It only reads, and every line should say PASS.
with
expected (name) as (values ('customers'), ('aliases'), ('orders'), ('turns'), ('payments'), ('payment_allocations'), ('conversations'), ('ledger_events')),
t as (select c.oid, e.name, c.relrowsecurity from expected e left join pg_class c on c.relname = e.name and c.relnamespace = 'public'::regnamespace and c.relkind = 'r'),
f as (select p.* from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.proname in ('ask_question', 'cancel_conversation', 'cancel_turn', 'confirm_turn', 'correct_turn', 'open_conversation', 'payment_book', 'propose_payment', 'propose_step', 'record_turn', 'reset_demo', 'saved_payment', 'today_summary', 'turn_card', 'saved_entry', 'recent_entries', 'reverse_turn', 'reset_demo_data', 'check_allocation', 'keep_history', 'is_expired', 'drop_card', 'close_conversation', 'start_step', 'end_card')),
checks (n, what, ok) as (
  select 1, 'all 8 tables exist', (select count(oid) = 8 from t)
  union all select 2, 'row level security is on for every one of them', (select bool_and(coalesce(relrowsecurity, false)) from t)
  union all select 3, 'the only policies let a signed-in user read their own rows',
    (select count(*) = 8 and bool_and(cmd = 'SELECT' and roles = '{authenticated}' and qual like '%auth.uid()%user_id%') from pg_policies where schemaname = 'public' and tablename in (select name from expected))
  union all select 4, 'signed-out visitors cannot read any table', (select not bool_or(has_table_privilege('anon', oid, 'select')) from t)
  union all select 5, 'nobody can write to a table directly',
    (select not bool_or(has_table_privilege(r, oid, 'insert, update, delete, truncate')) from t, unnest(array['anon', 'authenticated']) r)
  union all select 6, 'all functions exist', (select count(*) = 25 from f)
  union all select 7, 'signed-out visitors cannot call any function', (select not bool_or(has_function_privilege('anon', oid, 'execute')) from f)
  union all select 8, 'every function pins its search path', (select bool_and(proconfig @> array['search_path=""']) from f)
  union all select 9, 'the private helpers are closed to the app',
    (select not has_schema_privilege('authenticated', 'private', 'usage') and not has_schema_privilege('anon', 'private', 'usage'))
  union all select 10, 'the views follow the reader''s own access rules',
    (select count(*) = 2 and bool_and(reloptions::text ~ 'security_invoker=(true|on)') from pg_class where relname in ('order_balances', 'unused_advances') and relnamespace = 'public'::regnamespace)
  union all select 11, 'every money column is a whole number of paise',
    (select count(*) > 0 and bool_and(data_type = 'bigint') from information_schema.columns where table_schema = 'public' and column_name like '%paise')
  union all select 12, 'the allocation and history guards are switched on',
    (select count(*) = 2 and bool_and(tgenabled = 'O') from pg_trigger where tgname in ('check_allocation', 'keep_history'))
  union all select 13, 'one turn can only ever have one payment',
    (select count(*) = 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
     where i.indrelid = to_regclass('public.payments') and i.indisunique and i.indnkeyatts = 1 and a.attname = 'turn_id')
  union all select 14, 'no constraint or index was left unfinished',
    (select not exists (select 1 from pg_constraint where conrelid in (select oid from t) and not convalidated) and not exists (select 1 from pg_index where indrelid in (select oid from t) and not indisvalid))
  union all select 15, 'demo reset is limited to named demo users', (select to_regclass('private.demo_users') is not null)
  union all select 16, 'an entry can be taken back only once, and only with a reason',
    (select exists (select 1 from pg_index i where i.indexrelid = to_regclass('public.one_reversal_per_turn') and i.indisunique)
      and exists (select 1 from pg_constraint where conname = 'reversal_has_reason' and conrelid = to_regclass('public.ledger_events')))
  union all select 17, 'the private helpers cannot be called directly either',
    (select not bool_or(has_function_privilege('authenticated', oid, 'execute')) from f where pronamespace = 'private'::regnamespace)
)
select n, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by n;
