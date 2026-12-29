# Financial integrity report

Date: 2026-12-29. **All 30 required cases pass here**, in code tests or on a real PostgreSQL. Not yet repeated on the live site.

## Rules

- Money is a whole number of paise everywhere. There are no decimal calculations.
- The database adds up. The AI has no field for a total or a balance.
- What a customer owes is never stored. It is the order minus the parts of payments that still count.
- **Sales** are the value of orders, paid or not. **Received** is money. They are never mixed.
- **Received minus spent** is shown with the words that it is not a tax profit.
- No records is shown as "nothing was saved", not as a zero in a chart or a fall of 100 %.

## How a statement line is compared

1. An entry she already saved with the same amount and direction. Accepting links the two and adds no money.
2. Her unpaid orders. A part payment is only suggested when the name fits too.
3. A known customer, as an advance.
4. Her price list, with the price of that day.

Each suggestion shows its reasons (amount, name, day, text) and its doubts (other name, only the amount fits, more than one fits, far apart, she wrote cash). There is no percentage. **An amount alone is always only a hint. Nothing is saved without her tap,** and the database checks direction, amount and owner again.

Limits: the app cannot know what a payment was for. Names in statements are often cut or missing. Her own entries have no UPI reference, so references only find duplicates. When the price list is newer than the payment, the first listed price is used and the page says so.

## Duplicates, refunds, corrections

Each line has a fingerprint, so the same payment in a second file is recognised. Unique indexes allow one match for each line and each entry. Ten taps at once save one payment. Money given back is its own record. Taking back keeps the original with its reason and opens the statement line again.

## The 30 cases

| # | Case | Result | Test |
|---|---|---|---|
| 1 | Exact price | PASS | FIN-1: a hint, never a match by itself |
| 2 | Two services, same price | PASS | FIN-2 |
| 3 | Similar amounts | PASS | FIN-3 |
| 4 | Different dates | PASS | FIN-4 |
| 5 | Wrong direction | PASS | FIN-5 |
| 6 | Part payment | PASS | FIN-6 |
| 7 | Advance | PASS | FIN-7 |
| 8 | Several payments for one order | PASS | statements.test.ts, cases 6 to 8 |
| 9 | Same file imported twice | PASS | FIN-9 |
| 10 | Same reference twice | PASS | FIN-10 |
| 11 | Refund | PASS | statements.test.ts, case 11 |
| 12 | Reversal | PASS | statements.test.ts, reversals.test.ts |
| 13 | Price changes over time | PASS | FIN-13 |
| 14 | Cash without a bank line | PASS | statements.test.ts, case 14 |
| 15 | Transfer from family | PASS | cases 15 to 22 |
| 16 | Household | PASS | cases 15 to 22 |
| 17 | Unknown payer | PASS | FIN-17 |
| 18 | Unmatched, in | PASS | FIN-18 |
| 19 | Unmatched, out | PASS | cases 11 and 19 |
| 20 | Personal, left out | PASS | cases 15 to 22 |
| 21 | Decided later | PASS | cases 15 to 22 |
| 22 | Decision changed | PASS | cases 15 to 22 |
| 23 | Several candidates | PASS | FIN-23 |
| 24 | File that is no CSV | PASS | FIN-24 |
| 25 | Missing fields | PASS | FIN-25 |
| 26 | Wrong dates | PASS | FIN-26 |
| 27 | Zero and invalid amounts | PASS | FIN-27 |
| 28 | Paise | PASS | FIN-28 |
| 29 | Own dates | PASS | FIN-29, statements.test.ts |
| 30 | Two periods compared | PASS | FIN-30, statements.test.ts |

E2E-E also adds up sales, received and spent with its own SQL and compares them with the screen.
