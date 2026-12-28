# SakhiBiz Passport: initial audit and plan

Written 2026-12-28, before any code was changed. Input: `sakhi-bizz-ready (1).zip` (173 files). It is byte for byte the ZIP prepared for Render on the same day, and its application source is the same as `sakhibiz-phase-6.zip`. The ZIP only adds reports.

## 1. What is really there

| Area | Found in the source |
|---|---|
| App | Next.js 16.5 App Router, React 19, TypeScript. Pages `/`, `/today`, `/sign-in`. Eight API routes |
| Database | Four migrations, 8 tables, all with Row Level Security. No direct writes: everything goes through `security definer` functions that take the user from the session |
| Money | `bigint` paise everywhere. Balances are computed from records, never stored |
| Speech | `MediaRecorder` in the browser, `/api/transcribe`, Sarvam `saaras:v4` `codemix` |
| Language | Gemini `gemini-3.5-flash` with a JSON schema, checked again with Zod |
| Trust boundary | The AI has no field for a balance, a record id or a decision to save |

The database core is sound: locks, idempotent confirmation, reversals without deletion, cross-user foreign keys. It is kept and extended, not replaced.

## 2. Claims in the old reports, checked

| Claim | Class | Checked now |
|---|---|---|
| Typecheck, lint, 145 unit tests | Tested | Repeated: pass |
| 83 database tests on real PostgreSQL 17 | Tested | Repeated: pass (they need a folder that the `postgres` user can read) |
| 108 browser tests | Tested with stand-ins | Sarvam, Gemini and Supabase sign-in are imitations in `tests/e2e/fake-services.mjs`. **The Sarvam imitation accepts any file type, so it could not show D-01** |
| Hosted Supabase 11 of 11 | Reported by the owner for a development project | Cannot be repeated here (no keys) |
| Live Gemini | 3 of 8 sentences passed, 5 failed with 503, 429 or a timeout | The log is in the ZIP. This is a real reliability problem, see D-02 |
| Live Sarvam | One synthetic **WAV** file | No browser recording (WebM) was ever sent to the real service, by the reports' own account |
| Physical Android phone | Not tested | Still not tested |

Not in the code at all, although the product needs it: adding a customer, adding an order, expenses, refunds, history, reports, downloads, passport, sign-out.

## 3. Defect register

| ID | Severity | Module | Root cause | Correction | How it is verified |
|---|---|---|---|---|---|
| D-01 | Critical | `lib/sarvam.ts` | Chrome labels its recording `audio/webm;codecs=opus`. The app forwards that label unchanged as the file's content type (seen on the wire). Several public projects report that Sarvam refuses this label and that removing the codec part, or sending WAV, fixes it. The app then only says "could not read that recording" | Send the plain type. If the service still refuses, convert to 16 kHz WAV on the phone and send once more | Wire test, stand-in that refuses the label, live check by the owner |
| D-02 | Critical | `lib/gemini.ts` | One overloaded or rate-limited model means the whole recording fails for her. The owner's own live log shows 5 of 8 failing | Second model, bounded retry, and a form that needs no AI | Unit tests with 429, 503 and timeouts |
| D-03 | High | `components/talk.tsx` | A failed recording can be played but not sent again. She has to speak again | Retry button for the same recording | Browser test |
| D-04 | High | `components/use-recorder.ts` | One set of microphone settings and four formats. If they are refused, recording fails, although the phone could record | Fall back to plain settings and to the browser's own format. Separate messages for blocked, busy and missing microphone | Browser tests |
| D-05 | Critical | `lib/gemini.ts`, `lib/converse.ts` | `several_payments` is answered with "One payment at a time". Orders, expenses and refunds are "unsupported" | List of independent events, reviewed as one batch, saved together | Unit, database and browser tests |
| D-06 | Critical | database | No way to add a customer or an order. A clean account is a dead end | New functions and screens | Database and browser tests |
| D-07 | High | `reset_demo` | Reset writes invented customers and debts into the account | Reset only clears, and only for named demo users | Database tests |
| D-08 | High | `today_summary`, `payments` | A payment is always dated at the moment of confirmation. "Yesterday" is lost | Business date on every entry, in Indian time | Unit and database tests |
| D-09 | High | whole app | No history, search, reports, receipts or passport | Build from the ledger | Database, unit and browser tests |
| D-10 | Medium | `lib/client-ip.ts` | The sign-in limit per address only works on Vercel. On Render one visitor can use up the shared limit | Use the address header that Render's edge sets | Unit test |
| D-11 | Medium | `app/sign-in/page.tsx`, README | Text tells the owner to use Vercel | Neutral text and Render steps | Read |
| D-12 | Medium | sign-in | Only one shared account can sign in, and nobody can sign out | Optional email, sign-out | Browser test |
| D-13 | Medium | `rate-limit.ts` | Counters live in one server process | Correct for one Render instance. Documented | Read |
| D-14 | Low | `next.config.ts` | CSP allows inline scripts, which Next.js needs without nonces | Documented | Read |
| D-15 | Medium | `turns.input_text` | Her words are kept without a limit | Retention decision for the owner. Documented | Read |

**About D-01:** this container cannot reach Sarvam or the Render address and has no keys. That the label is sent is proven. That this is what broke the deployed app is the best explanation, not a proven fact, until one live recording succeeds.

## 4. Plan

One ledger stays the only source of truth. Every saved event is one row in `turns`, whatever its kind, so history, taking back and evidence work the same for all of them.

1. B: recording and transcription (D-01 to D-04), plus a microphone check page that shows which step fails on a real phone.
2. C: extraction of a list of events, deterministic resolver, batch review, atomic confirmation.
3. D: orders, expenses, other income, refunds, order changes, completion and cancellation, customers.
4. E, F: history, reports, PDF and CSV, receipts, evidence, passport.
5. G, H: clean account, welcome steps, new mobile interface.
6. I, J: hardening, complete test run, reports.

The existing one-payment conversation ("the other Lakshmi", "make it 300") stays for a single payment by a known customer. Everything else goes to the new review list.

One new dependency: `pdfkit`, for PDF files with correct Kannada and Hindi letters. Database changes go in one new migration. The four existing ones are not edited.
