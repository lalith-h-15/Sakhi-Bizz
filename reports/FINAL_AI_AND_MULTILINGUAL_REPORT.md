# AI and languages report

Date: 2026-12-29. **Status: PARTIAL.** The connections are built and tested with imitations. In this workspace there are no keys, so no real speech and no real AI answer was tested. **Accuracy is therefore not measured, and no figure is given.**

| Part | How | Here | Real service |
|---|---|---|---|
| Speech | Sarvam `saaras:v4`, mixed language, up to 30 s, WAV as second try | PASS with an imitation | NOT TESTED |
| Words to events | Gemini `gemini-3.5-flash`, then once `gemini-3.5-flash-lite` when busy | PASS with an imitation | NOT TESTED |
| Photo of a bill | Gemini, after her consent. She corrects before saving | PASS with an imitation | NOT TESTED |
| Screens in Kannada, Hindi, English | Every text exists three times, pages checked for left-over English | PASS | Native speakers: NOT TESTED |

**When something is unclear:** the code, not the AI, looks up names in her records. Similar names, missing amounts and unclear days are asked about. A price from the list is offered as a button and never filled in silently.

**When something fails:** the recording stays on the screen and can be sent again. She can type, use a form without AI, or answer one question at a time. The tests cover: Sarvam down, Gemini down, limit reached, cut answers, no sound, blocked microphone, lost connection.

**AI never** calculates, chooses a match, decides what is business, or attests.

## How to measure it

With your keys in `.env.local` on your computer: `npm run test:live` and `npm run test:live:phase6` (Gemini), `npm run test:live:speech` (recordings of people in `tests/live/recordings`). Then write the results here. The phone sheet has the same for real use.
