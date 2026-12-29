# GHCI 27: readiness

Date: 2026-12-28. Times are UTC unless they say otherwise.

**Status: PENDING.** The materials are ready to review. The demo is not ready until the repair branch is online and the voice journey has worked once on the phone.

## Dates

From the [competition page on Internshala](https://internshala.com/competitions/ghci-27-hackathon-human-centered-ai/), read on 2026-12-28:

| Date | What |
|---|---|
| 3 January 2027 | End of the prototype phase |
| 11 January 2027 | Finalists are announced |
| 20 January 2027 | Final in Bengaluru |

The page asks for generative AI at the core, and for teams of one to four people with at least one woman. **It does not say what has to be handed in for this round, or how it is judged.** Please check the e-mail or the page you got after Round 1.

## Materials

| Material | Status | Where |
|---|---|---|
| README | COMPLETE | `README.md` |
| Architecture | COMPLETE | `docs/SAKHIBIZ_ARCHITECTURE.md` |
| Demo journey | COMPLETE WITH LIMITATIONS: not yet practised with real speech | `docs/DEMO_JOURNEY.md` |
| Presentation | COMPLETE WITH LIMITATIONS: team name and members are missing | [SakhiBiz Passport for GHCI 27](https://claude.ai/artifact/EBxccrebV2ra9FjWqfwAWE), 11 slides with notes. Share, Export makes a PowerPoint or PDF |
| Screenshots | COMPLETE, from automated tests | `docs/screenshots/` |
| Test evidence | COMPLETE | `docs/evidence/all-tests.csv`, `reports/INTEGRATION_TEST_REPORT.md` |
| Live address | COMPLETE WITH LIMITATIONS: online, repairs not yet | `reports/RENDER_DEPLOYMENT_REPORT.md` |
| Video | Not made. Nobody has said that one is needed | |

There was no presentation in the project files. If you have one on your computer, compare them before you choose.

## The eight points of the demo

| # | Point | Works in tests | With real speech |
|---|---|---|---|
| 1 | She opens SakhiBiz | PASS | NOT TESTED |
| 2 | She records with her voice | PASS, imitated speech | NOT TESTED |
| 3 | Words and events are recognised | PASS, imitated answers | NOT TESTED |
| 4 | She confirms | PASS | NOT TESTED |
| 5 | The record is saved | PASS | NOT TESTED |
| 6 | Its support is visible | PASS | NOT TESTED |
| 7 | The summary is right | PASS | NOT TESTED |
| 8 | She can look at the record | PASS | NOT TESTED |

## Fit with the theme

| Theme | What the app shows | Honest limit |
|---|---|---|
| Languages | Kannada, Hindi and English on every screen, mixed speech | No native speaker has read the texts |
| People who do not like typing | One button, spoken in everyday words | The screens still need reading |
| Human in control | Nothing is saved without a tap. Unclear names are asked about | |
| Generative AI at the core | Many events from one spoken sentence | Quality with real speech is not measured |
| Trust | How each entry is supported, no score | Bank and UPI matching is not built |

## Claims to avoid

No pilot, no user numbers, no accuracy figure for speech, no "bank verified", no loan promise. The presentation makes none of these.

## Risks for the day

| Risk | Answer |
|---|---|
| Gemini's free limit. In your test of 28 December, 3 of 8 requests were answered | Do not practise right before the demo. The second model and the form are there as a way out |
| Sarvam credit used up | Check the credit the day before |
| Sleeping server | Open the address five minutes before |
