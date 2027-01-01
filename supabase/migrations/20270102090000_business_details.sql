-- Forward migration: where the business is, how customers reach her (both optional), and "home-based
-- manufacturing" as a kind of business. Additive, one transaction, changes no record, safe to run again.
begin;

alter table public.profiles
  add column if not exists business_place text check (char_length(business_place) <= 80),
  add column if not exists business_contact text check (char_length(business_contact) <= 80);

alter table public.profiles drop constraint if exists profiles_business_type_check;
alter table public.profiles add constraint profiles_business_type_check
  check (business_type in ('tailoring', 'food', 'beauty', 'handicraft', 'shop', 'services', 'farming', 'manufacturing', 'other'));

create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ownerName', p.owner_name, 'businessName', p.business_name, 'language', p.language,
    'businessType', p.business_type, 'homeBased', p.home_based, 'entryPreference', coalesce(p.entry_preference, 'voice'),
    'practice', coalesce(p.practice, false) or d.is_demo, 'canClear', d.is_demo,
    'hasEntries', exists (select 1 from public.ledger_events where user_id = auth.uid() and event = 'confirmed')
      or exists (select 1 from public.customers where user_id = auth.uid()),
    'onboardingCompleted', p.onboarding_completed_at is not null,
    'place', p.business_place, 'contact', p.business_contact
  )
  from (select exists (select 1 from private.demo_users where user_id = auth.uid()) as is_demo) d
  left join public.profiles p on p.user_id = auth.uid();
$$;

create or replace function public.save_business(p_profile jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_complete boolean := coalesce((p_profile ->> 'onboardingCompleted')::boolean, false);
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into public.profiles as p (
    user_id, owner_name, business_name, language, business_type, home_based, entry_preference, practice, onboarding_completed_at,
    business_place, business_contact
  )
  values (
    v_user, nullif(btrim(p_profile ->> 'ownerName'), ''), nullif(btrim(p_profile ->> 'businessName'), ''), p_profile ->> 'language',
    p_profile ->> 'businessType', (p_profile ->> 'homeBased')::boolean, coalesce(p_profile ->> 'entryPreference', 'voice'),
    coalesce((p_profile ->> 'practice')::boolean, false),
    case when v_complete then now() else null end,
    nullif(btrim(p_profile ->> 'place'), ''), nullif(btrim(p_profile ->> 'contact'), '')
  )
  on conflict (user_id) do update set owner_name = excluded.owner_name, business_name = excluded.business_name, language = excluded.language,
    business_type = excluded.business_type, home_based = excluded.home_based, entry_preference = excluded.entry_preference,
    -- Made-up records can never turn into real ones later.
    practice = excluded.practice or (p.practice and exists (select 1 from public.turns where user_id = v_user)),
    -- Once onboarding is completed, preserve the timestamp on later profile edits.
    onboarding_completed_at = coalesce(p.onboarding_completed_at, excluded.onboarding_completed_at),
    -- Left out means "leave as it is". An empty text means "remove".
    business_place = case when p_profile ? 'place' then excluded.business_place else p.business_place end,
    business_contact = case when p_profile ? 'contact' then excluded.business_contact else p.business_contact end,
    updated_at = now();
  perform private.audit(v_user, 'profile_saved', null, p_profile - 'ownerName' - 'businessName' - 'place' - 'contact');
end;
$$;

commit;
