# Automated test report

Date: 2026-12-29, final code of the branch. Output: `reports/evidence/`.

| Command | Result |
|---|---|
| `npm ci` | PASS, in a fresh copy of the branch |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS, no warnings |
| `npm test` | PASS, 1,148 of 1,148 in 24 files. 795 of them check that each text exists in three languages |
| `npm run test:db` | PASS, 126 of 126 in 8 files, on PostgreSQL |
| `npm run test:e2e` | PASS, 145 of 145 in Chrome, phone size |
| `npm run build` | PASS |
| `npm run test:hosted` | PASS, 13 of 13, on Supabase's own programs in a container. **Not** your project |
| `npm run test:live…` | NOT TESTED, needs your keys |

The browser tests imitate Sarvam, Gemini and the sign-in service. The app, its server code and the database are the real ones. The sign-in itself was checked separately with Supabase's own sign-in program.

## Failures on the way

In this round 5 of 1,038 unit tests, 6 of 132 older browser tests and 7 of the 13 new browser tests failed at first. Some were faults of the app (D-27 to D-32 in the defect register). The others were tests that still expected the old screens or had a wrong expectation. No test was skipped or switched off. Afterwards the full set ran once more on the final code and passed.

Known failures: none.
