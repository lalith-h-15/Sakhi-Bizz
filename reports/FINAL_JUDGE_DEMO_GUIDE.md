# Judge demo guide

About six minutes. Practise it once on the real site first. **That has not been done yet with this version.**

## Prepare

1. The new version is online and signed passports are switched on (`docs/GO_LIVE_STEPS.md`).
2. In Supabase add two users with invented addresses: one for "Saroja", one for the reviewer "Chitra". Run `supabase/make-reviewer.sql` for Chitra and note the code.
3. Sign in as Saroja with "Use another account". Name Saroja, business Saroja Tailors, tailoring, and tick **practice account**. Every page and file then says that the data is invented.
4. Under More, What I sell: Blouse, service, ₹800, group Blouses.
5. Under Match, Add a statement file: download "UPI sample" on the day of the demo. Its dates count back from today.
6. Open the site five minutes before. The free server sleeps.

## Show

| # | Do | Expect | Say |
|---|---|---|---|
| 1 | Settings, language to Kannada and back | The whole page changes | "Saroja works from home. She chooses her language and whether she speaks, types or is asked step by step." |
| 2 | What I sell | Blouse ₹800 | "Her prices, with their history." |
| 3 | Talk: "Fatima paid 500. Lakshmi paid 1000. Meena ordered a blouse for 800. I spent 200 on materials. Fatima paid 300." | Five entries | "One breath, five events." |
| 4 | Change one amount and back, then Save | Saved | "Sarvam hears, Gemini sorts, she decides. Before her tap nothing is saved." |
| 5 | Match, add the UPI file | Came in 7 lines ₹2,530, went out 3 lines ₹2,490, 3 lines explained | "Not connected to a bank. She chooses the file and agrees." |
| 6 | Open FATIMA ₹500, "Yes, this is it" | Linked. Received stays ₹1,800 | "It was the same money, so it is not counted twice." |
| 7 | Open SHAKER ₹90 | "What was it for?" Tap Later | "The app does not guess. It stays open and is not a sale." |
| 8 | Business | Received ₹1,800, orders ₹800, owed ₹800, spent ₹200, undecided lines shown | "PostgreSQL calculates. The undecided money is shown, not hidden." |
| 9 | More, Ask my group: two entries to Chitra. On a second device Chitra attests one | "Attested by the SHG" at that entry | "Chitra sees only these two, and can attest only what she opened." |
| 10 | Passport: for a bank, leave out spending, sign. Scan the code | "Valid" with the chosen figures | "Signed with Ed25519. Change one digit and the check fails." |
| 11 | On the check page, point to "Not shown by the owner" | The hidden parts are named | "She controls what is shown. It is not a credit score and promises no loan." |

If you practised in the same account before, the sums are higher. Use a fresh account for the real show.

## If something fails

| Problem | Do this |
|---|---|
| Speech | Say so, tap "Type instead" and paste the sentence |
| Gemini | "Help me step by step" or the form. Both work without AI |
| Server or internet | Show `docs/screenshots/` and say that these are pictures from automated tests |
| No second device | Sign out and in as Chitra |

## Questions

- **Does the AI calculate?** No. Its answer has no field for a total.
- **Is the matching right?** It is a suggestion with reasons. She confirms.
- **Does the passport prove income?** No. It proves that the document was not changed, and says how each entry is supported.
- **Users?** No pilot yet.
