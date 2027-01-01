# One free trial for each account • local evidence

Date: 2027-01-01. The owner asked that an account can use the free trial for at most 7 days and with one workspace, and can have more workspaces with a subscription. [Decision](../../adr/0053-one-trial.md).

| Case                                                    | Expected and seen                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------ |
| First workspace of a new account                        | Free for 7 days with 12 credits. The form says so                        |
| A second one during the trial                           | Refused. [The page explains it](one-workspace.webp) and leads to Billing |
| The same on a [phone](one-workspace-phone.webp)         | Same words, no sideways scrolling                                        |
| A plan chosen, but still in the free days               | Refused until the plan starts. "Start today" allows it at once           |
| A running paid plan                                     | Allowed. The new workspace has [no plan yet](no-plan-yet.webp)           |
| Work in a workspace without a plan                      | Read only, with the reason. Works after choosing a plan                  |
| Trial over, nothing paid                                | Refused                                                                  |
| The workspace is deleted after the trial, and a new one | Allowed without a second trial                                           |
| Two requests at the same moment                         | One workspace, not two                                                   |
| Somebody else's account, or a changed row in the table  | The database refuses                                                     |

The tests are in tests/trial.spec.ts, tests/payments.test.ts, tests/stripe.test.ts, tests/app-api.test.ts and infra/migration-check.mjs. Payments ran against the small copy of Stripe from our tests, not at Stripe.

## Results on the final code

| Check                                             | Result                                                                            |
| ------------------------------------------------- | --------------------------------------------------------------------------------- |
| Lint, format, strict TypeScript, production build | PASS                                                                              |
| Unit                                              | 438 of 438 in 36 files                                                            |
| Integration                                       | 259 of 259 in 25 files                                                            |
| Browser                                           | 90 of 90 in 49 files                                                              |
| API answers                                       | 4,515 real answers matched the API document                                       |
| Migrations 0001 to 0047 on filled databases       | PASS, every owner counts as having had the trial, other rows unchanged            |
| Restore and scale                                 | PASS, 99 tables matched after a restore                                           |
| Demo data                                         | `pnpm demo:data` makes its three businesses with the new rule                     |
| Every page in the menu and behind it              | 45 as owner, 15 as editor, 8 as client and 5 public ones at 1440 and 390 px: PASS |

Five integration tests ran into their limit of five seconds while the browser tests, two servers and the page walk used the computer at the same time. The whole part with these tests was run again on a calmer computer, and all 88 passed.

## Limits

- Somebody with a second email address is a second account.
- The test that stops Redis was not run, because the preview uses the same Redis.
- Chrome only. Safari, Firefox and a real phone were not used.
