# Phase 5.4: Android and installable app

Date: 2026-12-28. Overall: **PARTIAL**. Tested in desktop Chrome with a small touch screen and a fake microphone. **A physical Android phone: NOT TESTED.**

| What | Status in desktop Chrome | On a real phone |
|---|---|---|
| Manifest, icons (right sizes, one maskable), colours, start page | PASS | NOT TESTED |
| Chrome finds no reason to refuse installation | PASS | NOT TESTED |
| Microphone allowed, refused, and prompt left open | PASS (the refusal is imitated) | NOT TESTED |
| Start, stop, automatic stop before 30 s | PASS | NOT TESTED |
| Recording formats | PASS for WebM and MP4 | NOT TESTED |
| Upload and transcription | PASS with a stand-in for Sarvam | NOT TESTED |
| Connection lost while she speaks, then back | PASS. It says nothing was saved, and the next recording works | NOT TESTED |
| Connection lost during the upload | PASS. The recording can still be played, and she can type | NOT TESTED |
| Microphone released after stop, error, leaving the page | PASS | NOT TESTED |
| App sent to the background while recording | PASS (the signal is imitated). Recording stops and what was said is sent | NOT TESTED |
| Talk and Today at 320, 360 and 412 pixels wide | PASS. Nothing is cut off sideways | NOT TESTED |
| Memory screen | **Does not exist.** It was never built, so there is nothing to test | |
| Loading, error, empty, question and confirmation states | PASS | NOT TESTED |
| Everything she taps is at least 48 pixels | PASS | NOT TESTED |
| Keyboard only | PASS after a fix, see below | |
| Automatic accessibility check (axe) on five screens | PASS, no findings. Run once by hand and not added to the project | |
| Still signed in after closing the app | PASS. The session cookie lasts over 30 days and is renewed | NOT TESTED |
| Keys never reach the browser | PASS. The built browser files contain none of the keys or their names | |

It is a web app that can be installed. It is not a native Android app, and it needs the internet.

## Found and fixed

With a keyboard or switch control, starting a recording made the mic button lose focus, so pressing Enter again did not stop it. The button now stays focused and ignores taps while it is busy (`components/talk.tsx`, `app/globals.css`).

## Tests added

`tests/e2e/device.spec.ts`, 11 tests.

## What you need to do

Go through README, "Check on a real Android phone". Please also try: a phone call during recording, locking the phone, switching apps, and a weak mobile connection. Note the phone model, Android version and Chrome version.
