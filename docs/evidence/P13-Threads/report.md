# P13 Threads simulator - 2026-12-25

Google Business Profile local acceptance at 0b5308e. Branch phase/p13-threads on Windows. Local-only scope while paid validation is pending. No Threads account, OAuth consent, external post, secret change or spend.

Open [Workspaces](http://127.0.0.1:3000/workspace) and follow the [owner check](../../testing.md#p13-threads-owner-check). Decision record: [ADR 0017](../../adr/0017-threads.md). Provider facts: [Threads](../../providers.md#p13-threads-simulator---2026-12-25).

## Results

| Expected                     | Actual                                                                                                       | Gate |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ | ---- |
| Approved profile only        | Sending returned 409 while the other profile was connected                                                   | PASS |
| No sending before approval   | 409                                                                                                          | PASS |
| 500 characters with the link | 100 emoji were refused with 400. A draft at exactly 500 passed and 501 failed                                | PASS |
| Same count after submission  | The count with a plain link equals the count with the tracked link                                           | PASS |
| Approved text and link       | The saved text ended with the approved tracked link                                                          | PASS |
| Two sends at the same moment | Both answered and one post was stored                                                                        | PASS |
| Optional image               | One 1080 square JPEG with the approved alt text. A text post stored no image                                 | PASS |
| Limit per profile            | Two requests for the last place returned one 201 and one 409                                                 | PASS |
| Revoke and reconnect         | Verification returned 409 after revoking and worked again after reconnecting                                 | PASS |
| Another workspace or network | 404 from another workspace. 409 from the LinkedIn address. A LinkedIn account on a Threads item returned 403 | PASS |
| Lead attribution             | One lead for Threads and none for LinkedIn                                                                   | PASS |
| Database access              | Reviewer, nonmember and foreign workspace saw no rows in either table                                        | PASS |
| Older campaigns              | A brief without a Threads count still compiled                                                               | PASS |

Screens: [1440 px](threads-1440.png), [768 px](threads-768.png), [360 px](threads-360.png), with no detected axe violations or horizontal overflow.

## Tests

Local PASS. 158 tests across runs: 88 unit, 46 integration, 24 browser, all on the final build. Production build, strict TypeScript, lint, formatting, migration replay 0001 to 0019, Redis recovery and isolated restore passed. pnpm audit reported no known vulnerabilities. Integration tests ran in two temporary databases, which were removed.

The first parallel run had two failures: a five-second timeout in tests/measure.test.ts and the sign-in rate limit in tests/billing.spec.ts. Both groups passed in full when rerun with less running beside them. The tests were not changed.

## Limits

- Live Threads BLOCKED. App Review, tester accounts, tokens and price are not verified.
- Three posts per day is a simulator rule. Meta allows 250.
- The two-step publishing of Meta is not simulated.
- A live photo needs a public address. Studio graphics are private.
- No replies, topic tags, carousels, video, scheduling, batches, editing, deletion or analytics from Threads.
- The website, plan and leads in the browser test are fixtures.

## Migration and rollback

0019_threads_demo is applied to the local database. See [rollback](../../database.md#p13-migration-0019_threads_demo).

Owner accepted Threads locally on 2026-12-25 and requested Pinterest local.
