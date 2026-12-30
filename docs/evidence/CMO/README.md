# CMO desk, tasks and release checks • local evidence

Date: 2026-12-30. Click path: sign in → owned workspace → CMO desk. Tasks have their own entry. All businesses and customers are fictional. [Guide](../../qa/CMO-DESK.md) · [Decision and rules](../../adr/0035-cmo-desk.md) · Migration `0033_strategy`

## What was checked

| Scenario          | Expected and observed locally                                                                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Evidence          | 32 tracked visits without a lead produced one urgent recommendation with both numbers. A workspace without records showed dashes and a setup step, not zeros.              |
| Decision          | Accepting created one task and a review date. The result could not be recorded before that date. Afterwards the desk showed the metric before and after.                   |
| Goals             | The goal showed 32 of 50 and the even pace. A second goal for the same metric and period was refused.                                                                      |
| Tests             | Lead rates stayed hidden before the end date. A start date in the past was refused. Visitors who opened both posts were left out.                                          |
| Weekly brief      | The worker saved one brief and one notice. A repeated job added nothing. A changed owner turned the brief off with a reason.                                               |
| AI explanation    | With a stubbed model: closed before 20 good ratings, open afterwards. An invented number, an unknown recommendation and an outage were rejected. No live model was called. |
| Roles and tenants | Editor, reviewer and viewer were refused on the desk. An editor saw one assigned task. The owner of another agency got "not found".                                        |
| Keyboard          | Opening the decision form moves the focus into it. Cancel returns the focus to Accept.                                                                                     |

Screens at 1440, 768 and 360 px, each with an accessibility and overflow check: [desk](desk-1440.png), [phone](desk-360.png) · [goals](goals-1440.png) · [audiences](audiences-1440.png) · [tests](tests-1440.png) · [decisions](decisions-1440.png) · [tasks](tasks-1440.png), [phone](tasks-360.png)

## Regression and hardening

All runs used a private copy of the code, its own database and its own Redis. The final code was checked, not an earlier build.

| Check               | Result                                                                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format, lint, types | Passed                                                                                                                                                |
| Unit                | 199 of 199 passed in 21 files                                                                                                                         |
| Integration         | 89 of 89 passed (30, 46 and 13)                                                                                                                       |
| Production build    | Server and web passed                                                                                                                                 |
| Browser             | 59 of 59 passed in 37 files at 360, 768 and 1440 px, including the Redis outage and recovery                                                          |
| Migration           | 0001 to 0035 applied. Isolation held for 28 private tables, including the report and task rules                                                       |
| Restore             | A backup restored into a new database. 82 public tables matched                                                                                       |
| Large workspace     | 2,000 customers, 5,000 sales, 10,000 ledger entries, 3,000 cost rows and 20,000 events. The slowest read took 573 ms in one run and 346 ms in another |
| Deletion            | After the same workspace was erased, 75 tables held no row for it                                                                                     |
| Quick load          | 200 reads by 20 clients in 10 seconds, no error, 95th percentile 85 ms. This reads the public demo route only                                         |

Repeat them with `pnpm verify`, `node infra/migration-check.mjs`, `pnpm release:scale` and `node infra/load.mjs --quick`.

## Rollback

1. Pause workflows and turn off weekly briefs, or empty both job kinds as described in [the database guide](../../database.md).
2. Stop the app, return to the earlier build and start it. Keep the tables.
3. Rehearsed: the build from before these features started on a database with all 35 migrations, reported the database and Redis as ready and served its demo route. Its worker was not part of this rehearsal.

## Not covered

- No screen-reader test by a person. The automated scan does not replace it.
- The recovery exercise ran on this computer, not on a server.
- 68 older API operations still have no documented response shape. They are typed in the code and covered by tests, but the API page does not show their answer.
- No live model, ad platform, mail or billing provider was used.
