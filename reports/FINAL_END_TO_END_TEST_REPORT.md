# End-to-end test report

Date: 2026-12-29. Chrome on a computer at 360 x 640, real server, real PostgreSQL, imitated Sarvam, Gemini and sign-in. File: `tests/e2e/features.spec.ts`. All PASS. The same journeys on the live site are BLOCKED until it is deployed.

| | Journey | What was compared with the database |
|---|---|---|
| A | Onboarding, price list, new price, reload | Profile and every old price are still there |
| B | Five events in one breath, then "Meena ordered 2 blouse" without a price | 3 payments after saving, none before. ₹700 only after she tapped the listed price |
| C | UPI file, preview, consent, then the bank file | 10 lines added, 3 explained. 7 of the bank's lines recognised. Received changes only by what she called business: ₹790 |
| C2 | Unclear columns and wrong files | Nothing saved |
| D | ₹90 from Shaker | Not counted while open or unknown. Counted after "business", gone again after taking back |
| E | Dashboard | Sales, received and spent equal separate SQL sums. An empty time shows no chart |
| F | Bill with photo, then a reviewer | The reviewer sees only two shared entries, without customer names, and is shut out afterwards |
| G | Signed passport | ₹500 in the signed file equals the record. The original is valid, a changed figure fails, an ended one says so |
| H | Signed out, and another owner | 18 pages and 9 addresses closed. The other owner finds nothing |

Further journeys: one question at a time, every page in three languages at 320 to 768 px, and the earlier journeys for voice, payments, advances, refunds, taking back and failures (145 tests in all).

On Supabase's own programs the app itself was also used once without any imitation of the sign-in: wrong password refused, right one accepted, statement imported, one expense counted, signed out, and a reviewer landed on the reviewer's side.

Pictures: `docs/screenshots/`.
