# P10 insights and attribution - 2026-12-25

Local Windows checkout on phase/p10 after P09 acceptance at 954a72b. PostgreSQL, Redis, BullMQ, Mailpit and Chrome. Start at [Workspace](http://127.0.0.1:3000/workspace) and follow the [owner check](../../testing.md#p10-owner-check). Decision record: [ADR 0011](../../adr/0011-insights.md).

## Results

| Expected                                     | Actual                                                                                       | Gate |
| -------------------------------------------- | -------------------------------------------------------------------------------------------- | ---- |
| UTM per publication                          | The approved preview and the sent item had the same address with four parameters             | PASS |
| Open tracked link, submit form, replay event | One lead stored and shown. The replay was ignored                                            | PASS |
| Same event five times at once                | One accepted, four duplicates                                                                | PASS |
| 100 impressions and 5 clicks                 | 5.0% CTR, from simulated search data                                                         | PASS |
| Previous equal date range                    | Five days compared with the five days before                                                 | PASS |
| Missing consent or UTM                       | Unattributed with a reason. No source guessed                                                | PASS |
| Zero denominator                             | Unavailable, not zero                                                                        | PASS |
| Delayed sync and revoked access              | Marked stale. Saved numbers stayed                                                           | PASS |
| Last visit within seven days                 | The last one got the lead. Earlier links were shown as assists                               | PASS |
| Signed server callback                       | Wrong, old, changed or other-workspace signatures returned 401. Personal fields returned 400 | PASS |
| Replaced key                                 | The old key returned 401                                                                     | PASS |
| Roles and workspaces                         | Viewer read the report only. Reviewer got 403. Another workspace returned 404                | PASS |
| Weekly summary and CSV                       | One summary per week. The CSV had pages and unattributed leads                               | PASS |
| Backfill                                     | Imported in bounded weeks. A repeat added no duplicates                                      | PASS |

Screens: [insights 1440 px](insights-1440.png), [insights 360 px](insights-360.png), [stale 768 px](insights-stale-768.png). Checked at 360, 768 and 1440 px with no detected axe violations or horizontal overflow. On narrow screens the search tables scroll sideways.

## Tests

Local PASS. 123 tests: 69 unit, 38 integration, 16 browser. Lint, strict TypeScript, build, migration replay 0001 to 0013, Redis recovery, isolated restore and formatting passed. pnpm audit reported no known vulnerabilities. The steps of pnpm verify were run individually.

## Limits

- Live Search Console BLOCKED. No Google project, property or consent was used. Google answers were simulated or mocked.
- Live website events BLOCKED. No customer website was connected. Signed calls came from the test runner on this computer.
- The browser flow inserted a verified website and plan, and set revoked access, directly in the test database. A refused token also has integration coverage with a mocked answer.
- Search data covers the whole property. Google does not link it to a campaign or lead. Only the top 500 pages and queries per day are kept.
- A visit that arrives after its lead does not change the lead.
- Reviews made before P10 have no tracked link.
- The longer address was not checked again against caption limits for WordPress and Instagram items.
- A request to the event address with a wrong signature still causes a short database lookup before it is refused. Put a rate limit in front of it before production.
- No remote CI run.

## Migration and rollback

Run pnpm migrate and pnpm generate. 0013_insights was applied to the local database. See [rollback](../../database.md#migration-0013_insights).

Owner accepted P10 locally.
