# Phase 5.2: Supabase

Date: 2026-12-28. Overall: **PARTIAL**. Everything passes on Supabase's own programs run locally. **Your hosted project: BLOCKED**, because no development project was supplied.

## Three kinds of database test, kept apart

| Where | What is real | Result |
|---|---|---|
| Embedded PostgreSQL 17.12 (`npm run test:db`) | PostgreSQL | PASS, 59 of 59 |
| Local Supabase | Supabase's published PostgreSQL 17.6 image, its sign-in service (GoTrue 2.182.1) and its API (PostgREST 13.0.7). A small router of mine replaced Supabase's gateway | PASS |
| Your hosted project | Everything | **BLOCKED** |

On the local Supabase the migrations ran as `postgres`, which is not a superuser there, as in the hosted SQL editor.

## Results

| What | Status | Where |
|---|---|---|
| All three migrations run in order | PASS | Embedded and local Supabase |
| Updating a phase 2 database keeps every record | PASS | Embedded |
| Tables, policies, functions, views, guards, integer paise (`supabase/verify.sql`, 15 checks) | PASS | Local Supabase. I also broke two things on purpose, and it reported both |
| Row Level Security on every table | PASS | Both |
| Another user cannot read, confirm, correct or cancel her records | PASS | Both |
| Signed-out visitors can read nothing and call nothing | PASS | Both |
| Nobody can write to a table directly | PASS | Both |
| Confirm is all or nothing, and a failure halfway leaves nothing | PASS | Embedded |
| Eight confirmations of one card at once save one payment | PASS | Both |
| Two payments cannot use the same balance | PASS | Both |
| Parts of a paisa are refused | PASS | Local Supabase |
| History cannot be edited or deleted | PASS | Both |
| Sign-in, wrong password, session refresh | PASS | Local Supabase. Access lasted 60 seconds, so the session was renewed over 1,400 times during the browser tests |
| Deleting a user in Supabase removes their records | PASS | Both |
| Settings needed: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DEMO_EMAIL` | PASS | The sign-in page lists missing names, never values. No secret or service-role key is used |

## Found and fixed: demo reset could delete real records

`reset_demo` deleted the records of **whoever was signed in**. If the app were ever used with a real person's account, one button would have erased her ledger.

`20261228090000_demo_reset_guard.sql` now allows it only for users that you name in `private.demo_users`, which the app can neither read nor change. The reset itself is unchanged. No existing record is touched. Until you name your demo user, the reset is refused.

It cannot tell whether a *named demo user* has real records, so never keep real records there.

## What you need to do

1. Choose a **development** Supabase project. Do not use one with real records.
2. Run the migrations that it does not have yet, name your demo user, and run `supabase/verify.sql`. README, "Create the database", has each step.
3. Add a second user, fill in the four `HOSTED_` settings in `.env.local`, and run `npm run test:hosted`. It ran 8 of 8 against the local Supabase, and it refuses a project that you did not name or a user who is not a demo user.
