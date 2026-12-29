# POCO X6 Pro & Real Voice — Remaining Manual Tests

**Status:** **NOT TESTED** (physical device + real microphone only; simulated browser tests do not count).  
**Device:** POCO X6 Pro — Android ______ · HyperOS ______ · Chrome ______ · Date ______

## Before you start
1. Confirm `https://sakhi-bizz.onrender.com/api/health?full=1` shows `"database":"ready"` and `"signedPassports":true`.
2. Sign in with the **new empty synthetic test account** (tap **Use another account**). Tick **practice** during onboarding.
3. Use invented names only. Never empty the existing demo account.
4. Reference sentence: *"Fatima paid 500. Lakshmi paid 1000. Meena ordered a blouse for 800. I spent 200 on materials. Fatima paid 300."*

## Checklist

| ID | Test | Expected | Status | Notes / Screenshot |
|---|---|---|---|---|
| P-01 | Open app in Chrome | Sign-in page loads | NOT TESTED | |
| P-02 | Sign in with synthetic test account | Welcome / onboarding | NOT TESTED | |
| P-03 | Finish onboarding, tick practice | Talk page + practice banner | NOT TESTED | |
| P-06 | Record by voice (real mic) | Review list appears | NOT TESTED | |
| P-07 | **Kannada** speech recognition | Correct names & amounts | NOT TESTED | |
| P-08 | **Hindi** speech recognition | Correct names & amounts | NOT TESTED | |
| P-09 | **English** speech recognition | Correct names & amounts | NOT TESTED | |
| P-11 | Say 5-event sentence | 5 separate entries proposed | NOT TESTED | |
| P-12 | Correct one amount before saving | Updated amount shown | NOT TESTED | |
| P-13 | Save confirmed list | Saved; Today totals update | NOT TESTED | |
| P-14 | Close Chrome, reopen | All saved entries persist | NOT TESTED | |
| P-23 | Download Report PDF | Opens cleanly on phone | NOT TESTED | |
| P-24 | Generate signed passport | QR code + PDF created | NOT TESTED | |
| P-25 | Scan QR code from another phone | Shows **Valid** | NOT TESTED | |
| P-26 | Attach bill photo | Document added | NOT TESTED | |
| P-27 | Sign in as reviewer account | Blue reviewer view, only shared entries | NOT TESTED | |
| P-28 | Share 2 entries without names | Reviewer sees no customer names | NOT TESTED | |
| P-30 | Switch apps and return | Nothing lost | NOT TESTED | |
| P-31 | Block mic permission, then allow | Helpful prompt, then works | NOT TESTED | |
| P-32 | Slow mobile data | Waits and reports status | NOT TESTED | |
| P-33 | Drop connection mid-recording | Reports error; no partial save | NOT TESTED | |
| P-34 | Speak > 30 seconds | Auto-stops and processes | NOT TESTED | |
| P-35 | Double-tap Save quickly | Saved once only | NOT TESTED | |
| P-36 | Rotate phone + larger font size | Nothing clipped or broken | NOT TESTED | |
| P-37 | Install PWA to home screen | Icon launches full screen | NOT TESTED | |

*(For the complete 38-item matrix including catalogue/statement sample checks P-04/P-05/P-10/P-15–P-22/P-29/P-38, see [FINAL_POCO_X6_PRO_PHYSICAL_TEST_REPORT.md](reports/FINAL_POCO_X6_PRO_PHYSICAL_TEST_REPORT.md).)*
