# Phase 5.5: pilot readiness

Date: 2026-12-28. No pilot has taken place, and no participant has used the app. **Do not start one without your approval and each participant's consent.** The consent text needs a legal review.

## Verdict

| Kind of pilot | Status |
|---|---|
| A. **Supervised, invented customers, one participant at a time, on your phone** | Possible after the blockers below are closed |
| B. Participants use it alone for their own business | **BLOCKED.** The app is not built for it |

**Before pilot A:** hosted Supabase checked, a real phone checked, recordings in each language checked, a native speaker has read the Kannada and Hindi texts, and the Gemini question below is settled.

**Before pilot B, in addition:**

- Every person needs her own account. Today there is one shared demo user and no sign-up.
- Customers and orders cannot be added in the app. They only come from the demo data.
- A confirmed payment cannot be undone.
- There is no sign-out button.
- She cannot export or delete her own records.
- There are no planned backups.

I recommend pilot A.

## Review

| Subject | Finding |
|---|---|
| Structure | The browser shows, the server decides, the database calculates and saves. The AI only interprets words |
| Sign-in | One shared password for one user. Enough for a supervised demo only |
| Keys | Only on the server, never in the browser or the logs. No service-role key |
| **Gemini and privacy** | On the free tier, [Google's terms](https://ai.google.dev/terms) allow content to be used to improve its products and read by human reviewers, and say not to submit "sensitive, confidential, or personal information". So use **invented names only** on the free tier. Paid use is not used to improve products, but needs your approval to spend |
| **Sarvam and privacy** | [Sarvam keeps workspace data indefinitely](https://docs.sarvam.ai/api/platform/data-retention.md) until you choose a retention period. Choose "No retention" and confirm that it covers speech-to-text. The voice itself is sent, with everything that is said |
| What the AI receives | Gemini gets her sentence and the kind of open question. It never gets balances or customer lists. Numbers of nine digits or more, UPI ids and emails are removed. A phone number that is **transcribed as words** would not be |
| What is stored | Her sentences, customers and payments stay in Supabase until the demo reset or until the user is deleted. Recordings are not stored by the app. There is no automatic deletion |
| Demo and real data | The reset is now limited to named demo users (phase 5.2). The Today screen has a reset button, but no "demo" label |
| Recovering from errors | Failures say that nothing was saved, keep her words and offer typing. An unclear Confirm can be repeated safely |
| Correct and cancel | Work before Confirm. **After Confirm there is no undo in the app** |
| Traceability | Every proposal, correction, confirmation and use of an advance is recorded and cannot be edited |
| Voice-first use | Large targets, three languages, few words. But she has to **read** the card: answers are not spoken. A participant who cannot read needs the facilitator to read the card aloud. Record that as a finding |
| Hosting | A free Supabase project [is paused after about 7 days of low activity](https://supabase.com/docs/guides/platform/free-project-pausing). Open the app the day before. Read in [Vercel's terms](https://vercel.com/terms) whether the free Hobby plan allows your use. I did not confirm this |
| Indian data protection law | The consent duties of the DPDP Act are [reported to apply from May 2027](https://www.azbpartners.com/bank/indias-digital-personal-data-protection-act-phased-rollout-and-key-compliance-milestones/). Asking for consent now is right in any case. This is not legal advice |

## Guide for a session (about 20 minutes)

1. The day before: open the app, sign in, record one sentence.
2. Read the consent text aloud in her language. Answer questions. Continue only if she agrees.
3. Tap Reset demo data. Hand over the phone.
4. Explain: "These are invented customers. Tap, speak, check the card, then Confirm or Cancel. Please do not say real names or phone numbers."
5. Let her do the tasks below in her own words. Help only when she asks, and write down when you helped.
6. Ask the feedback questions.
7. Fill in the sheet. Run the query below. Then reset for the next person.

**Tasks:** (1) Meena paid 200 for the blouse. (2) Lakshmi paid 500, without saying which. (3) Fatima paid 100 for the lehenga, but the facilitator asks her to change it to 150 before confirming. (4) Meena gave 1,000 advance. (5) Start a payment and cancel it. (6) Say how much Fatima still owes, using Today.

## Consent text (draft, for owner and legal review)

> We are testing an app called SakhiBiz. It is a prototype made by [name, contact].
>
> You will speak a few sentences about **invented** customers. Please do not say real names, phone numbers or bank details.
>
> Your voice is sent to Sarvam AI, which turns it into text. The text is sent to Google Gemini. The text and the invented payments are stored in our Supabase database. [State where each is kept and for how long, after checking the settings.]
>
> We write down how well the app worked and what you tell us, without your name. We do not record you in any other way.
>
> Taking part is your choice. It costs nothing, and you can stop at any time without giving a reason. If you ask within [7] days, we delete what we wrote down about your session.
>
> [ ] I agree to take part. [ ] I agree that you may quote what I said, without my name.
>
> Session number, date, signature or witnessed spoken consent:

Only adults. Keep the signed forms apart from the session sheets.

## Feedback questions

1. What did the card tell you? (Do not help. This checks understanding.)
2. Was anything saved before you tapped Confirm? How do you know?
3. Was there a moment when the app was wrong? What did you do?
4. Would you trust it with your own accounts? Why, or why not?
5. What was hard?

## What to measure

No result exists yet. Fill these in only from real sessions.

| Measure | How |
|---|---|
| Transcription accuracy | Sentences where "I heard" had the right name, item and amount, out of all spoken |
| Customer identification | Cards with the right customer, after questions, out of all cards |
| Amount extraction | Cards with the right amount the first time, out of all cards |
| How often it asks | Questions asked, out of all sentences |
| Confirmation success | Tasks that ended with the right record, out of all tasks |
| Failed requests | "failed" in the query below, plus speech errors seen on screen |
| Time per payment | Stopwatch, from the first tap on the mic to "Saved" |
| Understanding and trust | Questions 1, 2 and 4 |
| Wrong entries prevented | Wrong cards that she corrected or cancelled, **and** wrong cards that she confirmed. The second number matters most |

Run before each reset. It only reads:

```sql
select language, input_kind, status, reason, count(*)
from public.turns
where user_id in (select user_id from private.demo_users) and input_text <> 'Demo data'
group by 1, 2, 3, 4 order by 1, 2, 3, 4;
```

## Checklist before the first session

- [ ] You approved the pilot, its cost and the consent text
- [ ] `supabase/verify.sql` shows 15 times PASS, and `npm run test:hosted` passes on the development project
- [ ] `npm run test:live` and `npm run test:live:speech` pass, with human Kannada, Hindi and mixed recordings
- [ ] README's phone checklist is complete on the phone that will be used
- [ ] A native speaker has read `lib/strings.ts` in Kannada and Hindi
- [ ] Sarvam's retention is set, and Gemini's tier and daily limit are known. One session needs about 10 to 20 Gemini requests, and a free key may allow only about 20 a day (unconfirmed)
- [ ] One rehearsal with a colleague

**Stop the pilot** if a wrong amount is saved without the participant's Confirm, if a record of someone else appears, if a real name or number was entered, or if she does not understand what Confirm does.

## If something goes wrong

| What | Do this |
|---|---|
| The new version misbehaves | In Vercel, open Deployments and promote the previous one. Leave the database alone: the earlier code works with it |
| A key may have leaked | Make a new key at Sarvam, Google or Supabase, replace it in Vercel, redeploy, then delete the old one |
| Someone else may be signed in | Change the demo user's password in Supabase and end its sessions |
| Real personal data was entered | Stop. Tell the participant. Reset the demo data. Check what Sarvam and Google keep and ask them to delete it |
| A wrong amount or balance | Do not reset. Export `turns`, `payments`, `payment_allocations` and `ledger_events` first, then look for the cause |
| A service is down | The app says that nothing was saved. Continue another day |

Write down for each incident: when, what happened, who was affected, what you did, and what changes. Decide with legal advice whom to inform.

## Remaining risks

1. Real speech in Kannada and Hindi may be understood badly. Nothing is known yet.
2. She may confirm a wrong card without reading it, and there is no undo.
3. The free tiers may be used up or paused in the middle of a session.
4. Request limits are counted per server instance, so they slow down abuse but do not stop it.
