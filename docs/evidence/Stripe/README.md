# Monthly plans with Stripe • local evidence

Date: 2026-12-31. Path: sign in → workspace → Billing → Choose solo → payment page → back to Billing. [Decision](../../adr/0046-stripe.md) · [Stripe facts](../../providers.md#monthly-plans-with-stripe) · Migration 0040_stripe · No new package

**No Stripe account was used, because none is connected yet.** The checks ran against a small copy of Stripe in the tests, which keeps customers, subscriptions and invoices, and against stripe-mock 0.208, the official checker for request formats. The live gate stays closed until `stripe-check` and one trial, payment, cancellation and refund pass with the owner's own test key.

## What was checked

| Scenario               | Expected and observed locally                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trial                  | 7 days and 12 credits without a card. A chosen plan keeps the remaining days free and [names the day and the price](plan-chosen.png)                                                                         |
| First payment          | Taken after the trial. The new credits come with the paid invoice, not with the start of the period                                                                                                          |
| Start today            | A refused card leaves the trial as it was. A working card starts the plan and records $49.00 once                                                                                                            |
| Renewal and failure    | A paid month brings new credits. A [failed payment](failed-payment.png) leaves three days with the old credits                                                                                               |
| Change, cancel, refund | An upgrade keeps used credits and records the difference. A cancelled plan stays until its end. A full refund ends access, a partial one does not                                                            |
| Messages               | Late, repeated, simultaneous and reversed messages gave the same plan and one invoice. Forged, old and foreign ones changed nothing. An answer overtaken by another change was read again                    |
| One subscription       | An older payment page is closed. A second purchase is refused, also before the first message arrives                                                                                                         |
| Deletion               | The renewal stops first. While Stripe is away the deletion is refused                                                                                                                                        |
| Keys                   | Local refuses a live key, production a test key. A page outside stripe.com is never opened. No key in logs, answers or browser files                                                                         |
| Owner commands         | `stripe-setup` twice gave the same three IDs. `stripe-check` named a wrong price, a missing webhook and a missing event. `stripe-sync` repaired a plan whose messages were lost                              |
| Whole app in a browser | Trial, plan, refused card, payment, failed renewal, recovery, cancellation, refund and a purchase without the trial, with real pages, API and database. No accessibility findings. [First screen](trial.png) |
| Request formats        | stripe-mock accepted every request of the app and refused wrong ones                                                                                                                                         |

Ten protections were taken out one after the other. Nine were noticed at once. The tenth, the second look after a late answer, showed a weak test, which was corrected.

## Results on the final code

| Check                                             | Result                                                                                                                                                                                        |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint, format, strict TypeScript, production build | PASS                                                                                                                                                                                          |
| Unit                                              | 272 of 272 in 28 files, without a database                                                                                                                                                    |
| Integration                                       | 165 of 165 in 16 files                                                                                                                                                                        |
| Browser                                           | 64 of 64 in 40 files. In the first full run live and site failed: one expected "$149" instead of "$149.00", one met the shared limit for sign-ins. Both tests were corrected and passed again |
| Migration check                                   | PASS, through 0040 with 29 tenant tables                                                                                                                                                      |
| Rehearsal on a copy of `growthpilot`              | PASS. Rows of every table and all 123 plans the same before and after                                                                                                                         |
| Deployment and backup rehearsal, secret scan      | PASS                                                                                                                                                                                          |

## Not checked

- A real or test payment at Stripe, its own pages, its emails and the time until a message arrives.
- Taxes, 3-D Secure at a bank and disputes.
- Whether Stripe accepts the owner's business. Bangladesh is not in its list of countries.

Undo: set `BILLING_LIVE=false` and restart. Plans then go by invoice again. Cancel running subscriptions in the Dashboard of Stripe, because switching off here does not stop them there.
