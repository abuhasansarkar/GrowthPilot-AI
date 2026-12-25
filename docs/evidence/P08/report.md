# P08 calendar and automation - 2026-12-25

Local Windows checkout on phase/p08 after P07 acceptance at 558284c. PostgreSQL, Redis, BullMQ, Mailpit and Chrome. Start at [Workspace](http://127.0.0.1:3000/workspace) and follow the [owner check](../../testing.md#p08-owner-check). Decision record: [ADR 0009](../../adr/0009-calendar.md).

## Results

| Expected                                                                               | Actual                                                                                          | Gate |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---- |
| Three jobs, one cancelled, worker killed and restarted                                 | A real worker process was killed before the due time. Two new ones sent the other two once each | PASS |
| Two dispatchers and duplicated jobs                                                    | Ten deliveries, ten sends                                                                       | PASS |
| Worker stalls after sending begins                                                     | Uncertain, workspace paused, no resend. Late evidence then confirmed it                         | PASS |
| Revoked approval, cancelled item, expired Page, owner without MFA, over six hours late | None sent, each with its reason                                                                 | PASS |
| WordPress delay                                                                        | Linked post waited, then sent the confirmed address                                             | PASS |
| Rate limit                                                                             | Delay respected, stopped after five attempts                                                    | PASS |
| Skipped and repeated clock hours                                                       | Skipped rejected, repeated needs a choice, both UTC values correct                              | PASS |
| Pause and resume                                                                       | Nothing sent while paused, both confirmed after resume                                          | PASS |
| Drag, keyboard move, bulk cancel                                                       | Worked in Chrome                                                                                | PASS |
| New time with another reviewer                                                         | Waited for confirmation, unassigned confirmation returned 409                                   | PASS |
| Other workspace                                                                        | 404, and no rows visible under row policies                                                     | PASS |

Screens: [month 1440 px](calendar-1440.png), [week 768 px](calendar-768.png), [list 360 px](calendar-360.png). No detected axe violations or horizontal overflow.

## Tests

Local PASS. 89 tests: 54 unit, 21 integration, 14 browser. Lint, strict TypeScript, build, migration replay 0001 to 0011, Redis recovery, isolated restore and formatting passed. pnpm audit reported no known vulnerabilities. The steps of pnpm verify were run individually.

## Limits

- Live delivery BLOCKED. All sends were simulated or stubbed. No Meta app, test Page or remote CI run.
- Scheduled WordPress publishing works only in the simulation, because staging passwords are not stored.
- Due times and leases were moved in the test database instead of waiting. The kill test stopped the worker before the due time. A stall during sending was tested in one process.
- The reviewer confirmation was checked by reassigning the review in the database, not with a second signed-in reviewer.
- The clock-change choice has unit coverage, not a browser test.
- An uncertain WordPress delivery has no closing action. Idempotency-Key is not implemented.
- The target of 100 deliveries under load belongs to P12.

## Migration and rollback

Run pnpm migrate and pnpm generate. 0011_calendar was applied to the local database. See [rollback](../../database.md#migration-0011_calendar).

Owner accepted P08 locally. This does not authorize live delivery.
