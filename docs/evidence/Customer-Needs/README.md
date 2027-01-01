# Customers, not only posts • local evidence

Date: 2027-01-01. [Plan](../../CUSTOMER-NEEDS-PLAN.md) · Decisions [0048](../../adr/0048-quote-requests.md), [0049](../../adr/0049-google-reviews.md), [0050](../../adr/0050-agency-care.md), [0051](../../adr/0051-customer-emails.md), [0052](../../adr/0052-photo-posts.md) · Migrations 0041 to 0045 · New settings `CUSTOMER_MAIL_LIVE`, off, and `CUSTOMER_MAIL_HOURLY` · No new package

## What was built

| Part             | Click path                                                  | Pictures                                                                                                                       |
| ---------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Quote form       | Quote requests > Set up the form > Open it                  | [Setup](quote-form-setup.webp), [form on a phone](quote-form-phone.webp), [requests](quote-requests.webp)                      |
| Monthly sources  | Insights > Where customers came from                        | [One month](sources.webp)                                                                                                      |
| Google reviews   | Google reviews > save the link > Ask                        | [Asking](reviews-ask.webp)                                                                                                     |
| Google profile   | Approvals > Channels > Google Business, then Google reviews | [Answer](google-answer.webp), [profile check](google-profile.webp)                                                             |
| Photo to post    | Photo to post > two photos > channels                       | [Form](photo-post.webp), [joined picture](photo-joined.webp)                                                                   |
| Waiting approval | Automation > Waiting approvals                              | [Rules](approval-rules.webp)                                                                                                   |
| Weekly email     | Client reports > Weekly email                               | [Plan](weekly-email.webp), [stop page](stop-page-phone.webp)                                                                   |
| Customer emails  | Customer emails > sender > Said yes > letter > send         | [Letter](customer-email-editor.webp), [overview on a phone](customer-emails-phone.webp), [received email](customer-email.webp) |

All names, addresses and reviews in the pictures are made up.

## What was checked

| Scenario                    | Expected and observed locally                                                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Request from the form       | One request in the list, one alert without a name, and a second press or a repeated request adds nothing                   |
| Form on another website     | The button opens the form inside a page on another address                                                                 |
| Nobody answers              | A reminder after an hour, a day and three days. It ends with the first step of the owner                                   |
| Another role or business    | 403 for other roles, 404 for strangers. The database returns no row either                                                 |
| Erasing                     | Name, number, address, text and photo are gone, and the count stays                                                        |
| Asking for a review         | Everybody with a finished job is listed. One reminder after seven days. A text with a reward is refused                    |
| Answer to a review          | Draft, change, send and remove. A wrong order, a removed review and too many requests are explained                        |
| Photo to post               | One draft for each channel, joined picture, place data removed, the credit limit holds                                     |
| Waiting approval            | Reminder on the day, then the second person. An open comment or a new version starts the wait again                        |
| Weekly email                | One email for each person. An empty week sends nothing. The stop link works without an account and without a server secret |
| Customer emails             | Only people who agreed and had no letter for 14 days. Pause and resume, a crash in the middle, stop during sending         |
| Stop and erase              | The same address gets no email after it was erased and added again                                                         |
| Website check               | Business details and the name of the area are missing, then found                                                          |
| Screen sizes, accessibility | 360, 768 and 1440 px without sideways scrolling and without axe findings                                                   |

## Defects found and fixed on the way

- Stop links were signed with `SESSION_SECRET`, which the worker of the production server does not have. Live emails would have failed. Each person now has a random value in the database.
- A long letter would have run into the hourly limit of the mail service, and many people would have been counted as failed. Sending now has a limit of its own and waits after a refusal.
- An address without `https://` in the button of a letter stopped the page with an error.
- The button "Take off" had another name for screen readers than on the screen.
- A note under a field stayed after the field was filled in.
- The letter did not say that it is advertising, which the FTC asks for.
- The list of reviews and the workspace export contained two internal times that the API document does not name.

## Results on the final code

| Check                                             | Result                                                                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Lint, format, strict TypeScript, production build | PASS                                                                                                                                 |
| Unit                                              | 428 of 428 in 35 files                                                                                                               |
| Integration                                       | 253 of 253 in 25 files                                                                                                               |
| Browser                                           | 89 of 89 in 48 files. The Redis outage test was not run, see below                                                                   |
| API answers                                       | 3,868 real answers compared with the API document. One mismatch in the list of reviews was found and fixed, then 345 answers matched |
| Migration                                         | From an old database through 0045, with the privacy of 42 tables                                                                     |
| Upgrade of the preview database                   | Rehearsed on a restored copy: 85 tables and 46,699 rows unchanged, apart from 97 new jobs for open posts                             |
| Backup and restore                                | 98 tables of a test database matched after a restore                                                                                 |
| Large workspace                                   | 2,000 customers and 5,000 sales: slowest screen 0.8 s, and nothing left in 89 tables after erasing                                   |
| Load                                              | 20 clients for 10 seconds without an error, 95 of 100 answers within 0.14 s                                                          |
| Deployment scripts and dependency audit           | PASS, no known vulnerability                                                                                                         |

After the full browser run two fields were taken out of two API answers. The five browser tests for billing, agency, navigation and quote requests and all integration tests ran again after that.

The checks ran in private copies with databases of their own, on ports 3200 to 3500. The preview of the owner was not stopped or changed. Three browser files accept only port 3000, so that address was changed in the copies. The demo data was loaded with a copy of the seed script that accepts only these test databases.

## Not checked

- Real emails to customers, a real Google profile and a real OpenAI answer. No outside service was called. Google needs the owner's application first.
- A real phone, Safari and Firefox. All checks used Chrome on Windows.
- The Redis outage test. It restarts Redis through Docker, and that Redis belongs to the running preview.
- Whether the features bring more jobs. That needs real customers.

Undo: see the [rollback of the migrations](../../database.md#migrations-0041-to-0045).
