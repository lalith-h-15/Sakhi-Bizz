# SakhiBiz Passport: architecture

State of 2026-12-29. File names are relative to the project folder.

## 1. Overview

```
Phone (Chrome)            Render, one Node server           Services
 microphone, screen  -->  Next.js pages and /api routes --> Sarvam  (speech to text)
                                    |                   --> Gemini  (words to a list of events)
                                    v
                          Supabase: sign-in, PostgreSQL
                          (functions, Row Level Security)
```

The phone talks only to the app's own server. It never sees a key and never talks to Sarvam, Gemini or Supabase itself.

## 2. Frontend

| Page | File | What it does |
|---|---|---|
| `/` Talk | `components/talk.tsx`, `review.tsx`, `event-form.tsx` | Record, type or fill in a form. Review, answer, correct and save |
| `/today` | `components/today.tsx` | Owed, received and spent today, orders that are due, newest entries |
| `/customers`, `/customers/[id]` | `customers.tsx`, `customer.tsx` | Search, balance, orders, entries, statement, correct the details |
| `/history`, `/history/[id]` | `history.tsx`, `entry-page.tsx` | Search, filters, detail with her words, receipt, document, take back |
| `/reports` | `reports.tsx`, `period.tsx` | Any day, week, month, year or range, back and forward |
| `/passport` | `passport.tsx`, `passport-view.tsx` | Choose what to show, sign, code, PDF, JSON, withdraw |
| `/verify` | `verify.tsx` | Open to everyone: checks signature, changes, expiry and withdrawal |
| `/products` | `products.tsx` | What she sells, prices with their days |
| `/statements`, `/statements/new`, `/statements/[id]` | `statements.tsx`, `statement-import.tsx`, `statement-row.tsx` | Bank and UPI files, undecided lines, suggestions |
| `/bill`, `/assist` | `bill.tsx`, `assist.tsx` | Expense from a photo, one question at a time |
| `/share`, `/activity`, `/more` | `share.tsx`, `activity.tsx`, `more.tsx` | Entries for a reviewer, what was done, menu |
| `/review` | `reviewer.tsx` | The reviewer's own side |
| `/settings`, `/check` | `settings.tsx`, `mic-check.tsx` | Names, language, sign-out. Microphone check step by step |

The language is kept in a cookie and in the browser, so the server writes pages and files in the same language. All texts are in `lib/words.ts`, `lib/words-passport.ts`, `lib/strings.ts` and `lib/batch-words.ts`, in three languages side by side. A unit test fails if one is missing.

## 3. Server

Pages read the database while they are made. Changes go through routes under `/api`. Each route checks the session first, then a limit per user, then the size and shape of the request, and only then does something. Errors carry a short code, never a provider's message.

| Route | Purpose |
|---|---|
| `POST /api/transcribe` | One recording to words |
| `POST /api/turns`, `/api/turns/[id]/…` | Words to events, answers, and confirm, correct, cancel or take back one entry |
| `POST /api/batch` | Everything on the review list |
| `POST /api/profile`, `/api/customers/[id]` | Names |
| `POST /api/receipts/[id]` | Receipt number and PDF |
| `GET /api/reports/download` | Report, passport, history, customer statement (PDF, CSV) |
| `POST /api/entries/[id]/document`, `GET /api/documents/[id]` | Photo or PDF of a bill |
| `GET /api/health` | For Render. With `?full=1` also the commit and whether the database fits |

## 4. Speech

`components/use-recorder.ts` records, `lib/send-recording.ts` sends, `lib/sarvam.ts` calls Sarvam.

1. Tap to start and tap to stop, or hold while speaking (`components/use-press.ts`). The server is woken up at the same moment, because the free plan puts it to sleep.
2. Ask for the microphone with noise reduction. If the phone cannot do that, ask plainly.
3. Pick the first supported format of WebM/Opus, WebM, MP4, Ogg. If the browser names none, let it choose.
4. Send the clip with its plain type (`audio/webm`, never `audio/webm;codecs=opus`).
5. If the service refuses the audio, the phone converts the same clip to 16 kHz mono WAV and sends it once more.
6. If the host answers for a server that is still waking up, wait and send the same clip again (`lib/patient-fetch.ts`). A clip without any sound is not sent: she is told that the microphone gave no sound.
7. If that fails, the clip stays on the screen, can be played, and can be sent again. Typing is always there.

## 5. AI

`lib/gemini.ts` sends only her words, after phone numbers, UPI ids and long numbers were taken out (`lib/redact.ts`). No balance, customer list or id is sent. The answer has to fit a strict schema: a list of events with names, items, amounts and days **as she said them**, and parts it did not understand. `lib/events.ts` checks it again.

`gemini-3.5-flash` is asked first. If it is overloaded, at its limit or too slow, `gemini-3.5-flash-lite` gets one try. There is no third request. If both fail, her words stay in the box and the form works without any AI.

The AI never adds up, never chooses a customer, never says what someone owes and never saves.

## 6. From events to saved entries

```
words -> events -> resolve (lib/batch.ts) -> review list -> she taps Save -> confirm_batch -> ledger
                        |                                                         |
                        +-- question: who, which order, how much, business?       +-- checks everything again,
                                                                                      all or nothing
```

A single payment by a customer she already has keeps the older, shorter way: one card with the balance before and after, corrections by voice such as "the other Lakshmi", and Confirm. Both ways end in the same tables.

Life of an entry: on the list (`batches`, no money) or shown on a card (`pending_confirmation`), then `confirmed`, then if needed `reversed`. Nothing goes back, and nothing is deleted.

## 7. Database

| Table | Content |
|---|---|
| `customers`, `aliases` | Name, note, other names that she confirmed |
| `orders` | Item, total, order date, due date, open, done or cancelled |
| `turns` | **One row for every event**, with her words, kind, amount, business date and state |
| `payments`, `payment_allocations` | Money received, and how much of it went to which order |
| `cash_entries` | Business expenses and other income |
| `refunds`, `refund_parts` | Money given back, and which payment it came from |
| `ledger_events` | What happened and when. Rows cannot be changed or deleted |
| `batches` | The open review list |
| `receipts` | One number for each payment |
| `evidence_records` | Photos, PDFs and attestations |
| `profiles` | Her name, business name and language |
| `conversations` | The open question about a single payment |
| `catalogue_items`, `catalogue_prices` | What she sells. Prices are only added, never changed |
| `statement_imports`, `statement_rows`, `reconciliations` | Files, their lines, and which line belongs to which entry |
| `shares`, `share_items`, `reviews` | What a reviewer may see, and what they said |
| `passports` | Signed passports and whether they were ended |
| `audit_events` | Who did what and when. Cannot be changed |
| `private.demo_users`, `private.reviewers` | Set only by the owner of the database |

Money is a whole number of paise (`bigint`). What a customer owes is never stored: it is the order total minus the allocations that still count.

## 8. Reports

`business_report(from, to)` works out every figure in one query over business dates in India time. The screen, PDF and CSV use that same answer, so they cannot differ. "Owes" is worked out as it was at the end of the period. Order value, received, owed and spent are always shown apart. History is read page by page along an index.

## 9. Sign-in, confirmation and evidence

**Sign-in.** The server signs in at Supabase and keeps the session in HttpOnly cookies. `proxy.ts` renews it. Every page and route then checks the signed session itself (`currentUserId` in `lib/supabase/server.ts`). The browser never holds a Supabase client.

**Confirmation.** There is no way to save without a tap. The tap sends which entries were on the screen and which version of the list, or the balance that was shown. If anything changed since then, nothing is saved and she sees the new figures.

**Evidence.** Every entry starts as self-reported. A photo or PDF of a bill makes it "document added". The app does not read what is in the document. "Attested by the SHG" needs a person named in `private.reviewers`, signed in to their own account, who opened an entry that she shared. She cannot do it herself. "Matched with a statement" is set when she links a line of an imported file. The four are shown side by side and never added up to a score.

**Signature.** The server builds the passport from the database, signs it with Ed25519 (`lib/passport-sign.ts`) and stores it. The check uses the public key, the stored state and the dates. The private key is only in the setting `PASSPORT_SIGNING_KEY`. It is not a W3C Verifiable Credential.

**Statements.** `lib/statement.ts` reads the file, `lib/matching.ts` compares by fixed rules, `decide_row` saves what she chose. Until then a line counts nowhere.

## 10. Security boundaries

| Boundary | Rule |
|---|---|
| Browser to server | Session in an HttpOnly, Secure, SameSite cookie. Strict schemas. Size limits while reading. No ids, balances or totals from the browser are trusted |
| Server to database | As the signed-in user, with the publishable key. There is no service-role key in the app |
| Tables | Row Level Security: read your own rows. Nobody can write directly |
| Functions | `security definer` with a fixed search path. The user comes from the session, never from an argument. Closed to signed-out visitors |
| Uploads | Type read from the file itself, 700 KB, always sent back as a download |
| Logs | A status or a kind of error. No words, names, amounts or keys |
| Demo account | Only accounts named by the owner of the database can be emptied |
