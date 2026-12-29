# Acceptance matrix: all 150 requirements

Date: 2026-12-29. Code: branch `feature/passport-150`.

**Here: 142 PASS, 8 PARTIAL, 0 FAIL. On the live site and on the phone: 0 checked, all BLOCKED** until the branch is pushed and the database files are run. The steps are in `docs/GO_LIVE_STEPS.md`.

How to read it:

- **PASS** means that it is built, connected and covered by a test that ran on 2026-12-29 on the final code, with a real PostgreSQL. It says nothing about the live site.
- **PARTIAL** means that it is built, but something outside this workspace has not been shown: the real speech or AI service, a phone, or a native speaker.
- Test names: "E2E-A" to "E2E-H" are in `tests/e2e/features.spec.ts`. "DB" is `tests/db/<name>.test.ts`. "FIN" and "SEC" are in `tests/unit/`. "case n" is in `tests/db/statements.test.ts`. Other `.spec` files are in `tests/e2e/`.
- Evidence: the console output in `reports/evidence/`, pictures in `docs/screenshots/`.

## A. Business onboarding and profile

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 1 | Onboarding and account setup | `components/welcome.tsx`, `/api/profile` | `profiles`, `save_business` | E2E-A; passport.spec: from an empty account | **PASS** | BLOCKED | The owner creates the account in Supabase. There is no public sign-up |
| 2 | Name, business name, business type | `profile-form.tsx` | `profiles.business_type` | E2E-A (row read back from the database) | **PASS** | BLOCKED |  |
| 3 | Home-based and nano businesses | `profile-form.tsx`, passport | `profiles.home_based` | E2E-A; DB passports: keeps the business details | **PASS** | BLOCKED |  |
| 4 | Kannada, Hindi, English | `language.tsx`, `lib/words*.ts` | `profiles.language` | passport.spec: the whole way in Kannada and Hindi; E2E fit x3; words.test | **PASS** | BLOCKED | Wording not yet read by native speakers, see 147 |
| 5 | Choose voice, text or assisted entry | `profile-form.tsx`, `talk.tsx`, `/assist` | `profiles.entry_preference` | E2E-A; E2E one question at a time | **PASS** | BLOCKED |  |
| 6 | Edit the profile | `/settings` | `save_business` | E2E-A; DB passports: keeps the business details | **PASS** | BLOCKED |  |

## B. Product and service catalogue

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 7 | Add products and services | `/products`, `/api/products` | `catalogue_items` | E2E-A | **PASS** | BLOCKED |  |
| 8 | Fixed prices | `/products` | `catalogue_prices` | E2E-A; DB statements: keeps every price | **PASS** | BLOCKED |  |
| 9 | Quantities and units | `lib/catalogue.ts`, `event-form.tsx` | `orders.quantity_milli`, `catalogue_items.unit` | FIN-28 price times quantity; E2E-B (2 blouses) | **PASS** | BLOCKED | Piece, kg, order, hour and others |
| 10 | Edit prices | `/products` | `save_catalogue_item` | E2E-A; DB statements | **PASS** | BLOCKED |  |
| 11 | Price history and effective dates | `/products`, details of an item | `catalogue_prices.valid_from`, rows cannot be changed | DB statements: keeps every price with its day | **PASS** | BLOCKED |  |
| 12 | Catalogue helps to recognise items | `lib/catalogue.ts`, `lib/matching.ts` | `match_context` | catalogue-analysis.test: finds what she said; E2E-B; E2E-C | **PASS** | BLOCKED |  |

## C. Voice and text recording

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 13 | Record by voice | `listen.tsx`, `use-recorder.ts`, `/api/transcribe` | `batches` | audio.spec, voice.spec, device.spec | **PARTIAL** | BLOCKED | Recording and sending pass in Chrome with a test microphone. Real Sarvam and Gemini not called: no keys here. Tests use an imitation of both. |
| 14 | Kannada, Hindi and English speech | `/api/transcribe`, Sarvam `saaras:v4` | none | audio.spec: all three languages (imitated) | **PARTIAL** | BLOCKED | Real Sarvam and Gemini not called: no keys here. Tests use an imitation of both. |
| 15 | Natural sentences | `lib/gemini.ts` | none | gemini.test; E2E-B (imitated) | **PARTIAL** | BLOCKED | Real Sarvam and Gemini not called: no keys here. Tests use an imitation of both. |
| 16 | Text entry | `talk.tsx`, `/api/turns`, `/api/batch` | `batches` | scenarios.spec H; passport.spec: form without any AI | **PASS** | BLOCKED |  |
| 17 | Several events in one recording | `lib/gemini.ts`, `review.tsx` | `batches.items` | E2E-B (5 events); DB book: ten events | **PARTIAL** | BLOCKED | Saving many events passes. Splitting by the real AI is not tested |
| 18 | Customer, amount, item, date, type, payment details | `lib/events.ts`, `lib/resolve.ts` | `turns` | E2E-B; gemini.test | **PARTIAL** | BLOCKED | The fields are checked and saved. Accuracy of the real AI is not measured |
| 19 | Find unclear names, amounts, dates | `lib/resolve.ts`, `lib/batch.ts` | `conversations`, `aliases` | scenarios.spec C, D; DB book: asks before a similar name | **PASS** | BLOCKED | This is code, not AI |
| 20 | Show what was understood | `review.tsx` | `batches` | E2E-B; passport.spec | **PASS** | BLOCKED |  |
| 21 | Save only after her yes | `review.tsx`, `/api/batch` | `confirm_batch` | payment.spec: a card alone saves nothing; security.spec | **PASS** | BLOCKED |  |
| 22 | Low bandwidth | `use-recorder.ts`, `talk.tsx` | none | device.spec: slow connection, connection drops; voice.spec: sleeping server | **PASS** | BLOCKED | Slow network was simulated on a computer |
| 23 | Assisted workflow | `/assist` | `batches` | E2E one question at a time | **PASS** | BLOCKED |  |

## D. Records

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 24 | Customers | `/customers` | `customers` | passport.spec; DB book | **PASS** | BLOCKED |  |
| 25 | Other names and spellings | `lib/resolve.ts` | `aliases` | DB book: similar name; resolve tests | **PASS** | BLOCKED |  |
| 26 | Orders | `customer.tsx` | `orders` | passport.spec: an order moves from new to finished | **PASS** | BLOCKED |  |
| 27 | Sales | `review.tsx`, `statement-row.tsx` | `orders`, `payments` | E2E-B; matching.test: a sale becomes an order and its payment | **PASS** | BLOCKED |  |
| 28 | Payments | `confirm-card.tsx` | `payments` | journey.spec 1 to 7; DB payments | **PASS** | BLOCKED |  |
| 29 | Part payments | same | `payment_allocations` | DB payments: saves a partial payment | **PASS** | BLOCKED |  |
| 30 | Advances | same | `unused_advances` | journey.spec 10, 11; DB conversations | **PASS** | BLOCKED |  |
| 31 | What is still owed | `/customers`, `/today` | `order_balances` (always worked out) | DB payments; DB book | **PASS** | BLOCKED |  |
| 32 | Business expenses | `review.tsx`, `/bill` | `cash_entries` | E2E-E, E2E-F; DB statements: expense and document together | **PASS** | BLOCKED |  |
| 33 | Cash | `event-form.tsx` | `turns.method` | DB statements (case 14); passport-sign.test: counts cash | **PASS** | BLOCKED |  |
| 34 | UPI and digital payments | `event-form.tsx`, `statement-row.tsx` | `turns.method`, `statement_rows.reference` | DB statements; E2E-C | **PASS** | BLOCKED |  |
| 35 | Money given back | `review.tsx` | `refunds`, `refund_parts` | DB book: refund; passport.spec | **PASS** | BLOCKED |  |
| 36 | Take back and correct | `entries.tsx` | `reverse_turn`, `ledger_events` | reversal.spec; DB reversals | **PASS** | BLOCKED |  |
| 37 | Full history | `/history` | `turns` | passport.spec; DB book: searches, filters, pages | **PASS** | BLOCKED |  |
| 38 | Records stay after closing the app | database | all tables | E2E-A reload; E2E-H signs out and in; device.spec: stays signed in | **PASS** | BLOCKED |  |

## E. Bank and UPI statement import

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 39 | Bank statement as CSV | `/statements/new`, `/api/statements` | `statement_imports` | E2E-C (bank file); statement.test | **PASS** | BLOCKED | CSV only, up to 2,000 lines and 1 MB. No PDF or Excel. Real files of banks were not available to test |
| 40 | UPI history as CSV | same | same | E2E-C (UPI file) | **PASS** | BLOCKED | Same limit |
| 41 | Check columns, amounts, dates | `lib/statement.ts` | none | FIN-24 to FIN-27; E2E-C2; SEC-10 | **PASS** | BLOCKED |  |
| 42 | Bring dates, amounts, text into one form | `lib/statement.ts` | `statement_rows` | FIN-26, FIN-28; statement.test: UTF-16, separators | **PASS** | BLOCKED |  |
| 43 | In and out | `lib/statement.ts` | `statement_rows.direction` | FIN-25; E2E-C | **PASS** | BLOCKED | Asks when the file does not say it |
| 44 | Payer and receiver | `lib/statement.ts` | `statement_rows.counterparty` | statement.test: finds the name | **PASS** | BLOCKED | Empty when the file has none |
| 45 | Keep references and descriptions | `lib/statement.ts` | `statement_rows.reference, description` | DB statements: keeps the reference; statement.test SEC | **PASS** | BLOCKED | Phone and account numbers are hidden before saving |
| 46 | Find duplicates | `lib/statement.ts` | unique fingerprint | FIN-9, FIN-10; DB statements: two imports at the same moment | **PASS** | BLOCKED |  |
| 47 | Import history and source | `/statements`, Added files | `statement_imports` | DB statements; E2E-C | **PASS** | BLOCKED |  |
| 48 | Her consent to the file | `statement-import.tsx` | `import_statement(p_agreed)` | record-routes.test: only with her consent; DB statements | **PASS** | BLOCKED |  |

## F. Matching

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 49 | Compare with saved records | `lib/matching.ts`, `/statements/[id]` | `match_context` | FIN-1; E2E-C | **PASS** | BLOCKED |  |
| 50 | Compare with the price list | `lib/matching.ts` | `match_context` | matching.test; E2E-C (Zip repair) | **PASS** | BLOCKED |  |
| 51 | Price as one sign among several | `lib/matching.ts` | same | FIN-1: only a hint, and says so | **PASS** | BLOCKED |  |
| 52 | Date | `lib/matching.ts` | same | FIN-4 | **PASS** | BLOCKED |  |
| 53 | Customer and payer | `lib/matching.ts` | same | matching.test: name, amount and day; another name | **PASS** | BLOCKED |  |
| 54 | Reference and description | `lib/matching.ts` | same | matching.test: text names it; E2E-C | **PASS** | BLOCKED | The reference finds duplicates. Her own entries hold no UPI reference to compare with |
| 55 | In or out | `lib/matching.ts` | `decide_row` checks it again | FIN-5; DB statements case 5 | **PASS** | BLOCKED |  |
| 56 | Several candidates | `statement-row.tsx` | same | FIN-2, FIN-23; E2E-C | **PASS** | BLOCKED |  |
| 57 | Understandable strength and reasons | `statement-row.tsx` | none | matching.test; E2E-C (reasons on the screen) | **PASS** | BLOCKED | Words and reasons, no percentage |
| 58 | Accept or refuse | `statement-row.tsx` | `decide_row`, `audit_events` | E2E-C; DB statements: rejected suggestion | **PASS** | BLOCKED |  |
| 59 | Keep what does not match | `/statements` | `statement_rows.state` | E2E-D; FIN-18, 19 | **PASS** | BLOCKED |  |
| 60 | Part payments | `lib/row-choice.ts` | `payment_allocations` | FIN-6; E2E-C (Meena 200 of 800) | **PASS** | BLOCKED |  |
| 61 | Advances | `lib/row-choice.ts` | `unused_advances` | FIN-7; DB statements | **PASS** | BLOCKED |  |
| 62 | Refunds and reversals | `lib/row-choice.ts` | `refunds`, `free_statement_row` | FIN-11, 12; DB statements | **PASS** | BLOCKED |  |
| 63 | No double matching | `decide_row` | unique indexes on both sides | DB statements: ten taps; links once | **PASS** | BLOCKED |  |
| 64 | Price of the day | `price_on` | `catalogue_prices` | FIN-13; DB statements | **PASS** | BLOCKED | If the list is newer than the payment, the first price is shown with a warning |
| 65 | Trail of every decision | `/statements/[id]`, `/activity` | `audit_events`, `reconciliations` | DB statements: every decision can be changed | **PASS** | BLOCKED |  |

## G. Undecided payments

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 66 | Own list | `/statements` | `statement_book` | E2E-C, E2E-D | **PASS** | BLOCKED |  |
| 67 | One at a time | `/statements/[id]` | `statement_row` | E2E-D | **PASS** | BLOCKED |  |
| 68 | Amount, date, person, reference, text | `statement-row.tsx` | `statement_rows` | E2E-D | **PASS** | BLOCKED |  |
| 69 | Ask what it was | `statement-row.tsx` | none | E2E-D (“₹90 came from SHAKER. What was it for?”) | **PASS** | BLOCKED |  |
| 70 | Business | `statement-row.tsx` | `decide_row` | E2E-D; DB statements 15 to 22 | **PASS** | BLOCKED |  |
| 71 | Personal | same | same | E2E-C; DB statements | **PASS** | BLOCKED |  |
| 72 | Household | same | same | E2E-C; DB statements | **PASS** | BLOCKED |  |
| 73 | Unknown | same | same | E2E-D; DB statements | **PASS** | BLOCKED |  |
| 74 | Business ones enter the records | same | `post_direct` | DB statements; E2E-C | **PASS** | BLOCKED |  |
| 75 | Leave out what does not count | same | `state = excluded` | DB statements case 20 | **PASS** | BLOCKED |  |
| 76 | Later | same | `state = later` | E2E-D; case 21 | **PASS** | BLOCKED |  |
| 77 | Never forced | same | none | E2E-D; FIN-1 | **PASS** | BLOCKED |  |
| 78 | Open ones stay visible | `/statements`, `/reports` | `statement_book` | E2E-D; E2E-E | **PASS** | BLOCKED |  |
| 79 | Reports follow the decision | `/reports` | `business_report` | DB statements: nothing until she says; E2E-D | **PASS** | BLOCKED |  |

## H. Dashboard

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 80 | Overview | `/reports` | `business_report`, `business_analytics` | E2E-E | **PASS** | BLOCKED |  |
| 81 | Sales | `/reports` | `business_analytics` | E2E-E (own SQL sum); case 29 | **PASS** | BLOCKED | Value of orders, paid or not |
| 82 | Money received | `/reports` | `business_report` | E2E-E (own SQL sum) | **PASS** | BLOCKED |  |
| 83 | Owed by customers | `/reports` | `business_report` | E2E-E; DB book | **PASS** | BLOCKED |  |
| 84 | Expenses | `/reports` | `business_report` | E2E-E (own SQL sum) | **PASS** | BLOCKED |  |
| 85 | Received minus spent, clearly named | `analysis.tsx`, `lib/analysis.ts` | `business_report` | case 29; E2E-E | **PASS** | BLOCKED | It says that this is not profit |
| 86 | Day | `period.tsx` | `business_report` | passport.spec; reports tests | **PASS** | BLOCKED |  |
| 87 | Week | `period.tsx` | same | same | **PASS** | BLOCKED |  |
| 88 | Month | `period.tsx` | same | same | **PASS** | BLOCKED |  |
| 89 | Year | `period.tsx` | same | passport.spec | **PASS** | BLOCKED |  |
| 90 | Own dates | `period.tsx` | same | FIN-29; E2E-E | **PASS** | BLOCKED |  |
| 91 | By group | `analysis.tsx`, `lib/analysis.ts` | `business_analytics.categories` | E2E-E; case 29 | **PASS** | BLOCKED |  |
| 92 | By product | `analysis.tsx`, `lib/analysis.ts` | `business_analytics.items` | case 29 | **PASS** | BLOCKED |  |
| 93 | By service | `analysis.tsx`, `lib/analysis.ts` | same | E2E-E; case 29 | **PASS** | BLOCKED |  |
| 94 | Quantity | `analysis.tsx`, `lib/analysis.ts` | `orders.quantity_milli` | case 29 | **PASS** | BLOCKED |  |
| 95 | Average order | `analysis.tsx`, `lib/analysis.ts` | `averagePaise` | case 29 | **PASS** | BLOCKED | Empty, not zero, without orders |
| 96 | Cash and digital | `analysis.tsx`, `lib/analysis.ts` | `methods` | case 29 | **PASS** | BLOCKED | “Not said” is shown as its own part |
| 97 | Trend | `trend.tsx` | `trend` | E2E-E | **PASS** | BLOCKED | With a table view |
| 98 | Growing | `analysis.tsx`, `lib/analysis.ts` | two periods | FIN-30 | **PASS** | BLOCKED |  |
| 99 | Falling | `analysis.tsx`, `lib/analysis.ts` | two periods | FIN-30: shows what stopped | **PASS** | BLOCKED |  |
| 100 | Compare periods | `analysis.tsx`, `lib/analysis.ts` | two periods | FIN-30; catalogue-analysis.test | **PASS** | BLOCKED | No percentage when there was nothing before |
| 101 | Insights | `analysis.tsx`, `lib/analysis.ts` | none | catalogue-analysis.test: carry the numbers | **PASS** | BLOCKED | Fixed rules, no AI |
| 102 | What she can do | `analysis.tsx`, `lib/analysis.ts` | none | catalogue-analysis.test: point to undecided money | **PASS** | BLOCKED |  |
| 103 | Rests on evidence | `analysis.tsx`, `lib/analysis.ts` | none | same: say nothing from one order | **PASS** | BLOCKED |  |
| 104 | Undecided number and amount | `/reports` | `bank` | E2E-E; catalogue-analysis.test | **PASS** | BLOCKED |  |

## I. Receipts and evidence

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 105 | Upload a bill | `/bill`, entry page | `evidence_records` | E2E-F; passport.spec: photo of a bill | **PASS** | BLOCKED | Photo or PDF, up to 700 KB after shrinking |
| 106 | Read the bill | `/api/bill`, Gemini | none | record-routes.test: invents nothing; E2E-F (imitated) | **PARTIAL** | BLOCKED | Real Sarvam and Gemini not called: no keys here. Tests use an imitation of both. |
| 107 | Documents at entries | `entry-page.tsx` | `add_document` | passport.spec; DB book | **PASS** | BLOCKED |  |
| 108 | Source of every record | `entry-page.tsx` | `turns.input_kind`, `reconciliations` | DB statements (inputKind statement) | **PASS** | BLOCKED |  |
| 109 | Four kinds of support | `passport.tsx`, `entry-page.tsx` | `entry_detail.evidence` | passport.spec; DB statements, DB passports | **PASS** | BLOCKED | Never added up to one score |
| 110 | Claims lead to evidence | `entry-page.tsx` | `evidence_records`, `reconciliations` | DB statements; E2E-C | **PASS** | BLOCKED |  |
| 111 | Evidence and changes are kept | `/activity` | `audit_events`, `ledger_events` cannot be changed | DB passports: writes down who did what | **PASS** | BLOCKED |  |
| 112 | Own words apart from outside support | `passport-view.tsx` | `passport` | E2E-G; passport.spec | **PASS** | BLOCKED |  |

## J. Business Passport

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 113 | Structured passport | `/passport`, `lib/passport-sign.ts` | `passports` | E2E-G | **PASS** | BLOCKED |  |
| 114 | Profile | same | `profiles` | E2E-G | **PASS** | BLOCKED |  |
| 115 | Activity | same | `business_analytics` | E2E-G | **PASS** | BLOCKED |  |
| 116 | Money | same | `business_report` | E2E-G (₹500 equals the record) | **PASS** | BLOCKED |  |
| 117 | Origin and support | `passport-view.tsx` | `passport` | E2E-G | **PASS** | BLOCKED |  |
| 118 | PDF | `/api/passports/[id]` | none | passport-sign.test: PDF in 3 languages; E2E-G | **PASS** | BLOCKED |  |
| 119 | JSON | same | none | E2E-G | **PASS** | BLOCKED |  |
| 120 | Digital signature | `lib/passport-sign.ts` (Ed25519) | `passports.signature` | passport-sign.test; SEC-8 | **PASS** | BLOCKED | Not a W3C Verifiable Credential |
| 121 | QR check | `/verify`, `/api/verify` | `passport_check` | E2E-G (valid, changed, ended); SEC-8, SEC-9 | **PASS** | BLOCKED | The code opens a real check of signature and state |
| 122 | Portable | JSON inside the PDF | none | passport-sign.test: signed file inside | **PASS** | BLOCKED |  |
| 123 | She chooses what is shown | `passport.tsx` | none | SEC-6; E2E-G (hidden parts are named) | **PASS** | BLOCKED |  |
| 124 | For a purpose | `passport.tsx` | `passports.purpose` | E2E-G | **PASS** | BLOCKED |  |

## K. Group reviewer

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 125 | Own pages | `/review`, `reviewer.tsx` | `private.reviewers` | E2E-F | **PASS** | BLOCKED |  |
| 126 | She decides what is shared | `/share` | `shares`, `share_items` | E2E-F; DB passports: sees only what was shared | **PASS** | BLOCKED |  |
| 127 | Look at claims and evidence | `/review/[id]` | `review_entry`, `review_document` | E2E-F; DB passports | **PASS** | BLOCKED |  |
| 128 | Attest only what was opened | `reviewer.tsx` | `submit_review` | DB passports: can attest only what they opened | **PASS** | BLOCKED |  |
| 129 | Ask or disagree | `reviewer.tsx` | `reviews.outcome` | E2E-F | **PASS** | BLOCKED |  |
| 130 | Flag as personal | `reviewer.tsx` | `reviews.outcome` | E2E-F; DB passports: flagged as personal | **PASS** | BLOCKED |  |
| 131 | Personal money never reaches them | `/share` | `create_share` | DB passports: only confirmed entries | **PASS** | BLOCKED |  |
| 132 | Name of the reviewer | `share.tsx` | `reviews` | E2E-F | **PASS** | BLOCKED |  |
| 133 | History of reviews | `share.tsx` | `reviews` cannot be changed | E2E-F; DB passports | **PASS** | BLOCKED |  |
| 134 | Support follows the result | `entry-page.tsx` | `entry_detail.evidence` | DB passports: the last word counts | **PASS** | BLOCKED |  |

## L. Privacy and security

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 135 | Her information is hers | all pages | Row Level Security on 25 tables | E2E-H; verify.sql 2 to 5 | **PASS** | BLOCKED |  |
| 136 | Personal apart from business | `/statements` | `statement_rows.state` | passport.spec: personal expense; case 15, 16 | **PASS** | BLOCKED |  |
| 137 | Consent for files and sharing | import, bill, share, passport | `p_agreed` | record-routes.test; SEC-7 | **PASS** | BLOCKED |  |
| 138 | Choose what to show | `share.tsx`, `passport.tsx` | `shares.with_names, with_documents` | SEC-6; DB passports | **PASS** | BLOCKED |  |
| 139 | Sign-in | `lib/supabase/server.ts`, `proxy.ts` | Supabase Auth | hosted suite 13 of 13 and the app itself on Supabase's own programs; reliability.spec: forged session | **PASS** | BLOCKED | Not on the live project |
| 140 | Reviewer role | `app/(owner)/layout.tsx` | `my_role`, `private.reviewers` | SEC-2; DB passports; E2E-F | **PASS** | BLOCKED |  |
| 141 | Traceable changes | `/activity` | `audit_events`, `ledger_events` | DB passports; DB conversations: nobody can change | **PASS** | BLOCKED |  |
| 142 | Safe correction | `entries.tsx` | `reverse_turn` | reversal.spec; DB reversals | **PASS** | BLOCKED |  |
| 143 | Nothing private is forced out | `passport.tsx`, `/share` | `passport` | SEC-6; case 15, 16 | **PASS** | BLOCKED |  |

## M. Platform

| # | Requirement | Screen and code | Database | Tests | Status here | Live and phone | Note |
|---|---|---|---|---|---|---|---|
| 144 | Installable app | `app/manifest.ts` | none | reliability.spec: Chrome finds no problem; device.spec | **PARTIAL** | BLOCKED | Not installed on a phone yet |
| 145 | Phone first | `app/globals.css` | none | fit tests at 320, 360, 412 and 768 px, three languages | **PASS** | BLOCKED | Desktop Chrome at phone size, not a phone |
| 146 | Text when voice fails | `listen.tsx` | none | scenarios.spec H; audio.spec | **PASS** | BLOCKED |  |
| 147 | Simple words, accessible | `lib/words*.ts` | none | device.spec: keyboard, 48 px; passport.spec: every field has a name | **PARTIAL** | BLOCKED | Kannada and Hindi not read by a native speaker. No test with users |
| 148 | Clear confirmation | `review.tsx`, `confirm-card.tsx` | none | payment.spec; scenarios.spec | **PASS** | BLOCKED |  |
| 149 | Two separate sides | `app/(owner)`, `app/review` | `my_role` | E2E-F, E2E-H | **PASS** | BLOCKED |  |
| 150 | Practice data that cannot be mistaken | `practice.tsx`, `/samples` | `profiles.practice` | E2E-A, E2E-G; DB passports: practice records can never become real | **PASS** | BLOCKED | Banner, file names, PDF and signed file all say it |

