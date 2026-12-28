# Demo journey

About four minutes. Use the empty test account and invented names. Open the address five minutes before, because the free server sleeps. Practise once with real speech on the phone. That has **not** been done yet with this version.

| # | Show | Say |
|---|---|---|
| 1 | Sign in, the Talk page in Kannada | "Saroja runs a tailoring business at home. This is all she needs to learn: one button." |
| 2 | Tap and speak: "Fatima paid 500. Lakshmi paid 1000. Meena ordered a blouse for 800. I spent 200 on materials. Fatima paid 300." In Kannada, say the same in everyday words | "Five things happened today. She tells them in one go, with English words mixed in." |
| 3 | The list appears | "Sarvam turned her voice into words. Gemini split them into events. Nothing is saved yet." |
| 4 | Correct one amount and put it back, then Save | "She decides. Without her tap there is no entry." |
| 5 | Say: "Laxmi paid 50" | "She has a Lakshmi. The app does not guess with money. It asks." Then leave it out |
| 6 | Reports, Today: received 1,800, orders 800, owed 800, spent 200 | "Fatima 500, Lakshmi 1,000 and Fatima 300 make 1,800. Meena's 800 is an order, so it is not counted as money received." |
| 7 | History, open Fatima's 500, show her words and the receipt | "Every figure leads back to what she said." |
| 8 | Passport, how each entry is supported | "It says honestly that these are self-reported. A bill or her group can support them. There is no score." |
| 9 | Reload the page, open History again | "It is still there. It is in the database, not only on this screen." |

## The question about AI and arithmetic

"The language model never calculates. It returns names, items and amounts as she said them. Its answer has no field for a total or a balance. PostgreSQL adds up whole paise from saved orders and payments. The same database answer feeds the screen, the PDF and the CSV. If the model hears 1,000 instead of 100, she sees it on the card before it is saved."

## If something does not work

| Problem | Do this |
|---|---|
| Speech does not work | Say: "I am using the typed way now, not live speech." Then "Type instead" and paste the sentence. The rest of the journey is the same |
| The AI does not answer | Say that this is the way without AI, and use the form on the same page |
| No internet | Show the presentation and `docs/screenshots/`, and say that they are pictures from tests |

## What to say if asked

- **Users?** No pilot yet.
- **UPI statements?** Planned. The app cannot import them yet.
- **Without internet?** Not yet.
- **Native speakers?** The Kannada and Hindi texts still need to be read by one.
