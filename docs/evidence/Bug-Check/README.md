# Nine fixes after a check of the whole product

Date: 2026-12-31. Branch: phase/ui-refresh, on top of 226617a, in one commit with the verification code and the Postman collection. No migration, no new package and no new setting.

Everything ran in private copies with their own database, Redis and mailbox. The preview on port 3100 was not touched during the tests.

## Before and after

| Defect                                                | Old code                                                      | Now                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------- |
| Typing in Studio during an autosave                   | Box loses its focus, 1 of 4 words arrives                     | All words arrive, cursor and box stay in place        |
| Comment typed before "Request changes" or "Reject"    | Dropped on the website, not shown when sent by the phone API  | Stored as a comment, visible on both screens          |
| Content pack of 298 KB, 300 cost rows with long names | 413                                                           | Saved. The limit is 1 MB                              |
| Read pages without Redis                              | 500 on three pages in demo mode and on four in live mode      | 200                                                   |
| Open form and one failed background check             | Form gone                                                     | Form stays. A lost access still clears the page       |
| Planner, another campaign with unsaved edits          | Edits gone without a question                                 | One question, "Your changes here are not saved"       |
| Password reset while the mail server refuses          | "Check your inbox"                                            | "We cannot send emails right now"                     |
| Verified website, one failed connection               | Verification removed                                          | Kept. Removed only after a clear answer without proof |
| Verification emails to one person                     | 3 a minute without another limit, 30 in ten simulated minutes | 3 a minute, 6 an hour, 15 a day. Resets 3 and 6       |

## Checks

| Check                                         | Result                                           |
| --------------------------------------------- | ------------------------------------------------ |
| New and changed tests with the old code       | Failed for each of the nine defects, as expected |
| Format, lint, strict TypeScript, build        | PASS                                             |
| Unit                                          | 273 of 273                                       |
| Integration, with a database, Redis and inbox | 181 of 181                                       |
| Browser                                       | 68 of 68, in two halves                          |
| Preview with a Redis outage and recovery      | 6 of 6                                           |
| Backup and restore                            | All 85 tables match                              |
| Documented API against real answers           | 3563 answers of 119 operations, no difference    |
| Load, short run                               | 200 reads, no error, 95% within 131 ms           |
| Accessibility of the two comment screens      | No finding at 360 and 1440 pixels                |

After the full browser run two small changes followed: no daily limit for reset emails, and a hint about open comments that no longer shows on a closed item. All server tests ran again after the first one. After the second one 30 browser tests on the affected screens ran again, all PASS.

## Click path

1. Content Studio → open a campaign → type without a pause. "Saving…" and "Saved version" change above, and the text stays.
2. Client portal → write a comment → Request changes. The comment stands under Comments, also in Approvals.
3. Planner → change a weekly goal → choose another campaign. Cancel keeps the edit.
4. Sales CRM → fill in half a form → switch off the network → leave the tab and come back. The form is still there.

## Undo

Go back to the previous version. The data stays valid: a comment that came with a decision is an ordinary comment.

## Not checked

- Nothing was sent through SendPulse, and no live provider was called.
- The fixes are not on a server.
