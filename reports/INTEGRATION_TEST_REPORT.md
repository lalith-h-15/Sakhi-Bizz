# Integration tests

Date: 2026-12-28. Times are UTC unless they say otherwise.

**Status: COMPLETE WITH LIMITATIONS.** Everything that can run without your accounts passes. The hosted app with real speech and real AI is NOT TESTED, because I have no account there.

## Automated checks

Between 16:52 and 17:00, on the repair branch:

| Check | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm run lint` | PASS, 0 warnings |
| `npm test` | PASS, 536 tests in 19 files |
| `npm run test:db` | PASS, 101 tests in 6 files, real PostgreSQL 17 |
| Browser tests | PASS, 132 tests in 12 files, in several groups. One test left the sign-in page too early and failed twice. The test was corrected, then it passed 8 times in a row with its three sister tests |
| `npm run build` | PASS. 25 files go to the browser, none holds a key or a key's name |

**Earlier today, not repeated because the code did not change:** Supabase's own programs on this computer, `verify.sql` 20 of 20 and the hosted suite 12 of 12. That is not your hosted project.

## What each kind proves

In the browser tests, the pages, routes, rules and PostgreSQL are real. **The microphone, Sarvam, Gemini and Supabase sign-in are imitations.** They prove that the app handles the answers correctly. They do not prove how well real Kannada or Hindi is understood.

## Workflows

| Workflow | Local result | Hosted |
|---|---|---|
| Sign in, wrong password, sign out, session after reload | PASS (imitated sign-in) | NOT TESTED |
| Closed pages and routes without a session | PASS | `/api/turns` answers 401, pages lead to the sign-in |
| Another account's records, receipts and files | PASS, not reachable | NOT TESTED |
| New customer, order, income, expense | PASS | NOT TESTED |
| Correct before saving, take back after saving | PASS | NOT TESTED |
| Part payment, advance, using an advance, overpayment | PASS | NOT TESTED |
| Double tap, two phones, eight requests at once | PASS, saved once | NOT TESTED |
| Refund, order made smaller or cancelled | PASS | NOT TESTED |
| Voice in Kannada, Hindi and English | PASS (imitated speech) | NOT TESTED |
| Unclear speech, no network, service down, format refused | PASS (imitated) | NOT TESTED |
| Bill as photo or PDF, evidence level changes | PASS | NOT TESTED |
| Receipt as PDF with a number | PASS | NOT TESTED |
| Reports on screen, as PDF and as CSV agree | PASS | NOT TESTED |
| Import of a UPI statement | Does not exist | Does not exist |

## Financial correctness

Worked out by hand first, then compared with the screen and the database:

| Said | Received | Orders | Owed | Spent |
|---|---|---|---|---|
| Fatima 500, Lakshmi 1,000, Meena orders for 800, 200 for materials, Fatima 300 | 500 + 1,000 + 300 = **1,800** | **800** | **800** | **200** |
| Then Lakshmi is corrected to 1,100, Meena pays 300 of her 800, Laxmi pays 50, 40 for thread | 500 + 1,100 + 300 + 300 + 50 = **2,250** | **800** | 800 - 300 = **500** | 200 + 40 = **240** |
| Then the 40 is taken back | 2,250 | 800 | 500 | **200** |

The screen, the CSV file and the database gave the same figures. The AI takes part in none of these sums.

## Real records

No test touched your live database. All names and amounts in the tests are invented, and the temporary databases were deleted.

## After the deployment

1. I check the public address from here: health, closed pages, security headers, sign-in page.
2. You do the phone sheet, which covers the real speech and AI.
3. Optional: `npm run test:hosted` in a **development** project. It refuses to start if the demo account has records.
