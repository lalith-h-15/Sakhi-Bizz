# SakhiBiz Passport

## Every rupee shows what supports it.

SakhiBiz Passport is an evidence-first, voice-first business record system designed for home-based women entrepreneurs in Kannada, Hindi, and English. Made for GHCI 27, Human-Centered AI.

**AI understands. The database calculates. The entrepreneur decides.**

**Address:** https://sakhi-bizz.onrender.com. `/api/health?full=1` shows which commit is online and whether the database fits it.

## The problem

Many women run a tailoring, food or craft business from home and keep the figures in their head or on loose paper. Apps expect typing, English labels and accounting words. Without a record it is hard to know who still owes money, and hard to show anyone how the business is doing. This is the problem the app is designed for. No field study or pilot has been run yet, so there are no user numbers here.

## The solution

She talks the way she would tell a friend: "Fatima paid 500. Lakshmi paid 1000. Meena ordered a blouse for 800. I spent 200 on materials." The app turns that into separate entries, shows them, asks about anything unclear, and saves only after her tap.

| Talk | Check | Ask when unsure |
|---|---|---|
| ![Talk screen in Kannada](docs/screenshots/18-kannada-talk.png) | ![Five entries from one recording](docs/screenshots/05-five-events-in-one-recording.png) | ![The app asks about an unclear name](docs/screenshots/08-unclear-event-asks.png) |

| Report | Receipt and history | Passport |
|---|---|---|
| ![Report of one day](docs/screenshots/09-daily-report.png) | ![An entry with its receipt](docs/screenshots/13-entry-and-receipt.png) | ![How each entry is supported](docs/screenshots/15-business-passport.png) |

| Bank and UPI | Undecided payment | Signed passport |
|---|---|---|
| ![Suggestion with its reasons](docs/screenshots/27-statement-suggestion.png) | ![90 rupees from Shaker](docs/screenshots/28-shaker-90.png) | ![A passport that is valid](docs/screenshots/34-check-valid.png) |

The pictures come from the running app during automated tests, with invented names.

## Key features

- **Talk:** tap once to start and once to stop, or hold the button while speaking. One recording or text becomes several entries on a review list. Unclear ones ask. Nothing is saved without a tap. Typing, a form without AI and one question at a time work too.
- **What I sell:** products and services with units, groups and prices that keep their history.
- **Bank and UPI files:** she picks a CSV file, sees what is in it, and agrees. Lines are compared with her entries, orders and prices. The app shows reasons and asks. "₹90 came from SHAKER. What was it for?" stays open until she answers. The app is not connected to any bank.
- **Business:** sales, received, owed, spent, groups, items, cash and digital, trend, comparison and observations for any dates. Undecided money is shown as undecided.
- **Customers, orders, advances, refunds, taking back, receipts, history.**
- **Bill or receipt:** a photo becomes an expense after she checked it.
- **Ask my group:** she shares chosen entries with a named reviewer, who can attest, ask, disagree or flag them.
- **Business passport:** a signed summary with the parts she chose, as PDF and JSON, with a code that anyone can check. New passports include an explicit undecided-transactions count and amount excluded from confirmed totals while keeping older `sakhibiz-passport/1` signatures backward-compatible. Evidence labels distinguish **Self-reported**, **Document-supported**, **Statement matched**, and **Reviewer attested (SHG)**. Linking a payment to an order does not make it statement matched. It gives no score and promises no loan.
- **Reversal evidence transparency:** reversing a statement-matched payment releases the statement line for future reconciliation while preserving the original match as an immutable historical record (`Previously matched — now undone`).
- **Why this number?:** read-only expandable explanations on the Today dashboard powered strictly by authoritative database totals.
- **First setup:** a new account goes through welcome, business, price list and a check before the dashboard. It is done only when she confirms, with at least one item on the list.
- **Guided tour:** ten steps on the real screens, in three languages, under Business. Skip, close, continue and start again. The place in the tour is kept on the phone, not on the server.
- **Public sample:** with `DEMO_PASSWORD` set, a visitor lands on Meena Tailoring Studio without signing in and can only read. The server keeps that session; no token of the sample account reaches a browser. People sign in at `/sign-in`.
- **Sign-in:** supports existing password sign-in and a rate-limited passwordless email OTP option via Supabase Auth (requires SMTP/email auth configuration in Supabase).
- **Practice accounts** say on every page and file that the data is invented.

**Accounts:** there is no self sign-up. The owner of the database creates each account (email and password) in Supabase. A public sign-up would need working email (SMTP) for one-time codes.

**Not built:** connection to banks or UPI apps, other file types than CSV, use without internet, W3C credentials, forecasts, credit scores.

## How AI is used, and where it stops

| Step | Who does it |
|---|---|
| Speech to words, in mixed languages | Sarvam `saaras:v4` |
| Words to a list of events: who, what, how much, which day | Gemini `gemini-3.5-flash`, once more with `gemini-3.5-flash-lite` if it is busy |
| Which customer and order is meant, dates, warnings | Code in `lib/`, from her own records |
| Every sum and balance | PostgreSQL, in whole paise |
| The decision to save | She does, with a tap |

Gemini's answer has no field for a balance, a total or an id. It never sees her customer list or balances. A wrong amount from the AI is visible on the card before anything is saved.

## Architecture and technology

```
Phone (Chrome) --> Next.js server on Render --> Sarvam, Gemini
                          |
                          v
                   Supabase: sign-in, PostgreSQL with Row Level Security
```

Next.js 16, React 19, TypeScript, Supabase, Zod, pdfkit. Vitest and Playwright for tests. Details are in `docs/SAKHIBIZ_ARCHITECTURE.md`.

**Database:** `customers`, `orders`, `turns` (one row for every event, with her words), `payments` and `payment_allocations`, `cash_entries`, `refunds`, `receipts`, `evidence_records`, and `ledger_events`, which cannot be changed or deleted. What a customer owes is never stored. It is worked out from the order and the money allocated to it.

## Security and privacy

- Each account reads only its own rows. Nobody can write to a table directly. All changes go through database functions that take the user from the session.
- Keys stay on the server. The app has no service-role key.
- Phone numbers, UPI ids and long numbers are taken out before her words go to Gemini. Recordings are not stored. Logs hold no words, names, amounts or keys.
- Known limits: request limits are kept in the memory of one server, and the content policy allows inline scripts, which Next.js needs. See `reports/SECURITY_READINESS_REPORT.md`.
- On Gemini's free plan Google may use what is sent. Use invented data until that is decided.

## Testing evidence

On 2027-01-01, with this code: **1,355 unit tests** and **165 database tests** (real PostgreSQL 17) pass. Typecheck, lint and `next build` pass. The **150 browser tests** and the **2 public-sample tests** (`E2E_PUBLIC=1`) pass in Chromium, with Sarvam, Gemini and sign-in imitated (147 passed in one full run; the other 3 passed after their tests were brought up to date). **Not run:** live Sarvam/Gemini requests, hosted Supabase verification, the live site and a real Android phone. Do not treat this as field-validated or production-ready until those are done.

Start with `reports/FINAL_RELEASE_READINESS_REPORT.md` and `reports/FINAL_150_FEATURE_ACCEPTANCE_MATRIX.md`. The demo is in `reports/FINAL_JUDGE_DEMO_GUIDE.md`. Reports without `FINAL_` in `reports/`, and files in the main folder that begin with `SAKHIBIZ_` or `FINAL_`, are from earlier rounds. Their figures are older.

Installing the app adds an icon and opens it full screen. It needs the internet and has no offline mode.

## Update the version that is online

The full steps, with commands for Windows, are in `docs/GO_LIVE_STEPS.md`.

**Database first, then code.** The old code keeps working on the new database. The new code does not work on the old one.

1. In Supabase, open SQL Editor and run `supabase/status.sql`. Then run the files of `supabase/migrations` that it calls "NOT applied", each once, in order. They delete no record. If one reports an error, nothing of it was changed.
2. Start another query, paste all of `supabase/verify.sql` and run it. It only reads. All 23 lines should say PASS.
3. Put the files of this folder in the GitHub repository that Render uses. Delete `components/top-bar.tsx` and `components/use-language.ts` there if they are still present. They are no longer used.
4. Check the settings in Render, then deploy.

| Render setting | Value |
|---|---|
| Runtime | Node |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |
| Region | Singapore |

| Environment variable | Value |
|---|---|
| `NODE_VERSION` | `22.24.0` |
| `SUPABASE_URL` | Project URL from Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key from Supabase, not the secret key |
| `DEMO_EMAIL` | Email of the account that signs in with only a password |
| `DEMO_PASSWORD` | Optional. Setting it opens the public sample: anyone who opens the address sees the demo account, read-only, without signing in. The account must be listed in `private.demo_users`. Check first that it holds nothing real |
| `SARVAM_API_KEY` | API key from Sarvam |
| `GEMINI_API_KEY` | API key from Google AI Studio |
| `PASSPORT_SIGNING_KEY` | Made with `node scripts/make-signing-key.mjs`. Without it there are no signed passports |
| `PASSPORT_OLD_PUBLIC_KEYS` | Optional: earlier public keys, separated by commas |

Render sets `PORT` itself. Do not set `SAKHIBIZ_E2E_MODE`, `SARVAM_BASE_URL` or `GEMINI_BASE_URL`; they are only for tests. `/api/health` answers 503 while a setting is missing, so Render keeps the old version running.

5. Records that are already in the account stay. For tests and the demo, use a second account with an empty book: in Supabase, Authentication, Users, add a user with auto-confirm, then tap "Use another account" in the app. "Empty this demo account" in Settings deletes everything in that account and cannot be undone, so do not use it on records that matter.

Never commit keys or `.env.local`. The app does not need Supabase's secret or service-role key. If something fails, open Logs in Render. A failed service is logged with its status, such as `403` for a wrong key or `429` for a used-up limit. Recordings, words, amounts and keys are never logged.

**Going back:** redeploy the earlier code in Render and leave the database alone. Expenses, refunds and other new entries stay in the database, but the old screens do not show them.

## A new database

Run every file in `supabase/migrations` once, in the order of their names, each in a new query. Then run `supabase/verify.sql`. In Authentication, Users, add a user with auto-confirm ticked for each person, and turn off new sign-ups. The account in `DEMO_EMAIL` signs in with only a password. Others tap "Use another account" and give their email too. Each person sees only their own records.

Emptying an account is allowed only for users named as demo users:

```sql
insert into private.demo_users (user_id)
select id from auth.users where email = 'the address in DEMO_EMAIL';
```

Never name a user who keeps real records.

## How a recording with several events is saved

1. The phone records up to 30 seconds and sends the clip. If Sarvam refuses the format, the phone converts the same clip to WAV and sends it once more. If a service fails, the clip stays on the screen and "Try the same recording again" sends it again.
2. Gemini returns a list of events in a strict schema: what kind, the name, the item, the amount as heard, the day as heard. It adds nothing up and decides nothing.
3. The server looks up customers and orders in her own records, works out dates in India time, and prepares each event. Names that sound alike are never joined without asking. An expense that sounds personal asks first. Something that looks like it was saved already asks first.
4. The list is kept in `batches`, so a reload or a locked phone loses nothing. It holds no money.
5. Save sends the ids of the entries on the screen and the version of the list. `confirm_batch` checks every customer, order, amount and balance again and saves all of the chosen entries or none. Each event can be saved only once.
6. Every saved event is one row in `turns` with her own words, plus its rows for the money.

## How a single payment is saved

1. Her words, spoken or typed, have phone numbers, UPI ids and account numbers taken out, then go to `gemini-3.5-flash`. If it is busy or at its limit, `gemini-3.5-flash-lite` gets one try. Only the words are sent, never balances or customer lists.
2. The answer must match a strict schema. It holds a name, an item and an amount as heard. It has no place for a balance, an id or a decision.
3. The server looks the name up in her own records. If the customer, order or amount is missing or could mean two things, or is more than the balance, it asks one question and saves no money.
4. The database checks everything again and stores the proposal. The card shows it.
5. Confirm sends the turn id and the two balances that were on the screen, which are only compared. If they changed, nothing is saved and the card shows the new figures. `confirm_turn` locks the conversation, the turn, the advances and the order, works out the balance again, and saves everything together or not at all. One turn can only ever have one payment.

Only a tap on Confirm saves anything. Saying "yes" does not.

If a customer has exactly one unpaid order and she names no item, that order is used and shown on the card.

The money a customer still owes is never stored. It is always the order total minus the allocations of payments that were not voided.

## How a conversation works

- The database keeps what is known so far, the question and the choices. Gemini reads only the newest message and is told only the kind of question, such as "which customer".
- Tapping a choice, or answering with nothing but an amount, a known name or a known item, uses no AI request.
- A tap sends the number of the choice and which question it was under. The server looks up what that choice means. If the question has changed since, the tap is refused and the latest state is shown.
- She has one open conversation and one live card at a time. A correction ends the old card for good.
- After a reload the open question or card is still there. After 30 minutes without activity it expires.
- A full sentence about another customer starts over, and the screen says so.
- If the first Gemini model is overloaded or at its limit, the second one gets one try. There is never a third.

## How an advance works

- "Meena gave 1000 advance" is money received that belongs to no order. If she names an item, the money goes to that order.
- If a customer pays more than she owes, the app asks. The rest becomes an advance only if she picks that.
- An advance is used only when she asks for it and confirms the card. The oldest is used first.
- Using an advance is not counted as money received, because it was counted when it arrived. Today lists unused advances apart from what is owed.
- The database refuses allocations above the payment or above the order total, whatever the code does.
- `ledger_events` records when a card was proposed, corrected, cancelled, replaced, expired or confirmed, and every payment, advance saved and advance used. Rows cannot be edited or deleted. Only emptying a demo account, or deleting the user, clears them.

## How a wrong entry is taken back

- Today lists the newest entries, and History lists all of them. "This is wrong" shows what taking it back would change and asks for the reason. Nothing changes until she taps "Take it back".
- Nothing is deleted. The entry stays in the list, crossed out with its reason, and `ledger_events` keeps when and why. It no longer counts in what is owed, received or left as an advance.
- She then says the right payment, which needs its own Confirm.
- An entry can be taken back once. If the figures changed since she looked, the database refuses and shows the new ones.
- If part of an advance was used, that use has to be taken back first.
- Taking an entry back cannot be undone, but the same payment can be entered again.
- An entry that later entries depend on, such as an order with money on it, asks you to take those back first.

## Check on a real Android phone

Automated tests cannot cover these. The steps are in `docs/SAKHIBIZ_FINAL_USER_ACTION_CHECKLIST.md`. Use invented names, and never say phone numbers or bank details.

## Run it on a computer

Needs Node 22 or newer. Copy `.env.example` to `.env.local`, fill it in, then:

```
npm install
npm run dev
```

Phones allow the microphone only over HTTPS, so test on the phone with the Render address.

## Automated checks

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript |
| `npm run lint` | Oxlint |
| `npm test` | Unit tests |
| `npm run test:db` | Applies all five migrations to a real, temporary PostgreSQL 17 server and tests them, also on top of records of the version before |
| `npm run test:e2e` | Production build, then browser tests with Playwright's bundled Chromium (run `npx playwright install chromium` once first) |
| `npm run test:live` | **Real Gemini.** Sends invented sentences, some with several events, in three languages with the key from `.env.local`. It uses your daily limit, so it is never part of the other checks |
| `npm run test:live:phase6` | **Real Gemini.** Sends ten English sentences once each, and prints statuses and times |
| `npm run test:live:speech` | **Real Sarvam.** Sends the recordings that you put in `tests/live/recordings`, one paid request each. See the README there |
| `npm run test:hosted` | **Your Supabase development project.** Signs in as two users and checks access rules, lists, reports, receipts, and double and simultaneous confirmation. It refuses to start unless the demo account is empty, and empties it again at the end. Do not name the second user as a demo user |

`test:hosted` needs the four extra settings listed in `.env.example`. It refuses to start unless `HOSTED_DEV_PROJECT` names the project in `SUPABASE_URL`, so it cannot run on another project by mistake. Create the second user in Supabase, Authentication, Users.

`test:live` prints what Gemini understood, never the key. It stores nothing and does not touch the database. A failure can mean a wrong answer or that Gemini was not available, and the message says which.

To run the browser tests with an installed Chrome instead, set `PLAYWRIGHT_CHANNEL=chrome`. To run several groups at the same time, give each its own `E2E_LANE=1`, `E2E_LANE=2` and so on after building once, with the app and the stand-ins already started and `E2E_REUSE=1`.

npm downloads the PostgreSQL program as a development tool. The database and browser tests start it by themselves, and it needs no setup.

The browser tests use that real database, a fake microphone, and stand-ins for Sarvam, Gemini and Supabase sign-in. They need no keys, and they do not prove that real speech, real AI answers, your Supabase project or a real phone works.

### Safety limits

- The recorder lets the browser choose if it names none of the known formats, stops immediately if `MediaRecorder.stop()` throws, and rejects clips over 3 MiB before upload.
- `/api/transcribe` enforces the request-size limit while streaming even when `Content-Length` is omitted (chunked transfer). 
- In production, Sarvam and Gemini requests always go to their official addresses. `SARVAM_BASE_URL` and `GEMINI_BASE_URL` overrides are restricted to validated loopback origins during non-production or explicit local E2E runs (`SAKHIBIZ_E2E_MODE=1`).
- Sign-in tries are limited for each password and, on Render and Vercel, for each address. Limits are kept in memory, so they start again when the app restarts and count only one server.
