# Phase 5.1: Sarvam speech-to-text

Date: 2026-12-28. Overall: **PARTIAL**. The code around Sarvam is tested. Sarvam itself was not called in this phase.

| What | Status | Evidence |
|---|---|---|
| Implementation matches Sarvam's documentation | PASS | `lib/sarvam.ts` posts to `/speech-to-text` with `saaras:v4`, `codemix` and `kn-IN`, `hi-IN` or `en-IN`. All are listed on [Sarvam's page](https://docs.sarvam.ai/api/speech-to-text/transcribe). No parameter is invented |
| Sign-in to Sarvam with your key | BLOCKED here | The key is only on your computer, and `api.sarvam.ai` is not reachable from the machine I work on. You reported one HTTP 200 on 2026-12-28 with synthetic English audio. I did not repeat it |
| Kannada accuracy | NOT TESTED | No human recording was supplied |
| Hindi accuracy | NOT TESTED | No human recording was supplied |
| Kannada mixed with English | NOT TESTED | No human recording was supplied |
| The right language code is sent for each language | PASS, mock Sarvam | `audio.spec.ts` |
| `audio/webm;codecs=opus` | PASS, mock Sarvam | Really recorded by desktop Chrome. The bytes that arrive are WebM |
| `audio/mp4` | PASS, mock Sarvam | Really recorded by desktop Chrome. The bytes that arrive are MP4 |
| `audio/ogg` | PARTIAL | The route accepts it and names it correctly. Chrome cannot record it, so no real OGG clip was made |
| WAV | Not accepted, on purpose | `/api/transcribe` answers 400. No phone browser records WAV. `test:live:speech` can still send WAV files straight to Sarvam |
| `/api/transcribe` without sign-in or with a forged session | PASS | 401, and Sarvam is not called |
| Wrong language, wrong type, empty file, not a form | PASS | 400, and Sarvam is not called |
| Size limit, 3 MiB | PASS | Checked in the browser before upload, and on the server while the upload streams (413) |
| Length limit, 30 s | PASS in the browser | Recording stops at 29.5 s. The server does not measure length. Sarvam refuses longer audio, and the app then says that the recording did not work |
| A failed transcription creates no record | PASS | Scenario 15 in phase 5.3, checked in the database through Today |
| Errors that log keys, audio or words | PASS, none found | Only a status and Sarvam's error code are logged |

## Added

- `npm run test:live:speech` sends your recordings to the real Sarvam, prints each transcript and time, and checks the words you list beside each file. It never prints the key and does not touch the database.
- Unit tests for the three accepted formats and for refusing WAV.

`lib/sarvam.ts` and the route were not changed.

## What you need to do

1. Record a few sentences per language with invented names. `tests/live/recordings/README.md` explains the file names.
2. Run `npm run test:live:speech`. Each file is one paid request.
3. In Sarvam, open Settings, Workspace, Data policy and choose a retention period. [Sarvam says](https://docs.sarvam.ai/api/platform/data-retention.md) that data is otherwise kept indefinitely, and that Model APIs support "No retention". That page does not name speech-to-text, so confirm it with Sarvam before a pilot.
