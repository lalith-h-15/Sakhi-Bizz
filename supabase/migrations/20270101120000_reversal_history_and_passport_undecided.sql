-- Forward migration: Reversal Evidence Transparency & Undecided Passport Summary.
-- Safe, additive, single transaction. Deletes or alters no existing records.
-- Keeps all 23 verify.sql checks passing unchanged.
begin;

-- 1. Reversal evidence transparency: preserve active 'matched' strictly for non-voided
--    reconciliations, and expose voided reconciliations as immutable 'undoneMatches'
--    so a reversed payment always shows what statement line it previously matched.
create or replace function public.entry_detail(p_turn_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select public.saved_entry(t.id) || jsonb_build_object(
    'said', t.input_text, 'inputKind', t.input_kind,
    'quantityMilli', (select o.quantity_milli from public.orders o where o.id = t.order_id and t.kind = 'order'),
    'listed', (select jsonb_build_object('name', c.name, 'unit', c.unit, 'pricePaise', o.list_price_paise) from public.orders o join public.catalogue_items c on c.id = o.catalogue_item_id where o.id = t.order_id and t.kind = 'order'),
    'matched', (select jsonb_build_object('rowId', r.id, 'on', to_char(r.happened_on, 'YYYY-MM-DD'), 'reference', r.reference, 'counterparty', r.counterparty, 'fileName', i.file_name)
      from public.reconciliations m join public.statement_rows r on r.id = m.row_id join public.statement_imports i on i.id = r.import_id where m.user_id = t.user_id and m.turn_id = t.id and m.voided_at is null),
    'undoneMatches', (select coalesce(jsonb_agg(jsonb_build_object('rowId', r.id, 'on', to_char(r.happened_on, 'YYYY-MM-DD'), 'reference', r.reference, 'counterparty', r.counterparty, 'fileName', i.file_name, 'amountPaise', m.amount_paise, 'voidedAt', m.voided_at) order by m.voided_at desc), '[]')
      from public.reconciliations m join public.statement_rows r on r.id = m.row_id join public.statement_imports i on i.id = r.import_id where m.user_id = t.user_id and m.turn_id = t.id and m.voided_at is not null),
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

-- 2. Business Passport undecided summary: explicitly surface unresolved incoming
--    statement rows (open, later, unknown) in the reporting period without adding
--    them to confirmed totals. Preserves AUD-09 personal-flag hardening.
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
      'disputed', (select count(*) from e where review = 'disputed'), 'personal', (select count(*) from e where review = 'personal')),
    'undecided', (
      select jsonb_build_object(
        'count', count(*),
        'amountPaise', coalesce(sum(r.amount_paise), 0)
      )
      from public.statement_rows r
      where r.user_id = (select auth.uid())
        and r.direction = 'in'
        and r.state in ('open', 'later', 'unknown')
        and r.happened_on between p_from and p_to
    )
  );
$$;

commit;
