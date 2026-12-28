-- SakhiBiz phase 5: "Reset demo data" can only ever touch a user you have named as a demo user.
-- Until now it deleted the records of whoever was signed in.
--
-- After running this file, name your demo user once, in the SQL editor:
--
--   insert into private.demo_users (user_id)
--   select id from auth.users where email = 'the address in DEMO_EMAIL';
--
-- Never name a user who keeps real records. Existing records are not changed by this file.
begin;

-- Only the project owner can write here. The app cannot read or change it.
create table private.demo_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.demo_users enable row level security;
revoke all on private.demo_users from public, anon, authenticated;

-- The reset itself stays exactly as it was. It moves to where the app cannot call it.
alter function public.reset_demo() rename to reset_demo_data;
alter function public.reset_demo_data() set schema private;
revoke execute on function private.reset_demo_data() from public, anon, authenticated;

create function public.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if not exists (select 1 from private.demo_users where user_id = auth.uid()) then
    raise exception 'not a demo user' using errcode = '42501';
  end if;
  perform private.reset_demo_data();
end;
$$;
revoke execute on function public.reset_demo() from public, anon, authenticated;
grant execute on function public.reset_demo() to authenticated;

commit;
