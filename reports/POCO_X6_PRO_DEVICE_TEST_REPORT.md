# POCO X6 Pro: device test

Date: 2026-12-28. Times are UTC unless they say otherwise.

**Status: BLOCKED. No test was done on the phone.**

Blockers: the phone is not connected to anything I can reach, and nobody has sent results yet. There are no screenshots in `device-tests/`, because none were taken on the phone. Automated tests on a phone-sized desktop screen are in the integration report and do **not** count here.

## Before you start

1. The repair branch is merged and deployed, and `https://sakhi-bizz.onrender.com/api/health?full=1` shows `"database":"ready"`.
2. Use the empty test account, never the existing one. Use invented names only.
3. Note: Android version ______, HyperOS version ______, Chrome version ______, date ______, Wi-Fi or mobile data ______.

**The sentence:** "Fatima paid 500. Lakshmi paid 1000. Meena ordered a blouse for 800. I spent 200 on materials. Fatima paid 300." Say the same in Kannada and Hindi in your own everyday words. Use a fresh account or subtract the earlier round when you compare the totals.

## Test sheet

Replace NOT TESTED with PASS, FAIL or BLOCKED. Write what you saw when it is not PASS.

### A. Access

| # | Do this | Expected | Result | What you saw |
|---|---|---|---|---|
| 1 | Open `https://sakhi-bizz.onrender.com` in Chrome | The sign-in page appears. The first visit may take a minute | NOT TESTED | |
| 2 | Second visit | The page appears within a few seconds | NOT TESTED | |
| 3 | Sign in with the empty test account | "Welcome to SakhiBiz", no records | NOT TESTED | |
| 4 | Close Chrome, open it again | Still signed in | NOT TESTED | |
| 5 | Settings, sign out | Sign-in page. The back button does not show records | NOT TESTED | |

### B. Interface

| # | Do this | Expected | Result | What you saw |
|---|---|---|---|---|
| 6 | All five tabs in Kannada, Hindi and English | Nothing sticks out or overlaps, no text is cut | NOT TESTED | |
| 7 | Tap every button on Talk and Customers | Easy to hit with a thumb | NOT TESTED | |
| 8 | Type instead, open the keyboard | The box and its button stay visible | NOT TESTED | |
| 9 | Scroll History and Reports | Smooth, the menu below stays | NOT TESTED | |
| 10 | Open "Change" on an entry | The form fits, and can be closed | NOT TESTED | |

### C. Voice

| # | Do this | Expected | Result | What you saw |
|---|---|---|---|---|
| 11 | Settings, "Check my microphone" | All five lines say "Works" | NOT TESTED | |
| 12 | Kannada: the sentence below | Five entries with the right names and amounts | NOT TESTED | |
| 13 | Hindi: the sentence below | Five entries with the right names and amounts | NOT TESTED | |
| 14 | English: the sentence below | Five entries with the right names and amounts | NOT TESTED | |
| 15 | Hold the round button while you speak, then let go | It listens while you hold it, and sends when you let go | NOT TESTED | |
| 16 | Look before saving | "Nothing is saved yet", and Today is unchanged | NOT TESTED | |
| 17 | Save | All entries are saved once | NOT TESTED | |
| 18 | Say "Laxmi paid 50" when Lakshmi exists | The app asks which one | NOT TESTED | |
| 19 | Block the microphone in Chrome | The message explains it in the chosen language | NOT TESTED | |
| 20 | After each recording | Android's green microphone dot goes away | NOT TESTED | |

### D. Business

| # | Do this | Expected | Result | What you saw |
|---|---|---|---|---|
| 21 | Add a customer by saying an order | The customer is in the list | NOT TESTED | |
| 22 | Record a part payment | Balance before and after are right | NOT TESTED | |
| 23 | Reports, Today | After one round of the sentence: received 1,800, orders 800, owed 800, spent 200 | NOT TESTED | |
| 24 | History, open one entry | Her words, amount and date are shown | NOT TESTED | |
| 25 | Download a receipt | The PDF opens, Kannada letters are right | NOT TESTED | |
| 26 | Add a photo of an invented bill | The entry says "Document added" | NOT TESTED | |
| 27 | "This is wrong" on one entry | It is crossed out and no longer counted | NOT TESTED | |

### E. Installed app

| # | Do this | Expected | Result | What you saw |
|---|---|---|---|---|
| 28 | Chrome menu, Add to Home screen, Install | An icon appears | NOT TESTED | |
| 29 | Start from the icon | Full screen, without the address bar | NOT TESTED | |
| 30 | Record once from the icon | Works as in Chrome | NOT TESTED | |
| 31 | Android back button | Goes to the page before, does not lose an open list | NOT TESTED | |
| 32 | Pull to refresh with an open list | The list is still there | NOT TESTED | |
| 33 | Leave the app open and unused for 20 minutes, then record | The first answer may take up to a minute, but the recording is not lost | NOT TESTED | |
| 34 | Airplane mode while the voice is being turned into words | The recording stays | NOT TESTED | |
| 35 | Back online, "Try the same recording again" | The entries appear, nothing is saved twice | NOT TESTED | |

### F. Stability

| # | Do this | Expected | Result | What you saw |
|---|---|---|---|---|
| 36 | Time from the end of speech to the list, three times | Write down the seconds | NOT TESTED | |
| 37 | Ten recordings in a row | No crash, no growing delay | NOT TESTED | |
| 38 | Switch to another app and back | Nothing is lost | NOT TESTED | |

Total: 38 tests, 0 done.

## Screenshots to send

Power and volume down together. No password and no real customer in the picture.

| Name | Shows |
|---|---|
| `01-mobile-home.png` | Talk, signed in |
| `02-mobile-login.png` | Sign-in page with an empty password field |
| `03-voice-kannada.png` | While it is listening |
| `04-entry-confirmation.png` | The list of five entries before saving |
| `05-business-summary.png` | Reports, Today |
| `06-mobile-receipt.png` | A receipt PDF |

Send them in the thread with the sheet or only the numbers that failed. I put them in `device-tests/` and update this report.

## If the voice test fails

The microphone check shows at which step. If it stops at "The speech service heard you", open Render, Logs, and send me the line. It holds a status and no words: 400 or 422 is the audio, 401 or 403 the key, 402 used-up Sarvam credit, 429 the limit, 5xx their service.
