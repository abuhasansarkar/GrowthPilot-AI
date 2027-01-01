# Subscription, email and every function • local evidence

Date: 2027-01-01. The owner asked whether the Stripe subscription works after the trial, whether SendPulse works, and for a check of every function in a browser.

## The subscription

A new customer was played in a real browser on a private copy of the product. Instead of Stripe it talked to the small copy of Stripe from our tests, which answers with the same fields, signs its messages and keeps invoices.

| Step                                                  | Seen                                                                                   |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Two days before the end                               | [A line on every page](trial-ending.webp), one notice, one email                       |
| Trial over                                            | [Read only](plan-ended.webp), a refused change says why, the plans can be chosen       |
| Solo chosen                                           | No second trial, $49.00 paid, 24 credits, work goes on                                 |
| Change to Agency                                      | The difference is paid, the credits follow the payment                                 |
| Card fails                                            | [A red line with the last day](payment-failed.webp), notice, email, three days of time |
| Card updated                                          | Plan active again, the line is gone                                                    |
| Cancelled                                             | Works until the end of the paid month, then read only                                  |
| Back again, full refund                               | A new plan works. A full refund ends the access                                        |
| Plan chosen [in the trial](plan-chosen-in-trial.webp) | The free days stay, "Pay and start today" works                                        |
| Stripe does not answer                                | A clear message, nothing is charged or changed                                         |

All steps passed, and all 18 messages of the Stripe copy were accepted.

**Not proven:** there is no Stripe account yet. Nothing was sent to Stripe, and no test card or real card was used there.

## SendPulse

- SendPulse accepts the login of this computer on ports 465, 587 and 2525. Nothing was sent in this check.
- The domain has SPF, DKIM and DMARC records.
- Each kind of email was made and read in the local test inbox: code, password link, invitation, notices, plan, client report and customer email. They had no layout, an invitation named nobody, and one showed a name twice. [After the change](emails.webp).

**Not proven:** whether these emails land in the inbox or in spam at Gmail and Outlook. That needs a real message and the permission of the owner.

## Every function

1. Every button was pressed by a script as owner, editor and client. No button without an effect, no server error and no page error.
2. The functions of each page were used one by one, with a look at what was stored afterwards.

| Area       | Used                                                                                                                                                  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customers  | Quote form, requests with photo, won and lost with undo, sales, payments, refunds, review requests, answers to Google, customer emails with stop link |
| Content    | Ideas, photo to post, planner with undo, Content Studio with variants and pictures, Brand Hub                                                         |
| Publishing | Approvals, client portal, calendar, delivery in demo mode, channels                                                                                   |
| Automation | Rules, batches, workflow builder, follow-up emails, weekly reports, reminders, inbox                                                                  |
| Numbers    | Insights, costs with CSV, monthly figures, sources, client reports with a public link                                                                 |
| Account    | Sign-up with code, password reset, second step, devices, roles, invitations, transfer, export, billing                                                |

[All defects that were found and fixed](../../bugs.md#subscription-email-and-every-function-2027-01-01).

## Results on the final code

| Check                                             | Result                                      |
| ------------------------------------------------- | ------------------------------------------- |
| Lint, format, strict TypeScript, production build | PASS                                        |
| Unit                                              | 435 of 435 in 36 files                      |
| Integration                                       | 256 of 256 in 25 files                      |
| Browser                                           | 89 of 89 in 48 files                        |
| API answers                                       | 3,950 real answers matched the API document |
| Migration 0046 on a filled database               | PASS, each workspace got its plan task      |

The last small changes came after the full browser run: the layout of our emails, the times in the calendar and one test. The browser tests of these parts, the unit tests, the affected integration tests and the whole walk with the copy of Stripe were run again on the final build. Every page of the menu was opened there once more: 31 as owner, 12 as editor and 7 as client, each at 1440 and 390 px. No error, no sideways scrolling.

One browser test failed first. It looked for its two emails among the newest 50 of the local inbox, and other tests running at the same time had sent more than that. It now searches for its own recipient, and everything it checks is the same.

## Limits

- Channels ran in demo mode. Facebook, Instagram, Google, LinkedIn, Pinterest, Threads and the website systems need accounts and approvals, see the [owner list](../../OWNER-CHECKLIST.md).
- Chrome only. Safari, Firefox and a real phone were not used.
- The test that stops Redis was not run, because the preview uses the same Redis.
- Two test files with a database were once started in the main folder by mistake. They added 16 accounts with made-up addresses to the preview database, with their sign-ins and codes and without a workspace. No other table has new rows from that time, and no email left the computer.
