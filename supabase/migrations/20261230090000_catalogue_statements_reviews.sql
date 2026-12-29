-- SakhiBiz Passport: price list, bank and UPI statements, matching, analysis, group reviewers, signed passports.
-- Run after 20261229090000_business_book.sql. It is one transaction: all of it happens, or none.
-- It adds columns, tables and functions. It deletes and changes no record.
--
-- A row of a bank statement is never a sale, a payment or an expense by itself. It becomes part of the
-- business only when she says so, and then through the same private.post_event that saves everything else.
begin;

-- ---------------------------------------------------------------- profile and price list

alter table public.profiles
  add column business_type text check (business_type in ('tailoring', 'food', 'beauty', 'handicraft', 'shop', 'services', 'farming', 'other')),
  add column home_based boolean,
  add column entry_preference text not null default 'voice' check (entry_preference in ('voice', 'text', 'assisted')),
  -- Made-up records for practice or a demonstration. Shown on every page and in every file.
  add column practice boolean not null default false;

create table public.catalogue_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  other_names text check (length(other_names) <= 200),
  kind text not null check (kind in ('product', 'service')),
  unit text not null check (unit in ('piece', 'kg', 'metre', 'litre', 'dozen', 'hour', 'day', 'order')),
  category text check (length(category) <= 40),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index one_active_name on public.catalogue_items (user_id, lower(btrim(name))) where active;

-- Prices are only ever added. The price of a day is the newest one that had started by then.
create table public.catalogue_prices (
  n bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id uuid not null,
  price_paise bigint not null check (price_paise between 1 and 1000000000),
  valid_from date not null,
  added_at timestamptz not null default now(),
  foreign key (user_id, item_id) references public.catalogue_items (user_id, id)
);
create index on public.catalogue_prices (user_id, item_id, valid_from desc, n desc);

alter table public.orders
  add column catalogue_item_id uuid,
  -- Thousandths, so that 2.5 kg stays exact. Missing means one.
  add column quantity_milli bigint check (quantity_milli between 1 and 100000000),
  -- Her list price on the day of the order. What she really asked is total_paise.
  add column list_price_paise bigint check (list_price_paise between 1 and 1000000000),
  add foreign key (user_id, catalogue_item_id) references public.catalogue_items (user_id, id);
create index on public.orders (user_id, catalogue_item_id) where catalogue_item_id is not null;

-- ---------------------------------------------------------------- statements

alter table public.turns
  drop constraint turns_input_kind_check,
  add constraint turns_input_kind_check check (input_kind in ('voice', 'typed', 'tap', 'statement', 'photo'));

create table public.statement_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('bank', 'upi')),
  file_name text not null check (length(file_name) between 1 and 120),
  file_hash text not null check (file_hash ~ '^[0-9a-f]{64}$'),
  mapping jsonb not null check (jsonb_typeof(mapping) = 'object' and length(mapping::text) <= 4000),
  row_count integer not null check (row_count between 0 and 2000),
  new_count integer not null check (new_count >= 0),
  duplicate_count integer not null check (duplicate_count >= 0),
  -- Lines that could not be used, with the reason. Never what was in them.
  skipped jsonb not null default '[]' check (jsonb_typeof(skipped) = 'array' and length(skipped::text) <= 200000),
  -- She ticked that this is her own statement and that it may be read here.
  agreed_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (user_id, id)
);
create index on public.statement_imports (user_id, agreed_at desc);

create table public.statement_rows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  import_id uuid not null,
  line integer not null,
  happened_on date not null,
  direction text not null check (direction in ('in', 'out')),
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  reference text check (length(reference) <= 60),
  counterparty text check (length(counterparty) <= 80),
  description text not null default '' check (length(description) <= 300),
  -- The same money movement has the same mark, whichever file it comes from.
  fingerprint text not null check (length(fingerprint) between 8 and 200),
  -- open, later and unknown are all still undecided, and stay on her list.
  state text not null default 'open' check (state in ('open', 'later', 'unknown', 'business', 'personal', 'household', 'excluded')),
  decided_at timestamptz,
  unique (user_id, id),
  unique (user_id, fingerprint),
  foreign key (user_id, import_id) references public.statement_imports (user_id, id)
);
create index on public.statement_rows (user_id, state, happened_on desc);

-- One movement of money belongs to one entry, and one entry to one movement of money.
create table public.reconciliations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  row_id uuid not null,
  turn_id uuid not null,
  -- link: the entry was there before. record: the entry was made from the statement.
  how text not null check (how in ('link', 'record')),
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  foreign key (user_id, row_id) references public.statement_rows (user_id, id),
  foreign key (user_id, turn_id) references public.turns (user_id, id)
);
create unique index one_match_per_row on public.reconciliations (row_id) where voided_at is null;
create unique index one_match_per_entry on public.reconciliations (turn_id) where voided_at is null;

-- ---------------------------------------------------------------- group reviewers

-- Who may review for a group. Only the owner of the database writes here, in the SQL editor.
create table private.reviewers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  group_name text not null check (length(btrim(group_name)) between 1 and 80),
  -- She gives this to the women of her group, who type it to share something with her.
  code text not null unique default upper(left(replace(gen_random_uuid()::text, '-', ''), 8)),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table private.reviewers enable row level security;
revoke all on private.reviewers from public, anon, authenticated;

create table public.shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  reviewer_id uuid not null references auth.users (id) on delete cascade,
  -- As they were when she shared, so the history stays readable.
  reviewer_name text not null,
  reviewer_group text not null,
  purpose text not null check (length(btrim(purpose)) between 1 and 120),
  with_documents boolean not null,
  with_names boolean not null,
  created_at timestamptz not null default now(),
  expires_on date not null,
  revoked_at timestamptz,
  unique (user_id, id),
  check (reviewer_id <> user_id)
);
create index on public.shares (user_id, created_at desc);
create index on public.shares (reviewer_id, created_at desc);

create table public.share_items (
  share_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  turn_id uuid not null,
  primary key (share_id, turn_id),
  foreign key (user_id, share_id) references public.shares (user_id, id),
  foreign key (user_id, turn_id) references public.turns (user_id, id)
);

-- Everything a reviewer decided and she answered. The newest line of an entry is how it stands.
create table public.reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  share_id uuid not null,
  turn_id uuid not null,
  actor_id uuid not null,
  actor_name text not null,
  outcome text not null check (outcome in ('attested', 'clarify', 'disputed', 'personal', 'answered')),
  note text check (length(note) <= 300),
  at timestamptz not null default now(),
  foreign key (share_id, turn_id) references public.share_items (share_id, turn_id),
  foreign key (user_id, share_id) references public.shares (user_id, id),
  check (outcome = 'attested' or length(btrim(note)) >= 3),
  -- Only she answers, and nobody reviews her own records.
  check ((outcome = 'answered') = (actor_id = user_id))
);
create index on public.reviews (user_id, turn_id, id desc);
create index on public.reviews (share_id, turn_id, id desc);

-- ---------------------------------------------------------------- signed passports and the record of who did what

create table public.passports (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Exactly the text that was signed. The signature is made and checked by the app's server.
  payload text not null check (length(payload) between 2 and 100000),
  signature text not null check (length(signature) between 40 and 200),
  key_id text not null check (length(key_id) between 4 and 64),
  purpose text not null check (purpose in ('group', 'lender', 'scheme', 'supplier', 'other')),
  period_from date not null,
  period_to date not null,
  issued_at timestamptz not null default now(),
  expires_on date not null,
  revoked_at timestamptz,
  superseded_by uuid references public.passports (id),
  unique (user_id, id)
);
create index on public.passports (user_id, issued_at desc);

create table public.audit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid,
  action text not null check (length(action) <= 40),
  subject_id uuid,
  detail jsonb not null default '{}' check (length(detail::text) <= 4000),
  at timestamptz not null default now()
);
create index on public.audit_events (user_id, id desc);
create index on public.audit_events (user_id, subject_id);
create trigger keep_history before update or delete on public.audit_events for each row execute function private.keep_history();
create trigger keep_history before update or delete on public.reviews for each row execute function private.keep_history();
create trigger keep_history before update or delete on public.catalogue_prices for each row execute function private.keep_history();

do $$
declare v_table text;
begin
  foreach v_table in array array['catalogue_items', 'catalogue_prices', 'statement_imports', 'statement_rows', 'reconciliations',
    'shares', 'share_items', 'reviews', 'passports', 'audit_events'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('create policy "read own" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated', v_table);
    execute format('grant select on public.%I to authenticated', v_table);
  end loop;
end;
$$;

create function private.audit(p_user uuid, p_action text, p_subject uuid, p_detail jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_events (user_id, actor_id, action, subject_id, detail) values (p_user, auth.uid(), p_action, p_subject, coalesce(p_detail, '{}'));
$$;

-- ---------------------------------------------------------------- profile

create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ownerName', p.owner_name, 'businessName', p.business_name, 'language', p.language,
    'businessType', p.business_type, 'homeBased', p.home_based, 'entryPreference', coalesce(p.entry_preference, 'voice'),
    'practice', coalesce(p.practice, false) or d.is_demo, 'canClear', d.is_demo,
    'hasEntries', exists (select 1 from public.ledger_events where user_id = auth.uid() and event = 'confirmed')
      or exists (select 1 from public.customers where user_id = auth.uid())
  )
  from (select exists (select 1 from private.demo_users where user_id = auth.uid()) as is_demo) d
  left join public.profiles p on p.user_id = auth.uid();
$$;

-- Which of the two sides of the app this account belongs to.
create function public.my_role() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'reviewer', (select jsonb_build_object('name', name, 'group', group_name, 'code', code) from private.reviewers where user_id = auth.uid() and active),
    'practice', exists (select 1 from private.demo_users where user_id = auth.uid())
      or exists (select 1 from public.profiles where user_id = auth.uid() and practice)
  );
$$;

create function public.save_business(p_profile jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into public.profiles as p (user_id, owner_name, business_name, language, business_type, home_based, entry_preference, practice)
  values (v_user, nullif(btrim(p_profile ->> 'ownerName'), ''), nullif(btrim(p_profile ->> 'businessName'), ''), p_profile ->> 'language',
    p_profile ->> 'businessType', (p_profile ->> 'homeBased')::boolean, coalesce(p_profile ->> 'entryPreference', 'voice'), coalesce((p_profile ->> 'practice')::boolean, false))
  on conflict (user_id) do update set owner_name = excluded.owner_name, business_name = excluded.business_name, language = excluded.language,
    business_type = excluded.business_type, home_based = excluded.home_based, entry_preference = excluded.entry_preference,
    -- Made-up records can never turn into real ones later.
    practice = excluded.practice or (p.practice and exists (select 1 from public.turns where user_id = v_user)),
    updated_at = now();
  perform private.audit(v_user, 'profile_saved', null, p_profile - 'ownerName' - 'businessName');
end;
$$;

-- ---------------------------------------------------------------- price list

create function public.price_on(p_item_id uuid, p_on date) returns bigint
language sql stable security invoker set search_path = '' as $$
  select price_paise from public.catalogue_prices where item_id = p_item_id and valid_from <= p_on order by valid_from desc, n desc limit 1;
$$;

create function public.catalogue() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'otherNames', c.other_names, 'kind', c.kind, 'unit', c.unit, 'category', c.category, 'active', c.active,
    'pricePaise', public.price_on(c.id, (now() at time zone 'Asia/Kolkata')::date),
    'prices', (select coalesce(jsonb_agg(jsonb_build_object('paise', p.price_paise, 'from', to_char(p.valid_from, 'YYYY-MM-DD'), 'addedAt', p.added_at) order by p.valid_from desc, p.n desc), '[]')
      from public.catalogue_prices p where p.item_id = c.id)
  ) order by c.active desc, lower(c.name), c.id), '[]')
  from public.catalogue_items c where c.user_id = (select auth.uid());
$$;

create function public.save_catalogue_item(p_id uuid, p_item jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid := p_id;
  v_price bigint := (p_item ->> 'pricePaise')::bigint;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_from date := coalesce((p_item ->> 'from')::date, v_today);
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if v_from not between v_today - 3660 and v_today + 366 then return jsonb_build_object('result', 'bad_date'); end if;
  -- One change of the price list at a time.
  perform pg_advisory_xact_lock(hashtextextended('catalogue:' || v_user::text, 0));
  if exists (select 1 from public.catalogue_items where user_id = v_user and active and id is distinct from p_id
    and lower(btrim(name)) = lower(btrim(p_item ->> 'name'))) and coalesce((p_item ->> 'active')::boolean, true) then
    return jsonb_build_object('result', 'exists');
  end if;
  if p_id is null then
    if (select count(*) from public.catalogue_items where user_id = v_user) >= 300 then return jsonb_build_object('result', 'too_many'); end if;
    insert into public.catalogue_items (user_id, name, other_names, kind, unit, category)
    values (v_user, btrim(p_item ->> 'name'), nullif(btrim(p_item ->> 'otherNames'), ''), p_item ->> 'kind', p_item ->> 'unit', nullif(btrim(p_item ->> 'category'), ''))
    returning id into v_id;
  else
    update public.catalogue_items set name = btrim(p_item ->> 'name'), other_names = nullif(btrim(p_item ->> 'otherNames'), ''), kind = p_item ->> 'kind',
      unit = p_item ->> 'unit', category = nullif(btrim(p_item ->> 'category'), ''), active = coalesce((p_item ->> 'active')::boolean, true), updated_at = now()
    where id = p_id and user_id = v_user;
    if not found then return jsonb_build_object('result', 'not_found'); end if;
  end if;
  if v_price is not null and v_price is distinct from public.price_on(v_id, v_from) then
    insert into public.catalogue_prices (user_id, item_id, price_paise, valid_from) values (v_user, v_id, v_price, v_from);
  end if;
  perform private.audit(v_user, case when p_id is null then 'item_added' else 'item_changed' end, v_id, jsonb_build_object('pricePaise', v_price, 'from', v_from, 'active', p_item -> 'active'));
  return jsonb_build_object('result', 'saved', 'id', v_id);
end;
$$;

-- ---------------------------------------------------------------- saving, now with the price list

-- The saving itself stays exactly as it was. Around it, an order also remembers what it was on her price list.
alter function private.post_event(uuid, public.batches, jsonb) rename to post_event_core;
create function private.post_event(p_user uuid, p_batch public.batches, p_item jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_turn uuid := private.post_event_core(p_user, p_batch, p_item);
  v_post jsonb := p_item -> 'post';
  v_listed uuid := (v_post ->> 'catalogueItemId')::uuid;
  v_quantity bigint := (v_post ->> 'quantityMilli')::bigint;
begin
  if v_post ->> 'kind' = 'order' and (v_listed is not null or v_quantity is not null) then
    if v_quantity not between 1 and 100000000 then perform private.refuse(p_item, 'bad_amount'); end if;
    if v_listed is not null and not exists (select 1 from public.catalogue_items where id = v_listed and user_id = p_user) then
      perform private.refuse(p_item, 'not_found');
    end if;
    update public.orders o set catalogue_item_id = v_listed, quantity_milli = v_quantity, list_price_paise = public.price_on(v_listed, o.ordered_on)
    where o.user_id = p_user and o.id = (select order_id from public.turns where id = v_turn);
  end if;
  return v_turn;
end;
$$;

-- Saves entries that do not come from the review list, each with the same checks. Returns the entry of the last one.
create function private.post_direct(p_user uuid, p_language text, p_items jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_batch public.batches%rowtype;
  v_item jsonb;
  v_turn uuid;
begin
  insert into public.batches (user_id, status, language, items) values (p_user, 'closed', p_language, p_items) returning * into v_batch;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_turn := private.post_event(p_user, v_batch, v_item);
  end loop;
  update public.batches set items = '[]' where id = v_batch.id;
  return v_turn;
end;
$$;

-- One expense with its bill. The same id twice saves it once.
create function public.record_expense(p_item_id uuid, p_language text, p_post jsonb, p_file_type text, p_file_base64 text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_turn uuid;
  v_why text;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_post ->> 'kind' is distinct from 'expense' then raise exception 'only an expense' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('event:' || p_item_id::text, 0));
  select id into v_turn from public.turns where user_id = v_user and batch_item_id = p_item_id;
  if found then return jsonb_build_object('result', 'saved', 'turnId', v_turn); end if;
  begin
    v_turn := private.post_direct(v_user, p_language, jsonb_build_array(jsonb_build_object('id', p_item_id, 'inputKind', 'photo', 'said', '', 'post', p_post)));
    if public.add_document(v_turn, p_file_type, p_file_base64) ->> 'result' <> 'added' then raise exception 'not_found' using errcode = 'SB001'; end if;
  exception when sqlstate 'SB001' then
    get stacked diagnostics v_why = message_text;
    return jsonb_build_object('result', 'refused', 'why', v_why);
  end;
  return jsonb_build_object('result', 'saved', 'turnId', v_turn);
end;
$$;

-- ---------------------------------------------------------------- statements

-- Which of these are here already. Asked before she decides to import.
create function public.known_rows(p_fingerprints text[]) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(fingerprint), '[]') from public.statement_rows where user_id = (select auth.uid()) and fingerprint = any (p_fingerprints);
$$;

create function public.import_statement(p_file jsonb, p_rows jsonb, p_skipped jsonb, p_agreed boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_count integer := jsonb_array_length(p_rows);
  v_new integer;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_agreed is distinct from true then return jsonb_build_object('result', 'no_consent'); end if;
  if v_count not between 1 and 2000 then return jsonb_build_object('result', 'bad_input'); end if;
  if exists (select 1 from jsonb_array_elements(p_rows) r where (r ->> 'on')::date not between v_today - 3660 and v_today) then
    return jsonb_build_object('result', 'bad_input');
  end if;
  -- Two taps at the same moment: the second one waits, and then finds every row.
  perform pg_advisory_xact_lock(hashtextextended('statement:' || v_user::text, 0));
  insert into public.statement_imports (user_id, source, file_name, file_hash, mapping, row_count, new_count, duplicate_count, skipped)
  values (v_user, p_file ->> 'source', p_file ->> 'name', p_file ->> 'hash', p_file -> 'mapping', v_count, 0, 0, coalesce(p_skipped, '[]')) returning id into v_id;
  insert into public.statement_rows (user_id, import_id, line, happened_on, direction, amount_paise, reference, counterparty, description, fingerprint)
  select v_user, v_id, (r ->> 'line')::integer, (r ->> 'on')::date, r ->> 'direction', (r ->> 'amountPaise')::bigint, r ->> 'reference', r ->> 'counterparty',
    coalesce(r ->> 'description', ''), r ->> 'fingerprint'
  from jsonb_array_elements(p_rows) with ordinality z (r, n) order by n
  on conflict (user_id, fingerprint) do nothing;
  get diagnostics v_new = row_count;
  update public.statement_imports set new_count = v_new, duplicate_count = v_count - v_new where id = v_id;
  perform private.audit(v_user, 'statement_imported', v_id, jsonb_build_object('source', p_file ->> 'source', 'new', v_new, 'duplicates', v_count - v_new, 'skipped', jsonb_array_length(coalesce(p_skipped, '[]'))));
  return jsonb_build_object('result', 'imported', 'id', v_id, 'new', v_new, 'duplicates', v_count - v_new);
end;
$$;

create function public.statement_row(p_row_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'on', to_char(r.happened_on, 'YYYY-MM-DD'), 'direction', r.direction, 'amountPaise', r.amount_paise, 'reference', r.reference,
    'counterparty', r.counterparty, 'description', r.description, 'state', r.state, 'decidedAt', r.decided_at, 'source', i.source, 'fileName', i.file_name, 'line', r.line,
    'entry', (select jsonb_build_object('turnId', t.id, 'kind', t.kind, 'customerName', c.name, 'item', coalesce(o.item, t.description), 'how', m.how)
      from public.reconciliations m join public.turns t on t.id = m.turn_id
      left join public.customers c on c.id = t.customer_id left join public.orders o on o.id = t.order_id
      where m.row_id = r.id and m.voided_at is null))
  from public.statement_rows r join public.statement_imports i on i.id = r.import_id
  where r.id = p_row_id and r.user_id = (select auth.uid());
$$;

-- Her list: p_view is todo, business, private (personal, household and left out) or all.
create function public.statement_book(p_view text, p_offset integer default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with mine as (select * from public.statement_rows where user_id = (select auth.uid())),
  chosen as (
    select id, row_number() over (order by case state when 'open' then 0 when 'unknown' then 1 when 'later' then 2 else 0 end, happened_on desc, line desc, id) as n
    from mine where case p_view when 'todo' then state in ('open', 'later', 'unknown') when 'business' then state = 'business'
      when 'private' then state in ('personal', 'household', 'excluded') else true end
  )
  select jsonb_build_object(
    'counts', jsonb_build_object('todo', (select count(*) from mine where state in ('open', 'later', 'unknown')), 'business', (select count(*) from mine where state = 'business'),
      'private', (select count(*) from mine where state in ('personal', 'household', 'excluded')), 'all', (select count(*) from mine)),
    'rows', (select coalesce(jsonb_agg(public.statement_row(id) order by n), '[]') from chosen where n > p_offset and n <= p_offset + 30),
    'more', (select count(*) from chosen) > p_offset + 30,
    'imports', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'source', i.source, 'fileName', i.file_name, 'at', i.agreed_at, 'rows', i.row_count, 'new', i.new_count,
        'duplicates', i.duplicate_count, 'skipped', jsonb_array_length(i.skipped), 'removedAt', i.removed_at) order by i.agreed_at desc), '[]')
      from (select * from public.statement_imports where user_id = (select auth.uid()) order by agreed_at desc limit 20) i)
  );
$$;

-- Everything that could explain one movement of money. The app compares, and she decides.
create function public.match_context(p_row_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with r as (select * from public.statement_rows where id = p_row_id and user_id = (select auth.uid()))
  select jsonb_build_object(
    'row', public.statement_row(r.id),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('turnId', t.id, 'kind', t.kind, 'on', to_char(t.happened_on, 'YYYY-MM-DD'), 'amountPaise', t.amount_paise,
        'customerId', t.customer_id, 'item', coalesce(o.item, t.description), 'method', t.method) order by abs(t.happened_on - r.happened_on), t.id), '[]')
      from public.turns t left join public.orders o on o.id = t.order_id
      where t.user_id = r.user_id and t.status = 'confirmed' and t.amount_paise = r.amount_paise and abs(t.happened_on - r.happened_on) <= 31
        and t.kind = any (case r.direction when 'in' then array['payment', 'income'] else array['expense', 'refund'] end)
        and not exists (select 1 from public.reconciliations m where m.turn_id = t.id and m.voided_at is null)),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', b.order_id, 'customerId', b.customer_id, 'item', b.item, 'totalPaise', b.total_paise, 'paidPaise', b.paid_paise,
        'balancePaise', b.balance_paise, 'on', to_char(b.ordered_on, 'YYYY-MM-DD')) order by b.ordered_on desc, b.order_id), '[]')
      from public.order_balances b where b.user_id = r.user_id and b.status <> 'cancelled' and case r.direction when 'in' then b.balance_paise > 0 else b.paid_paise >= r.amount_paise end),
    'customers', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'note', c.note,
        'aliases', (select coalesce(jsonb_agg(a.alias order by a.alias), '[]') from public.aliases a where a.customer_id = c.id),
        'advancePaise', (select coalesce(sum(u.left_paise), 0) from public.unused_advances u where u.customer_id = c.id)) order by c.name, c.id), '[]')
      from public.customers c where c.user_id = r.user_id),
    'catalogue', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'otherNames', c.other_names, 'unit', c.unit,
        -- A list written today has no price for last week. The first one she gave is used then, and the page says so.
        'pricePaise', coalesce(public.price_on(c.id, r.happened_on), (select p.price_paise from public.catalogue_prices p where p.item_id = c.id order by p.valid_from, p.n desc limit 1)),
        'pricedLater', public.price_on(c.id, r.happened_on) is null) order by c.name, c.id), '[]')
      from public.catalogue_items c where c.user_id = r.user_id and (c.active or c.updated_at::date >= r.happened_on)),
    'rejected', (select coalesce(jsonb_agg(distinct e.detail ->> 'target'), '[]') from public.audit_events e where e.user_id = r.user_id and e.subject_id = r.id and e.action = 'match_rejected'),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'action', e.action, 'state', e.detail ->> 'state') order by e.id), '[]')
      from public.audit_events e where e.user_id = r.user_id and e.subject_id = r.id)
  ) from r;
$$;

-- What she decides about one movement of money. p_choice is one of
--   {do: link, turnId}               it is an entry that is there already
--   {do: record, language, items}    it is business, and this is the entry for it
--   {do: set, state}                 later, unknown, personal, household, excluded, or open again
--   {do: reject, target}             this suggestion is wrong
create function public.decide_row(p_row_id uuid, p_choice jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_do text := p_choice ->> 'do';
  v_row public.statement_rows%rowtype;
  v_match public.reconciliations%rowtype;
  v_turn public.turns%rowtype;
  v_turn_id uuid := (p_choice ->> 'turnId')::uuid;
  v_items jsonb;
  v_money jsonb;
  v_state text := p_choice ->> 'state';
  v_why text;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  -- Entries are locked before rows everywhere, like when an entry is taken back.
  if v_turn_id is null then
    select turn_id into v_turn_id from public.reconciliations where row_id = p_row_id and user_id = v_user and voided_at is null;
  end if;
  if v_turn_id is not null then select * into v_turn from public.turns where id = v_turn_id and user_id = v_user for update; end if;
  select * into v_row from public.statement_rows where id = p_row_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  select * into v_match from public.reconciliations where row_id = p_row_id and voided_at is null;

  if v_do = 'reject' then
    perform private.audit(v_user, 'match_rejected', p_row_id, jsonb_build_object('target', left(p_choice ->> 'target', 120)));
    return jsonb_build_object('result', 'done');
  end if;

  if v_do = 'set' then
    if v_state is null or v_state not in ('open', 'later', 'unknown', 'personal', 'household', 'excluded') then raise exception 'state not allowed' using errcode = '22023'; end if;
    if v_match.id is not null then
      -- An entry made from this row has to be taken back itself, so its money goes too.
      if v_match.how = 'record' then return jsonb_build_object('result', 'take_back_first', 'turnId', v_match.turn_id); end if;
      update public.reconciliations set voided_at = now() where id = v_match.id;
      delete from public.evidence_records where user_id = v_user and turn_id = v_match.turn_id and level = 'reconciled';
      perform private.audit(v_user, 'match_undone', p_row_id, jsonb_build_object('turnId', v_match.turn_id));
    end if;
    update public.statement_rows set state = v_state, decided_at = now() where id = p_row_id;
    perform private.audit(v_user, 'row_decided', p_row_id, jsonb_build_object('state', v_state, 'before', v_row.state));
    return jsonb_build_object('result', 'done');
  end if;

  if v_match.id is not null then return jsonb_build_object('result', 'already', 'turnId', v_match.turn_id); end if;

  if v_do = 'link' then
    if v_turn.id is null or v_turn.status <> 'confirmed' or v_turn.amount_paise is distinct from v_row.amount_paise
      or v_turn.kind <> all (case v_row.direction when 'in' then array['payment', 'income'] else array['expense', 'refund'] end) then
      return jsonb_build_object('result', 'bad_match');
    end if;
    if exists (select 1 from public.reconciliations where turn_id = v_turn.id and voided_at is null) then return jsonb_build_object('result', 'entry_taken'); end if;
  elsif v_do = 'record' then
    -- The amount, the day and the way of paying come from the statement, never from the browser.
    select jsonb_agg(case when i -> 'post' ->> 'kind' = 'order' then i || jsonb_build_object('inputKind', 'statement', 'said', v_row.description, 'post', (i -> 'post') || jsonb_build_object('on', v_row.happened_on))
      else i || jsonb_build_object('inputKind', 'statement', 'said', v_row.description, 'post', (i -> 'post') || jsonb_build_object('on', v_row.happened_on, 'amountPaise', v_row.amount_paise,
        'method', (select source from public.statement_imports where id = v_row.import_id))) end order by n)
    into v_items from jsonb_array_elements(p_choice -> 'items') with ordinality z (i, n);
    v_money := v_items -> -1;
    if jsonb_array_length(v_items) not between 1 and 2 or coalesce(v_money -> 'post' ->> 'kind', '') <> all (case v_row.direction when 'in' then array['payment', 'income'] else array['expense', 'refund'] end)
      or (jsonb_array_length(v_items) = 2 and (v_items -> 0 -> 'post' ->> 'kind' is distinct from 'order' or v_money -> 'post' ->> 'kind' is distinct from 'payment')) then
      return jsonb_build_object('result', 'bad_match');
    end if;
    perform 1 from public.payments where user_id = v_user and customer_id = (v_money -> 'post' ->> 'customerId')::uuid order by received_at, id for update;
    begin
      v_turn_id := private.post_direct(v_user, p_choice ->> 'language', v_items);
    exception when sqlstate 'SB001' then
      get stacked diagnostics v_why = message_text;
      return jsonb_build_object('result', 'refused', 'why', v_why);
    end;
    select * into v_turn from public.turns where id = v_turn_id;
  else
    raise exception 'choice not allowed' using errcode = '22023';
  end if;

  insert into public.reconciliations (user_id, row_id, turn_id, how, amount_paise) values (v_user, p_row_id, v_turn.id, v_do, v_row.amount_paise);
  insert into public.evidence_records (user_id, turn_id, level, added_by) values (v_user, v_turn.id, 'reconciled', v_user);
  update public.statement_rows set state = 'business', decided_at = now() where id = p_row_id;
  perform private.audit(v_user, case v_do when 'link' then 'match_accepted' else 'row_recorded' end, p_row_id, jsonb_build_object('turnId', v_turn.id, 'kind', v_turn.kind, 'state', 'business'));
  return jsonb_build_object('result', 'done', 'turnId', v_turn.id);
end;
$$;

-- When she takes an entry back, its movement of money is undecided again.
create function private.free_statement_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row uuid;
begin
  update public.reconciliations set voided_at = now() where turn_id = new.id and voided_at is null returning row_id into v_row;
  if v_row is not null then
    delete from public.evidence_records where turn_id = new.id and level = 'reconciled';
    update public.statement_rows set state = 'open', decided_at = now() where id = v_row;
    perform private.audit(new.user_id, 'match_undone', v_row, jsonb_build_object('turnId', new.id, 'state', 'open'));
  end if;
  return null;
end;
$$;
create trigger free_statement_row after update of status on public.turns
  for each row when (new.status = 'reversed' and old.status <> 'reversed') execute function private.free_statement_row();

-- Takes an imported file out again. Rows that belong to an entry stay as the proof of it.
create function public.remove_import(p_import_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_gone integer;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform 1 from public.statement_imports where id = p_import_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  delete from public.reconciliations m using public.statement_rows r where m.row_id = r.id and r.import_id = p_import_id and r.user_id = v_user and r.state <> 'business';
  delete from public.statement_rows where import_id = p_import_id and user_id = v_user and state <> 'business';
  get diagnostics v_gone = row_count;
  update public.statement_imports set removed_at = now() where id = p_import_id;
  perform private.audit(v_user, 'statement_removed', p_import_id, jsonb_build_object('rows', v_gone));
  return jsonb_build_object('result', 'removed', 'rows', v_gone, 'kept', (select count(*) from public.statement_rows where import_id = p_import_id));
end;
$$;

-- ---------------------------------------------------------------- analysis

-- Every figure is a sum of whole paise over saved records.
--   sales            = price of the orders of these days that were not cancelled, as it was at the end of the last day
--   average order    = sales / number of orders, rounded down to a paisa
--   surplus          = received + other income - expenses - given back (see report-rows.ts). It is not a profit in the sense of accounting or tax.
create function public.business_analytics(p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with me as (select auth.uid() as id),
  ord as (
    select o.id, o.item, s.total_paise, s.ordered_on, coalesce(o.quantity_milli, 1000) as milli, c.id as listed, c.name, c.kind, c.unit, c.category
    from public.orders_on(p_to) s join public.orders o on o.id = s.id left join public.catalogue_items c on c.id = o.catalogue_item_id
    where s.ordered_on >= p_from
  ),
  pay as (select p.amount_paise, p.received_on, t.method from public.payments p join me on p.user_id = me.id join public.turns t on t.id = p.turn_id
    where p.voided_at is null and p.received_on between p_from and p_to),
  cash as (select c.* from public.cash_entries c join me on c.user_id = me.id where c.voided_at is null and c.happened_on between p_from and p_to),
  sold as (
    select listed, coalesce(max(name), min(item)) as name, max(kind) as kind, max(unit) as unit, max(category) as category, count(*) as n, sum(milli)::bigint as milli, sum(total_paise)::bigint as paise
    from ord group by listed, case when listed is null then lower(btrim(item)) end
  ),
  step as (select case when p_to - p_from <= 31 then 'day' when p_to - p_from <= 186 then 'week' else 'month' end as unit),
  slot as (
    select greatest(s::date, p_from) as starts, least((s + ('1 ' || unit)::interval)::date - 1, p_to) as ends
    from step, generate_series(date_trunc(unit, p_from::timestamp), p_to::timestamp, ('1 ' || unit)::interval) s
  ),
  bank as (select r.* from public.statement_rows r join me on r.user_id = me.id where r.happened_on between p_from and p_to)
  select jsonb_build_object(
    'from', to_char(p_from, 'YYYY-MM-DD'), 'to', to_char(p_to, 'YYYY-MM-DD'),
    'salesPaise', (select coalesce(sum(total_paise), 0) from ord), 'orderCount', (select count(*) from ord),
    'averagePaise', (select case when count(*) > 0 then div(sum(total_paise), count(*))::bigint end from ord),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', listed, 'name', name, 'kind', kind, 'unit', unit, 'category', category, 'orders', n, 'quantityMilli', milli, 'paise', paise) order by paise desc, name), '[]') from sold),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('name', category, 'orders', n, 'paise', paise) order by paise desc, category), '[]')
      from (select category, count(*) as n, sum(total_paise)::bigint as paise from ord group by category) g),
    'methods', (select coalesce(jsonb_agg(jsonb_build_object('method', method, 'count', n, 'paise', paise) order by paise desc, method), '[]')
      from (select method, count(*) as n, sum(amount_paise)::bigint as paise from pay group by method) g),
    'step', (select unit from step),
    'trend', (select jsonb_agg(jsonb_build_object('from', to_char(starts, 'YYYY-MM-DD'), 'to', to_char(ends, 'YYYY-MM-DD'),
        'salesPaise', (select coalesce(sum(total_paise), 0) from ord where ordered_on between starts and ends),
        'receivedPaise', (select coalesce(sum(amount_paise), 0) from pay where received_on between starts and ends),
        'expensePaise', (select coalesce(sum(amount_paise), 0) from cash where kind = 'expense' and happened_on between starts and ends)) order by starts) from slot),
    'bank', (select jsonb_build_object(
        'undecidedIn', count(*) filter (where state in ('open', 'later', 'unknown') and direction = 'in'),
        'undecidedInPaise', coalesce(sum(amount_paise) filter (where state in ('open', 'later', 'unknown') and direction = 'in'), 0),
        'undecidedOut', count(*) filter (where state in ('open', 'later', 'unknown') and direction = 'out'),
        'undecidedOutPaise', coalesce(sum(amount_paise) filter (where state in ('open', 'later', 'unknown') and direction = 'out'), 0),
        'matched', count(*) filter (where state = 'business'), 'personal', count(*) filter (where state = 'personal'),
        'household', count(*) filter (where state = 'household'), 'excluded', count(*) filter (where state = 'excluded')) from bank)
  );
$$;

-- ---------------------------------------------------------------- sharing with a reviewer

create function public.find_reviewer(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', name, 'group', group_name) from private.reviewers
  where auth.uid() is not null and active and user_id <> auth.uid() and code = upper(btrim(p_code));
$$;

create function public.create_share(p_code text, p_purpose text, p_turn_ids uuid[], p_documents boolean, p_names boolean, p_days integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_reviewer private.reviewers%rowtype;
  v_ids uuid[];
  v_id uuid;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into v_reviewer from private.reviewers where active and user_id <> v_user and code = upper(btrim(p_code));
  if not found then return jsonb_build_object('result', 'no_reviewer'); end if;
  if coalesce(length(btrim(p_purpose)), 0) not between 1 and 120 or p_days is null or p_days not between 1 and 365 then return jsonb_build_object('result', 'bad_input'); end if;
  select array_agg(distinct x) into v_ids from unnest(p_turn_ids) x;
  if coalesce(cardinality(v_ids), 0) not between 1 and 200
    or (select count(*) from public.turns where id = any (v_ids) and user_id = v_user and status = 'confirmed' and kind <> 'customer') <> cardinality(v_ids) then
    return jsonb_build_object('result', 'not_found');
  end if;
  insert into public.shares (user_id, reviewer_id, reviewer_name, reviewer_group, purpose, with_documents, with_names, expires_on)
  values (v_user, v_reviewer.user_id, v_reviewer.name, v_reviewer.group_name, btrim(p_purpose), coalesce(p_documents, false), coalesce(p_names, false),
    (now() at time zone 'Asia/Kolkata')::date + p_days) returning id into v_id;
  insert into public.share_items (share_id, user_id, turn_id) select v_id, v_user, x from unnest(v_ids) x;
  perform private.audit(v_user, 'share_made', v_id, jsonb_build_object('entries', cardinality(v_ids), 'documents', p_documents, 'names', p_names, 'days', p_days));
  return jsonb_build_object('result', 'shared', 'id', v_id);
end;
$$;

create function public.revoke_share(p_share_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  update public.shares set revoked_at = now() where id = p_share_id and user_id = auth.uid() and revoked_at is null;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  perform private.audit(auth.uid(), 'share_ended', p_share_id);
  return jsonb_build_object('result', 'ended');
end;
$$;

create function public.my_shares() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'reviewer', s.reviewer_name, 'group', s.reviewer_group, 'purpose', s.purpose, 'at', s.created_at,
    'withDocuments', s.with_documents, 'withNames', s.with_names, 'expiresOn', to_char(s.expires_on, 'YYYY-MM-DD'), 'revokedAt', s.revoked_at,
    'active', s.revoked_at is null and s.expires_on >= (now() at time zone 'Asia/Kolkata')::date,
    'items', (select jsonb_agg(jsonb_build_object('entry', public.saved_entry(i.turn_id),
        'opened', exists (select 1 from public.audit_events e where e.user_id = s.user_id and e.subject_id = i.turn_id and e.action = 'review_opened' and e.detail ->> 'shareId' = s.id::text),
        'reviews', (select coalesce(jsonb_agg(jsonb_build_object('outcome', v.outcome, 'by', v.actor_name, 'note', v.note, 'at', v.at) order by v.id), '[]')
          from public.reviews v where v.share_id = s.id and v.turn_id = i.turn_id)) order by i.turn_id)
      from public.share_items i where i.share_id = s.id)
  ) order by s.created_at desc), '[]')
  from (select * from public.shares where user_id = (select auth.uid()) order by created_at desc limit 20) s;
$$;

-- She explains an entry that was questioned. The reviewer then looks at it again.
create function public.answer_review(p_share_id uuid, p_turn_id uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_last text;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform 1 from public.shares where id = p_share_id and user_id = v_user for update;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  select outcome into v_last from public.reviews where share_id = p_share_id and turn_id = p_turn_id order by id desc limit 1;
  if v_last is null or v_last not in ('clarify', 'disputed', 'personal') then return jsonb_build_object('result', 'not_found'); end if;
  if coalesce(length(btrim(p_note)), 0) not between 3 and 300 then return jsonb_build_object('result', 'needs_note'); end if;
  insert into public.reviews (user_id, share_id, turn_id, actor_id, actor_name, outcome, note)
  values (v_user, p_share_id, p_turn_id, v_user, coalesce((select owner_name from public.profiles where user_id = v_user), '–'), 'answered', btrim(p_note));
  return jsonb_build_object('result', 'answered');
end;
$$;

-- ---------------------------------------------------------------- the reviewer's side

-- The share, only for the reviewer it was made for, and only while it lasts.
create function private.open_share(p_share_id uuid) returns public.shares
language sql stable security definer set search_path = '' as $$
  select s.* from public.shares s join private.reviewers r on r.user_id = s.reviewer_id and r.active
  where s.id = p_share_id and s.reviewer_id = auth.uid() and s.revoked_at is null and s.expires_on >= (now() at time zone 'Asia/Kolkata')::date;
$$;

create function private.shared_entry(p_share public.shares, p_turn_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('turnId', t.id, 'kind', t.kind, 'on', to_char(t.happened_on, 'YYYY-MM-DD'), 'amountPaise', coalesce(t.amount_paise, 0),
    'item', coalesce(o.item, t.description), 'category', t.category, 'method', t.method, 'withdrawn', t.status <> 'confirmed',
    'customerName', case when p_share.with_names then (select c.name from public.customers c where c.id = t.customer_id) end,
    'evidence', (select coalesce(jsonb_agg(distinct v.level), '[]') from public.evidence_records v where v.turn_id = t.id),
    'documents', case when p_share.with_documents then (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'type', v.file_type, 'at', v.added_at) order by v.added_at), '[]')
      from public.evidence_records v where v.turn_id = t.id and v.file is not null) else '[]' end,
    'opened', exists (select 1 from public.audit_events e where e.user_id = t.user_id and e.actor_id = p_share.reviewer_id and e.subject_id = t.id and e.action = 'review_opened' and e.detail ->> 'shareId' = p_share.id::text),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('outcome', v.outcome, 'by', v.actor_name, 'note', v.note, 'at', v.at) order by v.id), '[]')
      from public.reviews v where v.share_id = p_share.id and v.turn_id = t.id))
  from public.share_items i join public.turns t on t.id = i.turn_id left join public.orders o on o.id = t.order_id
  where i.share_id = p_share.id and i.turn_id = p_turn_id;
$$;

create function public.review_queue() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'owner', p.owner_name, 'business', p.business_name, 'practice', coalesce(p.practice, false) or exists (select 1 from private.demo_users d where d.user_id = s.user_id),
    'purpose', s.purpose, 'at', s.created_at, 'expiresOn', to_char(s.expires_on, 'YYYY-MM-DD'), 'entries', n.all_of, 'waiting', n.waiting) order by (n.waiting > 0) desc, s.created_at desc), '[]')
  from public.shares s
  join private.reviewers r on r.user_id = s.reviewer_id and r.active
  left join public.profiles p on p.user_id = s.user_id
  cross join lateral (
    select count(*) as all_of, count(*) filter (where t.status = 'confirmed' and coalesce((select v.outcome from public.reviews v where v.share_id = s.id and v.turn_id = i.turn_id order by v.id desc limit 1), 'answered') = 'answered') as waiting
    from public.share_items i join public.turns t on t.id = i.turn_id where i.share_id = s.id
  ) n
  where s.reviewer_id = auth.uid() and s.revoked_at is null and s.expires_on >= (now() at time zone 'Asia/Kolkata')::date;
$$;

create function public.review_share(p_share_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'owner', p.owner_name, 'business', p.business_name, 'purpose', s.purpose, 'withDocuments', s.with_documents, 'withNames', s.with_names,
    'practice', coalesce(p.practice, false) or exists (select 1 from private.demo_users d where d.user_id = s.user_id),
    'expiresOn', to_char(s.expires_on, 'YYYY-MM-DD'),
    'entries', (select jsonb_agg(private.shared_entry(s, i.turn_id) order by t.happened_on desc, t.id) from public.share_items i join public.turns t on t.id = i.turn_id where i.share_id = s.id))
  from private.open_share(p_share_id) s left join public.profiles p on p.user_id = s.user_id
  where s.id is not null;
$$;

-- Opening an entry is written down. Without it nothing can be attested.
create function public.review_entry(p_share_id uuid, p_turn_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_share public.shares := private.open_share(p_share_id);
  v_entry jsonb;
begin
  if v_share.id is null then return null; end if;
  v_entry := private.shared_entry(v_share, p_turn_id);
  if v_entry is null then return null; end if;
  if not (v_entry ->> 'opened')::boolean then
    perform private.audit(v_share.user_id, 'review_opened', p_turn_id, jsonb_build_object('shareId', p_share_id, 'by', v_share.reviewer_name));
  end if;
  return v_entry;
end;
$$;

create function public.review_document(p_share_id uuid, p_evidence_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('type', v.file_type, 'base64', encode(v.file, 'base64'))
  from private.open_share(p_share_id) s
  join public.share_items i on i.share_id = s.id
  join public.evidence_records v on v.turn_id = i.turn_id and v.id = p_evidence_id and v.file is not null
  where s.with_documents;
$$;

create function public.submit_review(p_share_id uuid, p_turn_id uuid, p_outcome text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_share public.shares;
  v_entry jsonb;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_outcome is null or p_outcome not in ('attested', 'clarify', 'disputed', 'personal') then raise exception 'outcome not allowed' using errcode = '22023'; end if;
  -- Ending the share and reviewing cannot happen at the same moment.
  perform 1 from public.shares where id = p_share_id and reviewer_id = auth.uid() for update;
  v_share := private.open_share(p_share_id);
  if v_share.id is null then return jsonb_build_object('result', 'not_found'); end if;
  perform 1 from public.turns where id = p_turn_id and user_id = v_share.user_id for update;
  v_entry := private.shared_entry(v_share, p_turn_id);
  if v_entry is null then return jsonb_build_object('result', 'not_found'); end if;
  if (v_entry ->> 'withdrawn')::boolean then return jsonb_build_object('result', 'withdrawn'); end if;
  if not (v_entry ->> 'opened')::boolean then return jsonb_build_object('result', 'open_first'); end if;
  if p_outcome <> 'attested' and coalesce(length(btrim(p_note)), 0) not between 3 and 300 then return jsonb_build_object('result', 'needs_note'); end if;
  if length(btrim(p_note)) > 300 then return jsonb_build_object('result', 'needs_note'); end if;
  insert into public.reviews (user_id, share_id, turn_id, actor_id, actor_name, outcome, note)
  values (v_share.user_id, p_share_id, p_turn_id, auth.uid(), v_share.reviewer_name || ', ' || v_share.reviewer_group, p_outcome, nullif(btrim(p_note), ''));
  -- What this reviewer said last is what counts.
  if p_outcome = 'attested' then
    insert into public.evidence_records (user_id, turn_id, level, added_by) values (v_share.user_id, p_turn_id, 'shg_attested', auth.uid()) on conflict do nothing;
  else
    delete from public.evidence_records where turn_id = p_turn_id and level = 'shg_attested' and added_by = auth.uid();
  end if;
  return jsonb_build_object('result', 'reviewed');
end;
$$;

-- Attesting without having been shown the entry is no longer possible.
revoke execute on function public.attest_entry(uuid) from authenticated;

-- ---------------------------------------------------------------- one entry, with where it comes from

create or replace function public.entry_detail(p_turn_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select public.saved_entry(t.id) || jsonb_build_object(
    'said', t.input_text, 'inputKind', t.input_kind,
    'quantityMilli', (select o.quantity_milli from public.orders o where o.id = t.order_id and t.kind = 'order'),
    'listed', (select jsonb_build_object('name', c.name, 'unit', c.unit, 'pricePaise', o.list_price_paise) from public.orders o join public.catalogue_items c on c.id = o.catalogue_item_id where o.id = t.order_id and t.kind = 'order'),
    'matched', (select jsonb_build_object('rowId', r.id, 'on', to_char(r.happened_on, 'YYYY-MM-DD'), 'reference', r.reference, 'counterparty', r.counterparty, 'fileName', i.file_name)
      from public.reconciliations m join public.statement_rows r on r.id = m.row_id join public.statement_imports i on i.id = r.import_id where m.turn_id = t.id and m.voided_at is null),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('outcome', v.outcome, 'by', v.actor_name, 'note', v.note, 'at', v.at) order by v.id), '[]') from public.reviews v where v.user_id = t.user_id and v.turn_id = t.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'event', e.event, 'amountPaise', e.amount_paise, 'reason', e.reason) order by e.id), '[]')
      from public.ledger_events e where e.user_id = t.user_id and e.turn_id = t.id),
    'proofs', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'level', v.level, 'at', v.added_at, 'hasFile', v.file is not null) order by v.added_at), '[]')
      from public.evidence_records v where v.user_id = t.user_id and v.turn_id = t.id)
  )
  from public.turns t
  where t.id = p_turn_id and t.user_id = (select auth.uid()) and t.status in ('confirmed', 'reversed')
    and exists (select 1 from public.ledger_events e where e.turn_id = t.id and e.event = 'confirmed');
$$;

create function public.audit_trail(p_before bigint default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', at, 'action', action, 'mine', actor_id = user_id, 'detail', detail) order by id desc), '[]')
  from (select * from public.audit_events where user_id = (select auth.uid()) and (p_before is null or id < p_before) order by id desc limit 50) e;
$$;

-- ---------------------------------------------------------------- passports

create or replace function public.passport(p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with e as (
    select t.id, t.kind, t.customer_id, t.happened_on, t.amount_paise,
      (select coalesce(array_agg(distinct v.level), '{}') from public.evidence_records v where v.user_id = t.user_id and v.turn_id = t.id) as levels,
      (select v.outcome from public.reviews v where v.user_id = t.user_id and v.turn_id = t.id order by v.id desc limit 1) as review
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
      'shg_attested', (select count(*) from e where 'shg_attested' = any (levels))),
    -- How much of the money received has more behind it than her own word. One payment can count in several lines.
    'receivedSupport', jsonb_build_object(
      'self_reported', (select coalesce(sum(amount_paise), 0) from e where kind = 'payment' and levels = '{}'),
      'document_supported', (select coalesce(sum(amount_paise), 0) from e where kind = 'payment' and 'document_supported' = any (levels)),
      'reconciled', (select coalesce(sum(amount_paise), 0) from e where kind = 'payment' and 'reconciled' = any (levels)),
      'shg_attested', (select coalesce(sum(amount_paise), 0) from e where kind = 'payment' and 'shg_attested' = any (levels))),
    'reviews', jsonb_build_object(
      'attested', (select count(*) from e where review = 'attested'), 'clarify', (select count(*) from e where review in ('clarify', 'answered')),
      'disputed', (select count(*) from e where review = 'disputed'), 'personal', (select count(*) from e where review = 'personal'))
  );
$$;

create function public.store_passport(p_id uuid, p_payload text, p_signature text, p_key_id text, p_purpose text, p_from date, p_to date, p_expires date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_from > p_to or p_to > v_today or p_expires not between v_today + 1 and v_today + 366 then return jsonb_build_object('result', 'bad_input'); end if;
  perform pg_advisory_xact_lock(hashtextextended('passport:' || v_user::text, 0));
  if ((public.passport(p_from, p_to) -> 'reviews') ->> 'personal')::integer > 0 then return jsonb_build_object('result', 'flagged'); end if;
  insert into public.passports (id, user_id, payload, signature, key_id, purpose, period_from, period_to, expires_on)
  values (p_id, v_user, p_payload, p_signature, p_key_id, p_purpose, p_from, p_to, p_expires);
  update public.passports set superseded_by = p_id
  where user_id = v_user and id <> p_id and purpose = p_purpose and period_from = p_from and superseded_by is null and revoked_at is null;
  perform private.audit(v_user, 'passport_made', p_id, jsonb_build_object('purpose', p_purpose, 'from', p_from, 'to', p_to));
  return jsonb_build_object('result', 'stored');
end;
$$;

create function public.my_passports() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'payload', payload, 'signature', signature, 'keyId', key_id, 'purpose', purpose, 'from', to_char(period_from, 'YYYY-MM-DD'), 'to', to_char(period_to, 'YYYY-MM-DD'),
    'issuedAt', issued_at, 'expiresOn', to_char(expires_on, 'YYYY-MM-DD'), 'revokedAt', revoked_at, 'superseded', superseded_by is not null) order by issued_at desc), '[]')
  from (select * from public.passports where user_id = (select auth.uid()) order by issued_at desc limit 30) p;
$$;

create function public.revoke_passport(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  update public.passports set revoked_at = now() where id = p_id and user_id = auth.uid() and revoked_at is null;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  perform private.audit(auth.uid(), 'passport_ended', p_id);
  return jsonb_build_object('result', 'ended');
end;
$$;

-- For whoever scans the code, signed in or not. The id is the only way in, and cannot be guessed.
-- Once she ends it, or its time is over, its figures are no longer given out.
create function public.passport_check(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('state', s.state, 'issuedAt', p.issued_at, 'expiresOn', to_char(p.expires_on, 'YYYY-MM-DD'), 'revokedAt', p.revoked_at,
    'payload', case when s.state in ('active', 'superseded') then p.payload end, 'signature', p.signature, 'keyId', p.key_id)
  from public.passports p
  cross join lateral (select case when p.revoked_at is not null then 'revoked' when p.expires_on < (now() at time zone 'Asia/Kolkata')::date then 'expired'
    when p.superseded_by is not null then 'superseded' else 'active' end as state) s
  where p.id = p_id;
$$;

-- ---------------------------------------------------------------- a clean account

alter function private.reset_demo_data() rename to reset_demo_book;
create function private.reset_demo_data() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  -- The same order of locks as everywhere, so nothing that is running can block this for good.
  perform 1 from public.batches where user_id = v_user order by id for update;
  perform 1 from public.conversations where user_id = v_user order by id for update;
  perform 1 from public.turns where user_id = v_user order by id for update;
  perform 1 from public.payments where user_id = v_user order by received_at, id for update;
  perform 1 from public.orders where user_id = v_user order by id for update;
  perform set_config('sakhibiz.resetting', v_user::text, true);
  update public.passports set superseded_by = null where user_id = v_user;
  delete from public.passports where user_id = v_user;
  delete from public.reviews where user_id = v_user;
  delete from public.share_items where user_id = v_user;
  delete from public.shares where user_id = v_user;
  delete from public.reconciliations where user_id = v_user;
  delete from public.statement_rows where user_id = v_user;
  delete from public.statement_imports where user_id = v_user;
  delete from public.audit_events where user_id = v_user;
  perform private.reset_demo_book();
  perform set_config('sakhibiz.resetting', v_user::text, true);
  delete from public.catalogue_prices where user_id = v_user;
  delete from public.catalogue_items where user_id = v_user;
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
      'my_role', 'save_business', 'price_on', 'catalogue', 'save_catalogue_item', 'record_expense', 'known_rows', 'import_statement', 'statement_row', 'statement_book',
      'match_context', 'decide_row', 'remove_import', 'business_analytics', 'find_reviewer', 'create_share', 'revoke_share', 'my_shares', 'answer_review',
      'review_queue', 'review_share', 'review_entry', 'review_document', 'submit_review', 'audit_trail', 'store_passport', 'my_passports', 'revoke_passport', 'passport_check')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to authenticated', v_function);
  end loop;
end;
$$;
-- The one thing a visitor without an account can ask.
grant execute on function public.passport_check(uuid) to anon;

commit;
