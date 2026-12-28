# SakhiBiz

Voice-first order and payment ledger for home tailors. **Phase 6: a wrong entry can be taken back.** She says that a customer paid. If something is unclear, the app asks, remembers what it already knows, and shows a card. She can correct it by voice, typing or a tap. Money without an order is kept as an advance and can be used later.

Not built yet: adding customers and orders, own accounts, sign-out, new orders by voice, deliveries, memory, spoken replies and reminders.

**This is a prototype, and none of the three phases is finished.** One English sentence reached the real Gemini and one synthetic recording reached the real Sarvam. Human Kannada and Hindi speech, a real Android phone and your own Supabase project still have to be tested. The checklist below covers all three phases, and `SAKHIBIZ_FINAL_ENGINEERING_REPORT.md` says what was checked and how.

Installing the app adds an icon and opens it full screen. It needs the internet and has no offline mode.

## Put it online

1. In Supabase, open Authentication, Users, and add one demo user with auto-confirm ticked. Turn off new sign-ups.
2. Create the database, as described in the next section.
3. Upload everything from inside this folder to your private GitHub repository. If you uploaded an earlier version, delete the old `components/audio-test.tsx` there. It is no longer used.
4. In Vercel, choose Add New, Project, and import the repository. Leave the detected Next.js settings alone.
5. Add these environment variables, then deploy. If the project already exists, add the new one and redeploy.

| Name | Value |
|---|---|
| `SUPABASE_URL` | Project URL from Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key from Supabase, not the secret key |
| `DEMO_EMAIL` | Email of the demo user |
| `SARVAM_API_KEY` | API key from Sarvam |
| `GEMINI_API_KEY` | New in phase 2. API key from Google AI Studio |

6. Open the production address on your phone. Preview addresses can ask for a Vercel login.
7. Name your demo user, as described in step 5 of the next section. Then open Today and tap Reset demo data once. The invented customers appear.

Never commit keys or `.env.local`. The app does not need Supabase's secret or service-role key.

If something fails, open the project's Logs in Vercel. A failed service is logged with its status, such as `403` for a wrong key or `429` for a used-up limit. Recordings, transcripts, amounts and keys are never logged.

## Create the database

1. In Supabase, open SQL Editor and start a new query.
2. Paste all of `supabase/migrations/20261227120000_payment_journey.sql` and run it.

3. Start another new query, paste all of `supabase/migrations/20261227180000_conversations_and_advances.sql` and run it.

4. Start another new query, paste all of `supabase/migrations/20261228090000_demo_reset_guard.sql` and run it.
5. Name your demo user, with the address you put in `DEMO_EMAIL`. Without this, Reset demo data is refused.

```sql
insert into private.demo_users (user_id)
select id from auth.users where email = 'the address in DEMO_EMAIL';
```

6. Start another new query, paste all of `supabase/migrations/20261228150000_reversals.sql` and run it.
7. Paste all of `supabase/verify.sql` and run it. It only reads. All 17 lines should say PASS.

**If you already ran some of the files, run only the missing ones, in this order, then steps 5 and 7.** They change no existing record. Run the fourth file before you deploy the phase 6 code, because Today needs it. The phase 5 code keeps working on the new database.

**If you already ran only the first file for phase 2, start with the second one.** Existing customers, orders and payments stay as they are. Run the second file before you deploy the new code, because the new code needs it. The phase 2 code keeps working on the new database.

Run each file once per project. Each is one transaction, so if it reports an error, nothing was changed. Running it again stops with "already exists" and changes nothing.

To check it, open Table Editor. You should see `customers`, `aliases`, `orders`, `turns`, `payments`, `payment_allocations`, `conversations` and `ledger_events`, each with Row Level Security on.

**Going back to phase 2:** redeploy the phase 2 code and leave the database alone. Advances saved by then stay in the database, but the phase 2 screens do not show them.

**Reset demo data deletes every customer, order and payment of the signed-in user.** The database allows it only for users in `private.demo_users`. Never name a user who keeps real records, and never use a demo user for real records.

## How a payment is saved

1. Her words, spoken or typed, have phone numbers, UPI ids and account numbers taken out, then go to `gemini-3.5-flash`. Only the words are sent, never balances or customer lists.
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
- If Gemini answers that it is overloaded (503), the app tries once more. It does not retry after a timeout.

## How an advance works

- "Meena gave 1000 advance" is money received that belongs to no order. If she names an item, the money goes to that order.
- If a customer pays more than she owes, the app asks. The rest becomes an advance only if she picks that.
- An advance is used only when she asks for it and confirms the card. The oldest is used first.
- Using an advance is not counted as money received, because it was counted when it arrived. Today lists unused advances apart from what is owed.
- The database refuses allocations above the payment or above the order total, whatever the code does.
- `ledger_events` records when a card was proposed, corrected, cancelled, replaced, expired or confirmed, and every payment, advance saved and advance used. Rows cannot be edited or deleted. Only the demo reset, or deleting the user, clears them.

## How a wrong entry is taken back

- Today lists the newest 20 entries. "This is wrong" shows what taking it back would change and asks for the reason. Nothing changes until she taps "Take it back".
- Nothing is deleted. The entry stays in the list, crossed out with its reason, and `ledger_events` keeps when and why. It no longer counts in what is owed, received or left as an advance.
- She then says the right payment, which needs its own Confirm.
- An entry can be taken back once. If the figures changed since she looked, the database refuses and shows the new ones.
- If part of an advance was used, that use has to be taken back first.
- Taking an entry back cannot be undone, but the same payment can be entered again.
- The demo payments that the reset creates are not in the list.

## Check on a real Android phone

Automated tests cannot cover these. Use invented names, and never say phone numbers or bank details.

**Phase 1, still open**

- [ ] Sign in, tap the mic and allow it.
- [ ] Kannada, Hindi and English: read both samples, then say one sentence of your own. Compare names and amounts under "I heard".
- [ ] Play a recording back. It is clear.
- [ ] Keep talking past 30 seconds. It stops by itself.
- [ ] After recording, Android's green mic dot goes away.
- [ ] Block the mic in Chrome's site settings and tap the mic. It explains and offers typing.
- [ ] Turn on airplane mode and record. It says nothing was saved and offers typing.
- [ ] Install it from Chrome's menu, open it from the home screen and record once.

**Phase 2.** Tap Reset demo data on Today before you start.

- [ ] Today shows â‚¹8,100 owed and â‚¹0 received today.
- [ ] Say "Meena paid two hundred rupees for the blouse" in each language, and tap Cancel each time. The card shows Meena, â‚¹200, Blouse, owes â‚¹500, will owe â‚¹300. Today does not change.
- [ ] Say it again and tap Confirm twice, quickly. Today shows â‚¹200 received and â‚¹7,900 owed, once.
- [ ] Type "Fatima paid 1000 for the lehenga". Tap Correct, change 1000 to 100, send, and confirm. Only â‚¹100 is saved.
- [ ] Say "Lakshmi paid 500". It asks which Lakshmi. Add "Jayanagar" and send. The card shows the churidar.
- [ ] Say "Fatima paid 500". It asks which order.
- [ ] Say "Meena paid 5000". It says how much she owes and shows no card. Tap Cancel.
- [ ] Say "Meena will pay tomorrow". It politely declines.
- [ ] Open a card, turn on airplane mode and tap Confirm. It says it could not check. Turn the internet back on and tap Confirm again. It is saved once.

**Phase 3.** Tap Reset demo data on Today before you start. Try each in Kannada, Hindi and English.

- [ ] Say "Lakshmi paid five hundred". Tap Gandhi Nagar. The card shows the silk blouse and â‚¹500.
- [ ] With that card open, say "No, the other Lakshmi". The card changes to Jayanagar and the churidar, still â‚¹500.
- [ ] Say "Make it three hundred". The card shows â‚¹300. Tap Confirm. Today shows â‚¹300 received, once.
- [ ] Say "Lakshmi paid five hundred", lock the phone, open the app again. The question is still there. Tap Cancel.
- [ ] Open a card and say "yes". Nothing is saved, and it tells you to tap Confirm. Tap Cancel.
- [ ] Say "Meena gave one thousand advance" and confirm. Today shows it under unused advances, and she still owes â‚¹500.
- [ ] Say "Use Meena's advance for the blouse", then "three hundred". The card shows â‚¹300. Confirm. She owes â‚¹200, â‚¹700 of the advance is left, and money received has not changed.
- [ ] Say "Fatima paid one thousand for the blouse". It offers â‚¹900 for the blouse and â‚¹100 as advance. Nothing is saved until you pick that and confirm.

**Phase 6.** Tap Reset demo data on Today before you start.

- [ ] Pay â‚¹300 for Meena and confirm. On Today, tap "This is wrong". It shows that she will owe â‚¹500 again.
- [ ] Tap "Keep it". Nothing changes. Open it again, choose "The amount" and tap "Take it back". Today shows â‚¹0 received, and the entry is crossed out.
- [ ] Say the right amount and confirm. Both entries are in the list.

## Run it on a computer

Needs Node 22 or newer. Copy `.env.example` to `.env.local`, fill it in, then:

```
npm install
npm run dev
```

Phones allow the microphone only over HTTPS, so test on the phone with the Vercel address.

## Automated checks

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript |
| `npm run lint` | Oxlint |
| `npm test` | Unit tests |
| `npm run test:db` | Applies all four migrations to a real, temporary PostgreSQL 17 server and tests it |
| `npm run test:e2e` | Production build, then browser tests with Playwright's bundled Chromium (run `npx playwright install chromium` once first) |
| `npm run test:live` | **Real Gemini.** Sends eight invented sentences with the key from `.env.local`. It uses at least eight requests of your daily limit, so it is never part of the other checks |

| `npm run test:live:phase6` | **Real Gemini.** Sends the ten English sentences of phase 6 once each, and prints statuses and times |
| `npm run test:live:speech` | **Real Sarvam.** Sends the recordings that you put in `tests/live/recordings`, one paid request each. See the README there |
| `npm run test:hosted` | **Your Supabase development project.** Signs in as two users and checks access rules, double and simultaneous confirmation, and the reset. It saves invented payments for the demo user, takes one back, and resets the demo data at the start and the end. Do not name the second user as a demo user |

`test:hosted` needs the four extra settings listed in `.env.example`. It refuses to start unless `HOSTED_DEV_PROJECT` names the project in `SUPABASE_URL`, so it cannot run on another project by mistake. Create the second user in Supabase, Authentication, Users.

`test:live` prints what Gemini understood, never the key. It stores nothing and does not touch the database. A failure can mean a wrong answer or that Gemini was not available, and the message says which.

To run the browser tests with an installed Chrome instead, set `PLAYWRIGHT_CHANNEL=chrome`.

npm downloads the PostgreSQL program as a development tool. The database and browser tests start it by themselves, and it needs no setup.

The browser tests use that real database, a fake microphone, and stand-ins for Sarvam, Gemini and Supabase sign-in. They need no keys, and they do not prove that real speech, real AI answers, your Supabase project or a real phone works.

### Safety limits

- The recorder fails fast if the browser supports none of the accepted audio formats (`audio/webm`, `audio/mp4`, `audio/ogg`), stops immediately if `MediaRecorder.stop()` throws, and rejects clips over 3 MiB before upload.
- `/api/transcribe` enforces the request-size limit while streaming even when `Content-Length` is omitted (chunked transfer). On Vercel, the platform's serverless request-body limit also acts as an outer bound before the route runs.
- In production, Sarvam and Gemini requests always go to their official addresses. `SARVAM_BASE_URL` and `GEMINI_BASE_URL` overrides are rejected in Vercel production and restricted to validated loopback origins during non-production or explicit local E2E runs (`SAKHIBIZ_E2E_MODE=1`).
