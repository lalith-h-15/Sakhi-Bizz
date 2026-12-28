# SakhiBiz Passport: what you need to do

In this order. Steps 1 to 3 take about 20 minutes. Never put a key in a chat, a screenshot or GitHub.

## 1. Before you change anything

- [ ] Download the code that is online now, or note its commit, so you can go back.
- [ ] If the keys that were pasted in a chat earlier are still in use, make new ones in Sarvam, Google AI Studio and Supabase, and delete the old ones.
- [ ] If the database holds records that matter, make a backup in Supabase first (Database, Backups). If your plan has no backup, export the eight tables as CSV in the Table Editor.

## 2. Database, GitHub and Render

Follow `GO_LIVE_STEPS.md` from top to bottom. The database comes first.

- [ ] `1-status.sql` (`supabase/status.sql`) before the change. Keep the result.
- [ ] The migration, once. Then `supabase/verify.sql`: 20 lines say PASS.
- [ ] `1-status.sql` again: the old counts and sums are the same.
- [ ] Repair branch pushed from `lalith-h-15`, without force, then merged.
- [ ] Render settings checked, deployed, `https://sakhi-bizz.onrender.com/api/health?full=1` shows `"database":"ready"`.
- [ ] "deployed" written in the thread, so that the public address can be checked.

On the free plan the app sleeps after a while, and the first visit is slow. Open it a few minutes before a demo.

## 3. An empty account for tests and the demo

Leave the records in the existing account alone.

- [ ] Supabase, Authentication, Users, Add user, auto-confirm. Do not name this user in `private.demo_users`.
- [ ] In the app: "Use another account", then email and password. It shows "Welcome to SakhiBiz" with no records.
- [ ] New sign-ups are off in Supabase.

## 4. The recording test that decides everything

I have no keys, so I could not test real speech or real AI. The full phone sheet is `reports/POCO_X6_PRO_DEVICE_TEST_REPORT.md`. Until this works on your phone, the voice fix is **not proven**.

On the POCO X6 Pro in Chrome, then in Chrome and Edge on a computer:

- [ ] Settings, "Check my microphone", Start speaking, count to three, tap again. All five lines say "Works". If one says "Does not work", send me which one.
- [ ] On Talk, in each language, say: "Fatima paid 500. Lakshmi paid 1000. Meena ordered a blouse for 800. I spent 200 on materials. Fatima paid 300."
- [ ] Five entries appear. Names and amounts are right. Save. Reports, Today shows ₹1,800 received, ₹800 orders, ₹800 owed, ₹200 spent (for one round).
- [ ] Say something unclear, such as "Laxmi paid 50" when you have a Lakshmi. It asks.
- [ ] Turn on airplane mode while it is turning your voice into words. The recording stays, and "Try the same recording again" works once you are online.
- [ ] Block the microphone in Chrome's site settings. The message explains it, in your language.
- [ ] Android's green microphone dot goes away after each recording.
- [ ] Download a receipt and a report on the phone. They open, and Kannada letters look right.
- [ ] Install the app from Chrome's menu and record once from the icon.

If the microphone check fails at "The speech service heard you", open Render, Logs. The line shows the status that Sarvam gave: 400 or 422 the audio, 401 or 403 the key, 429 the limit, 5xx their service.

## 5. Checks with real services, from a computer (optional, recommended)

Put the keys in `.env.local` on your own computer only.

- [ ] `npm run test:live` sends 14 invented sentences to the real Gemini, some with five events, in three languages. It uses your daily limit.
- [ ] `npm run test:live:speech` sends real recordings to Sarvam, one paid request each. See `tests/live/recordings/README.md`.
- [ ] `npm run test:hosted` checks access rules, lists, reports and receipts in a **development** project. It refuses to start if the demo account has records.

## 6. Decisions that are yours

- [ ] A Kannada and a Hindi speaker read the screens. The texts were written without a native speaker.
- [ ] How long her words may be kept. Now they stay with each entry until the account is deleted.
- [ ] The Gemini plan. On the free plan Google may use what is sent. Her words include names and amounts.
- [ ] Who may attest entries for an SHG. The owner of the database names them in `private.shg_attesters`. There is no screen for attesters yet.

## If you have to go back

Deploy the earlier code again in Render. Leave the database as it is.
