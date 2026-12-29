# Security

Date: 2026-12-28. Times are UTC unless they say otherwise.

**Status: COMPLETE WITH LIMITATIONS.** No open problem was found in the code that would stop a demo with invented data. The live database, the Render settings and the account settings in Supabase could not be inspected.

## Checks

| Subject | Finding | How it was checked | Result |
|---|---|---|---|
| Secrets in the source | None. `.env` files are ignored by Git | Search for key patterns in every file | PASS |
| Files for the browser | 25 files, no key, no key name, no address of Sarvam or Gemini, no source maps | Search after a fresh build | PASS |
| Service-role key | Not used in `app/`, `components/`, `lib/` | Search | PASS |
| Row Level Security, direct writes, function rights, search paths, views | As intended | 20 checks and 101 database tests | PASS locally, live NOT TESTED |
| Sign-in | On the server. A wrong password and a missing setting give different, plain messages | Code, tests | PASS |
| Session cookies | HttpOnly, SameSite Lax, Secure in production | Code, tests | PASS |
| Closed routes | Every route under `/api` checks the session, except `/api/health`, which says only true or false | Code, tests, `/api/turns` on the live site: 401 | PASS |
| Input | Strict schemas, size limits while reading, amounts and ids from the browser are not trusted | Tests | PASS |
| Uploads | Only JPEG, PNG and PDF, by their content. 700 KB. Sent back as a download, only to the owner | Tests | PASS |
| Another user's data | Pages, files and receipts answer 404 | Browser and database tests | PASS |
| CORS | No other website is allowed. No such header on the live site | Live request | PASS |
| HTTPS | HTTP moves to HTTPS | Live request | PASS |
| Error messages | A short code, never a provider's text | Code, tests | PASS |
| Logs | A status, no words, names, amounts or keys | Code, tests | PASS |
| Packages | `npm audit --omit=dev`: 0 known problems | Run at 15:51 | PASS |
| CSV files | Formulas in names are made harmless | Tests | PASS |

## The two known limits

| Limit | Risk for the demo | Decision | Later |
|---|---|---|---|
| Request limits are in the memory of one server | **Low.** The free plan runs one server, so one memory is enough. The limits start again when the app wakes up, so someone patient could try more passwords. Supabase has its own limit for sign-in | Kept. A shared store would be new infrastructure | Shared limits, or a rule at the edge, before several servers run |
| The content policy allows inline scripts | **Low.** It would matter only if someone could place HTML in a page. React shows all names and words as text, no part of the code inserts raw HTML, and tests with script in names pass | Kept. Next.js needs inline scripts unless every page gets its own one-time code | One-time codes (nonces) |

## Other findings

| Finding | Importance | What to do |
|---|---|---|
| Keys were pasted in a chat earlier | **High, if they are still in use** | Make new keys in Sarvam, Google AI Studio and Supabase, put them in Render, delete the old ones |
| The demo account needs only a password | Medium | Use a long password that is not used elsewhere. Change it after the event |
| "Empty this demo account" deletes everything in that account | Medium | Works only for users named in `private.demo_users`. Never name an account with real records. Do not tap it on the live account |
| Gemini's free plan may use what is sent | Medium for real customers, none for invented data | Decide on the plan before real use |
| How long her words are kept is not decided | Medium for real use | Decide before a pilot |
| No Strict-Transport-Security header on the live site | Low, because HTTP already moves to HTTPS | Corrected on the repair branch |

The repair branch adds one header and a health check that names the commit and the state of the database. It reads no record and shows no key. The repository is public, so the commit is no secret.

## Not checked

The live tables and rights, who has access to Render and Supabase, whether new sign-ups are off, and the age of the keys. The first is covered by `verify.sql`, the others only you can see.
