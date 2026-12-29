# Defect register

Date: 2026-12-29. Open defects in the code: none known. Not yet confirmed on the live site or a phone.

## This round

| ID | Severity | How to see it | Cause | Repair | Test | Status |
|---|---|---|---|---|---|---|
| D-27 | High, privacy | Import a line whose name part holds a phone or account number | Only the description was masked, not the name taken from it | Both are masked | statement.test.ts SEC | FIXED here |
| D-28 | Medium | Write a price list today, import last week's file: no price is ever suggested | Only prices valid on the day of the payment were compared | The first listed price is offered with the note that it is from a later day | FIN-13 in matching.test.ts and statements.test.ts | FIXED here |
| D-29 | Medium | Accept a suggestion: the page changes without any answer | The page was rebuilt when the state changed, and lost its message | The page keeps its message | E2E-C | FIXED here |
| D-30 | Medium | The summary without a signature could be downloaded without her agreement | Lost while the page was rebuilt | The box is back, and the button waits for it | passport.spec: photo of a bill | FIXED here |
| D-31 | Low | Back links and customer names were lower than a finger needs | No height for plain links | At least 44 px | E2E fit tests | FIXED here |
| D-32 | Low | "Reference" broken into five lines beside a long file name; "Group review" unreadable on blue; "1 payments" | Style and wording | Corrected | Looked at in pictures | FIXED here |

None of these six was ever online. They were found in new code before the release.

## Earlier, waiting for the same deployment

D-20 to D-26 (holding the microphone recorded nothing, sleeping server, silent microphone, and others) are described in `SAKHIBIZ_PRODUCTION_READINESS_REPORT.md`. They are repaired in this branch and still present online.

## Not defects, but open

| What | Who |
|---|---|
| Which fault you met with voice on the phone is not proven | The microphone check in Settings names the step |
| Kannada and Hindi wording | A native speaker |
| Real bank files | Try one with invented or blacked-out lines |
