-- Forward hardening migration for AUD-09 and AUD-10.
-- Run after 20261230090000_catalogue_statements_reviews.sql (file 6).
-- One transaction: all of it happens, or none. Deletes and modifies no existing records.
begin;

-- AUD-09: An owner's 'answered' reply must NOT clear an unresolved reviewer flag
-- (such as 'personal', 'clarify', or 'disputed') in passport() / store_passport().
-- Only a subsequent reviewer decision can change the entry's review status.
create or replace function public.passport(p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with e as (
    select t.id, t.kind, t.customer_id, t.happened_on, t.amount_paise,
      (select coalesce(array_agg(distinct v.level), '{}') from public.evidence_records v where v.user_id = t.user_id and v.turn_id = t.id) as levels,
      (select v.outcome from public.reviews v where v.user_id = t.user_id and v.turn_id = t.id and v.outcome <> 'answered' order by v.id desc limit 1) as review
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

-- AUD-10: Reject empty files and magic-byte mismatches at the database layer as well.
-- Signatures match lib/document-type.ts exactly:
--   image/jpeg:      FF D8 FF
--   image/png:       89 50 4E 47 0D 0A 1A 0A
--   application/pdf: 25 50 44 46 2D ("%PDF-")
create or replace function public.add_document(p_turn_id uuid, p_file_type text, p_file_base64 text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_bytes bytea;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform 1 from public.turns where id = p_turn_id and user_id = v_user and status = 'confirmed' and kind <> 'customer' for update;
  if not found or public.saved_entry(p_turn_id) is null then return jsonb_build_object('result', 'not_found'); end if;
  if (select count(*) from public.evidence_records where user_id = v_user and turn_id = p_turn_id and level = 'document_supported') >= 3 then
    return jsonb_build_object('result', 'too_many');
  end if;
  if p_file_type is null or p_file_type not in ('image/jpeg', 'image/png', 'application/pdf') or p_file_base64 is null then
    return jsonb_build_object('result', 'bad_file');
  end if;
  begin
    v_bytes := decode(p_file_base64, 'base64');
  exception when invalid_parameter_value then
    return jsonb_build_object('result', 'bad_file');
  end;
  if v_bytes is null or octet_length(v_bytes) not between 1 and 700000 then
    return jsonb_build_object('result', 'bad_file');
  end if;
  if not (
    (p_file_type = 'image/jpeg' and octet_length(v_bytes) >= 3 and substring(v_bytes from 1 for 3) = '\xffd8ff'::bytea)
    or (p_file_type = 'image/png' and octet_length(v_bytes) >= 8 and substring(v_bytes from 1 for 8) = '\x89504e470d0a1a0a'::bytea)
    or (p_file_type = 'application/pdf' and octet_length(v_bytes) >= 5 and substring(v_bytes from 1 for 5) = '\x255044462d'::bytea)
  ) then
    return jsonb_build_object('result', 'bad_file');
  end if;
  insert into public.evidence_records (user_id, turn_id, level, added_by, file_type, file)
  values (v_user, p_turn_id, 'document_supported', v_user, p_file_type, v_bytes);
  return jsonb_build_object('result', 'added');
end;
$$;

-- Table-level guard so even a direct privileged write cannot store a 0-byte document.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'evidence_file_not_empty' and conrelid = 'public.evidence_records'::regclass) then
    alter table public.evidence_records add constraint evidence_file_not_empty check (file is null or octet_length(file) > 0);
  end if;
end;
$$;

commit;
