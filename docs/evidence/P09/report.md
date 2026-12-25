# P09 agency, notifications and approval rules - 2026-12-25

Local Windows checkout on phase/p09 after P08 acceptance at b45ea08. PostgreSQL, Redis, BullMQ, Mailpit and Chrome. Start at [Workspace](http://127.0.0.1:3000/workspace) and follow the [owner check](../../testing.md#p09-owner-check). Decision record: [ADR 0010](../../adr/0010-agency.md).

## Results

The browser flow used separate signed-in accounts for the owner, editor, client and an outsider.

| Expected                                                                  | Actual                                                                                   | Gate |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---- |
| Editor proposes, client requests changes, editor revises, client approves | Completed. The client saw what changed between versions                                  | PASS |
| Owner pauses the batch and scheduled jobs stay held                       | A due job was not sent while paused. It was confirmed after resume                       | PASS |
| Show only the assigned client                                             | One workspace and one item listed. The other workspace returned 404                      | PASS |
| Forwarded invitation opened by another verified account                   | Denied with 403                                                                          | PASS |
| Concurrent edits                                                          | Old review and batch revisions returned 409                                              | PASS |
| One changed item in a group approval                                      | 409 and none approved                                                                    | PASS |
| Removing the reviewer                                                     | Portal, notices and reviews returned 404. A reviewer role change blocked a due item      | PASS |
| No background bypass                                                      | Authorizing before approval scheduled nothing. A different hash was refused              | PASS |
| Weekly rule                                                               | Drafts in review only, no duplicates on a second run, cap respected, continued next plan | PASS |
| Paused or revoked rule, owner without MFA, missing reviewer               | No drafts. Unsafe rules paused with a reason. Existing drafts kept                       | PASS |
| New time with a separate client                                           | Waited until the signed-in client confirmed                                              | PASS |
| Digest, quiet hours and instant mail                                      | Grouped and held in quiet hours. Refused mail was retried. Nothing sent after removal    | PASS |
| Cost excluded                                                             | The portal response has no cost, credit or email address                                 | PASS |

Screens: [portal 1440 px](portal-1440.png), [portal 360 px](portal-360.png), [automation 768 px](automation-768.png), [clients 360 px](clients-360.png). Checked at 360, 768 and 1440 px with no detected axe violations or horizontal overflow.

## Tests

Local PASS. 100 tests: 58 unit, 27 integration, 15 browser. Lint, strict TypeScript, build, migration replay 0001 to 0012, Redis recovery, isolated restore and formatting passed. pnpm audit reported no known vulnerabilities. The steps of pnpm verify were run individually.

## Limits

- Live email BLOCKED. Mail goes only to the local inbox. Production needs a verified sender.
- Live delivery BLOCKED. Facebook sends were simulated. No remote CI run.
- The browser flow inserted a verified website and plan in the test database. Scanning and planning are covered by the Brand Hub flow. Due times were moved instead of waiting.
- Clock-change and digest timing have unit coverage. Quiet hours also have an integration test.
- Rule drafts come from templates. No model writes or approves them.
- An email can be lost if the worker stops while sending it. The in-app notice remains.
- WordPress items can join a batch only after a simulated staging draft exists.

## Migration and rollback

Run pnpm migrate and pnpm generate. 0012_agency was applied to the local database. See [rollback](../../database.md#migration-0012_agency).

Owner accepted P09 locally on 2026-12-25. This does not authorize live delivery or email.
