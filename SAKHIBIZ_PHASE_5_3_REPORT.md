# Phase 5.3: the whole journey

Date: 2026-12-28. Overall: **PARTIAL**. All 16 scenarios pass with stand-ins for Sarvam and Gemini. The complete chain with every real service: **BLOCKED** (keys and a hosted project).

## What was real in each run

| Run | Browser and app | Database | Supabase sign-in and API | Sarvam and Gemini | Result |
|---|---|---|---|---|---|
| A. Mock services (`npm run test:e2e`) | Real Chrome, production build | Real PostgreSQL | Stand-in | Stand-in | PASS, 73 of 73 |
| B. Local Supabase | Real Chrome, production build | Supabase's PostgreSQL | Supabase's own programs | Stand-in | PASS, 43 of 43 (these scenarios, payments and conversations) |
| C. Live Gemini or Sarvam | | | | Real | 0 requests in this phase. You reported one of each earlier |
| D. Hosted Supabase | | Hosted | Hosted | | BLOCKED |
| E. Everything real | | | | | BLOCKED |

Speech is a fake microphone, and the stand-in "hears" a prepared sentence. These runs say nothing about how well real speech is understood.

## The 16 scenarios (`tests/e2e/journey.spec.ts`)

Runs A and B gave the same results. Starting point: â‚¹8,100 owed, â‚¹0 received.

| # | Scenario | Result | What was checked |
|---|---|---|---|
| 1 | Partial payment | PASS | Meena â‚¹200 of â‚¹500. Nothing changes before Confirm, then â‚¹300 is left |
| 2 | Pays the rest | PASS | "Fully paid", and she leaves the list |
| 3 | Two customers named Lakshmi | PASS | It asks which. Only the chosen one changes |
| 4 | Unclear amount | PASS | It asks how much. Nothing is saved |
| 5 | Correction | PASS | "Make it 300" gives a new card, and only â‚¹300 is saved |
| 6 | Cancel | PASS | Nothing is saved |
| 7 | Confirm tapped twice | PASS | One payment |
| 8 | The same request twice | PASS | One card. Five more copies of Confirm all answer "already saved" |
| 9 | More than is owed | PASS | It says how much she owes. No card |
| 10 | Advance | PASS | Received, listed apart, and the debt is unchanged |
| 11 | Advance used for an order | PASS | The debt falls, and money received does not change |
| 12 | Two payments for one order at once | PASS | One is saved, the other refused |
| 13 | The balance changes while the card is open | PASS | Confirm is refused, the card shows new figures, and she must confirm again |
| 14 | The AI fails (down, busy, bad answer) | PASS | No card and no payment |
| 15 | Transcription fails | PASS | No payment, and Gemini is not called |
| 16 | Another person's records | PASS | 404 for confirm, correct and cancel. Their balance is unchanged |

After a failed AI request the sentence is stored as a "failed" turn, for the history. That is not a financial record.

## Who calculates

Gemini returns a name, an item and an amount as heard. Its schema has no place for a balance. PostgreSQL works out every balance in whole paise, and does it again inside the transaction that saves.

One small limit: the comparison with the figures on the screen happens just before that transaction. If money arrives in the milliseconds between, the amount she confirmed is still saved correctly and can never exceed the balance, but the "after" figure on the card could be out of date.
