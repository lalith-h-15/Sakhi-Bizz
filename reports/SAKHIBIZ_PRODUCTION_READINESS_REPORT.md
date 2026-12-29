# SakhiBiz Passport: production readiness

Date: 2026-12-28. Times are UTC. Words used: PASS, FAIL, BLOCKED, NOT TESTED, PARTIAL.

## A. Executive summary

**Condition:** the Passport version is online (commit `7cf4b26`) and healthy from outside. All automated tests pass. The voice repairs of today are on the branch `repair/voice-and-readiness` and are **not online yet**.

**The voice problem.** Your report was reproduced in one clear way: **whoever holds the microphone button while speaking, as in a voice message, is not recorded.** The recording began only when the finger was lifted. The Hindi text even said "press and speak". This is repaired. Three more ways to lose a recording were found and repaired: a server that is still waking up, a muted microphone, and a slow answer that was reported as "no internet".

I cannot say which of these you met. If you tested before 16:26, it was the older version, with one more fault: it sent the recording to Sarvam with a label that is not in the list of accepted types (D-01).

**What the recorder itself does is fine:** recorded human speech went through the app and was understood by a separate speech program about as well as the original.

**Not proven:** real Kannada, Hindi and English with Sarvam and Gemini in the signed-in live app, saving in your live database, and your phone.

**Final assessment: PARTIAL.** Good enough to rehearse with. Not ready to present until the 12 steps of the demo have worked once on your phone.

## B. Architecture

| Part | What it is |
|---|---|
| Frontend | Next.js 16 App Router, React 19, TypeScript. Kannada, Hindi, English. Can be installed, no offline mode |
| Backend | Routes under `app/api` on one Node server at Render. All keys are there |
| Database | Supabase PostgreSQL. Row Level Security, writes only through functions |
| Speech | `MediaRecorder` in the browser, then Sarvam `saaras:v4`, mode `codemix` |
| AI | Gemini `gemini-3.5-flash`, then `gemini-3.5-flash-lite` once. Names, items and amounts only, never sums |
| Deployment | Render, from GitHub `main` |

Details: `docs/SAKHIBIZ_ARCHITECTURE.md`.

**What state things are in**

| State | What |
|---|---|
| Works in tests | Sign-in, several events from one recording, review, saving, customers, orders, part payments, advances, expenses, refunds, taking back, history, reports, receipts, documents, passport |
| Partly there | Attestation by an SHG: the rule exists, the screen does not |
| Not there | "Matched with a statement" can never be reached, because no bank or UPI file can be imported. No registration: accounts are made in Supabase. Entries cannot be deleted, only taken back, on purpose |
| Imitated | Only in tests. The app holds no invented answers |
| Needs settings | Five settings in Render, all present. The fifth migration in Supabase, state unknown |

## C. Defect register

Found and repaired today:

| ID | Severity | Description and how to reproduce | Root cause | Resolution | Proof |
|---|---|---|---|---|---|
| D-20 | **Critical** | Hold the microphone, speak, let go. Nothing of what was said is recorded, and it starts listening afterwards | Only the finished tap was noticed | Recording starts when the finger touches. A hold ends with the finger, plus 0.3 s for the last word. A tap still needs a second tap. A scrolling finger records nothing | `voice.spec.ts`. Before: "Tap and speak" while held, nothing sent. After: all 9.5 s arrived and were understood |
| D-21 | High | First recording after a quiet time fails at once | Render puts the free server to sleep and may answer 502 for it (seen once, 15:47) | The server is woken when she starts to speak. The app waits up to 45 s and sends the same clip again, but only if the app itself had not answered | `voice.spec.ts`, `patient-fetch.test.ts` |
| D-22 | High | Microphone switched off in Android, or muted. An empty recording is sent, and any words that come back would be invented | Nothing looked at the sound | A clip without any sound is not sent. She is told to check the microphone | `voice.spec.ts` |
| D-23 | Medium | A slow answer is shown as "no internet" | Both cases had one message | Two messages | Code. No own test |
| D-24 | Medium | Nobody can see from outside which version is online, or if the migration was run | The health check knew only the settings | `/api/health?full=1` names the commit and says "ready", "old" or "unreachable" | `health.test.ts`, and against Supabase's own API program |
| D-25 | Low | No header that tells browsers to stay on HTTPS | Missing | Added | Build |
| D-26 | Low | One browser test failed now and then | The test left the page before the sign-in was finished | The test waits | 32 passes in a row |

Earlier today, D-01 to D-19, all in `docs/SAKHIBIZ_COMPLETE_PRODUCT_ENGINEERING_REPORT.md`. The critical ones: recordings with a wrong label (D-01), one busy AI model losing everything (D-02), only one payment for each recording (D-05), no way to add customers and orders (D-06). D-13, D-14 and D-15 are accepted or open.

**Files changed:** `components/use-press.ts`, `use-recorder.ts`, `talk.tsx`, `mic-check.tsx`, `lib/patient-fetch.ts`, `send-recording.ts`, `turn-client.ts`, `wav.ts`, `speech-errors.ts`, `strings.ts`, `database-state.ts`, `app/api/health/route.ts`, `app/globals.css`, `next.config.ts`, four test files, the test stand-in, and documents.

## D. Voice system

**Way of a recording:** touch, microphone, WebM/Opus clip, check for sound, own server, Sarvam, words, Gemini, list, her tap, database.

**How clear is a recording?** Measured in Chrome on this computer. Recorded speech was played into Chrome's microphone and recorded by the app. The file that the app sent was then read by PocketSphinx, a separate and rather simple speech program:

| Sound | Original file | After the app |
|---|---|---|
| A person reading a sentence | "...at leisure to consider how much there might be prickly in his power to do for" | "...sure to consider how much there might be greatly in his power to do for him" |
| Spoken numbers | "thirty three four or six ninety two" | the same words |
| The first sentence with noise | "...how much there might be greatly in his power to do for" | "...how much there might be quickly in his power to do for" |

The program makes mistakes in both, in about equal number. Nothing was cut at the start or the end. This is English and says nothing about how well Sarvam understands Kannada or Hindi.

| Subject | Result |
|---|---|
| Permission: asked, blocked, late, taken by another app, no microphone | PASS, Chrome on a computer |
| Start, stop, length, too short, stop before 30 s, ten in a row, microphone released | PASS, Chrome on a computer |
| Hold, tap, scroll, keyboard | PASS, imitated touch |
| Playing the recording | PASS. Not offered while a list is open |
| No network, slow server, refused format, busy service, empty words | PASS, imitated service |
| Reload during a recording | The recording is lost, nothing is saved. An open list stays |
| Kannada, Hindi, English with real Sarvam | **NOT TESTED** |
| Accents, noise, slow, fast and mixed speech with real Sarvam | **NOT TESTED** |
| Chrome on Android | **NOT TESTED** |
| Edge, Firefox, Safari | **NOT TESTED** |

**Possible weak point:** Sarvam is told the language of the chosen button. Someone who speaks Kannada while "English" is chosen may get poor words. Sarvam can find the language itself. I did not change this, because you asked that its settings never change silently and I cannot measure the effect. Choose the language that is spoken.

## E. Database

| Subject | Local | Live |
|---|---|---|
| Five migrations, 20 checks | PASS, on Supabase's own PostgreSQL | NOT TESTED |
| Only own records can be read, no direct writing | PASS | NOT TESTED |
| Whole paise, no double allocation, one payment for each turn | PASS | NOT TESTED |
| Eight saves at the same time, lost answers | PASS, saved once | NOT TESTED |
| A failed save leaves nothing half done | PASS | NOT TESTED |
| Upgrade of a database with your ten counts | PASS, every count and sum the same | BLOCKED: only you can run it |

Nothing in the database changed today. No production database was touched.

## F. Security

No open critical or high finding in the code. `npm audit`: 0 known problems. No key in the source or in the browser files. Closed pages and `/api/turns` refuse visitors on the live site. Repaired today: D-25.

Remaining: request limits in the memory of one server (low), inline scripts in the content policy (low), the shared password of the demo account (medium), keys that were pasted in a chat earlier (**high, if still in use**), the free Gemini plan and how long words are kept (medium, before real customers). Details: `SECURITY_READINESS_REPORT.md`.

## G. Test results

| Test category | Tests executed | Passed | Failed | Not tested |
|---|---:|---:|---:|---:|
| Types and lint (`npm run typecheck`, `npm run lint`) | 2 | 2 | 0 | 0 |
| Unit and routes (`npm test`) | 536 | 536 | 0 | 0 |
| Database (`npm run test:db`) | 101 | 101 | 0 | 0 |
| Browser, with imitated Sarvam, Gemini and sign-in (`npm run test:e2e`, in groups) | 132 | 132 | 0 | 0 |
| Build | 1 | 1 | 0 | 0 |
| `verify.sql` on Supabase's own PostgreSQL | 20 | 20 | 0 | 0 |
| Hosted suite on Supabase's own programs, earlier today, database unchanged | 12 | 12 | 0 | 0 |
| Public checks of the live site | 14 | 14 | 0 | 0 |
| Real Gemini (`npm run test:live`) | 0 | 0 | 0 | 14 |
| Real Sarvam with human voices | 0 | 0 | 0 | all |
| Signed-in live app | 0 | 0 | 0 | all |
| POCO X6 Pro | 0 | 0 | 0 | 38 |

In the first full browser run, 131 of 132 passed. The one failure is D-26. `docs/evidence/all-tests.csv` lists the tests of the earlier run, without the 21 new ones.

## H. Devices

| Kind | What | Result |
|---|---|---|
| Desktop browser | Chrome | PASS |
| Imitated phone | Chrome, 320 to 768 pixels, imitated touch | PASS |
| Physical phone | POCO X6 Pro | NOT TESTED |

## I. Demo data

**Every record in the live account that you listed looks invented.** Your counts, 4 customers, 25 other names, 5 orders, 2 entries, 2 payments, are exactly what the old "reset demo" function made:

| Customer | Order | Total | Paid |
|---|---|---|---|
| Lakshmi, Gandhi Nagar | Silk blouse | ₹1,200 | 0 |
| Lakshmi, Jayanagar | Churidar | ₹1,500 | ₹500 |
| Meena | Blouse | ₹800 | ₹300 |
| Fatima | Lehenga, Blouse | ₹4,500, ₹900 | 0 |

| Question | Answer |
|---|---|
| Where do they come from? | A database function of the earlier version, in the first two migrations. They are rows in the database, not in the app |
| Who sees them? | Only the account that used the reset. Other accounts never do |
| Do they change the figures? | Yes, in that account: ₹800 received and ₹8,100 owed before you begin. The 2 payments carry the words "Demo data", the orders carry no mark |
| Can they disturb the demo? | Yes. "Lakshmi paid 1000" asks which Lakshmi, and the totals differ from the demo sheet |
| Does the new version make such records? | No |

**What to do:** show the demo in a second account that starts empty. The demo makes its own records there. Nothing has to be deleted.

## J. Deployment

| Subject | State |
|---|---|
| Address | `https://sakhi-bizz.onrender.com` |
| Online | Commit `7cf4b26`. 11 of 12 files of the sign-in page are identical to my build of it |
| Health, HTTPS, headers, closed pages, normal and slow line, two languages | PASS |
| Repair branch | Ready as a file. **Push and deployment are PENDING**, because I have no write access that you allow |
| Migration | Not known. After the next deployment `/api/health?full=1` shows it |

## K. Outstanding issues

| # | Issue | Severity | What it needs |
|---|---|---|---|
| 1 | Is the fifth migration in the live database? | **Critical** | Run `1-status.sql`. If it says "NOT applied", follow `docs/GO_LIVE_STEPS.md`, part 1 |
| 2 | Voice repairs are not online | **Critical** | Push the branch, merge, deploy |
| 3 | Real speech is not proven | **Critical** | "Check my microphone" and the phone sheet |
| 4 | Old keys from the chat | High | New keys, if the old ones are in use |
| 5 | Limits of free Gemini. In your test, 3 of 8 requests were answered. The second model was added after that | High | Practise early in the day, know the form as a way out |
| 6 | Kannada and Hindi were not read by a native speaker, including one new message | Medium | A reader |
| 7 | No import of UPI or bank files | Medium | A decision after going live |
| 8 | Gemini plan, how long words are kept | Medium | Before real customers |
| 9 | Limits in memory, inline scripts | Low | Later |

## L. Readiness for the hackathon

| Subject | Assessment |
|---|---|
| Functional reliability | Good in tests. Signed-in live app NOT TESTED |
| Voice experience | PARTIAL. Recording proven on a computer, real speech recognition not |
| AI reliability | PARTIAL. Handling of failures proven, quality and free limit not |
| Financial correctness | PASS in tests, worked out by hand and compared |
| Database integrity | PASS locally, live NOT TESTED |
| Security | Good enough for a demo with invented data |
| Mobile usability | PARTIAL. Only an imitated phone |
| Demonstration | PARTIAL. `docs/DEMO_JOURNEY.md` has the steps and the way out. It was not yet done live |
