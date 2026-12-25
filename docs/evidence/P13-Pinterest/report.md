# P13 Pinterest simulator - 2026-12-25

Threads local acceptance at da5bd26. Branch phase/p13-pinterest on Windows. Local-only scope while paid validation is pending. No Pinterest account, OAuth consent, external Pin, secret change or spend.

Open [Workspaces](http://127.0.0.1:3000/workspace) and follow the [owner check](../../testing.md#p13-pinterest-owner-check). Decision record: [ADR 0018](../../adr/0018-pinterest.md). Provider facts: [Pinterest](../../providers.md#p13-pinterest-simulator---2026-12-25).

## Results

| Expected                     | Actual                                                                                                         | Gate |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------- | ---- |
| Image required               | Without a tall image the submit button was disabled and the API returned 400                                   | PASS |
| Tall graphic in Studio       | The preview was 1500 pixels high, and the saved JPEG was 1000 by 1500 with the approved alt text               | PASS |
| Approved board only          | Sending returned 409 while the other board was connected                                                       | PASS |
| No sending before approval   | 409                                                                                                            | PASS |
| Separate title and link      | Both matched the approved values and the description had no link                                               | PASS |
| Two sends at the same moment | Both answered and one Pin was stored                                                                           | PASS |
| Limit per board              | Two requests for the last place returned one 201 and one 409                                                   | PASS |
| Revoke and reconnect         | Verification returned 409 after revoking and worked again after reconnecting                                   | PASS |
| Another workspace or network | 404 from another workspace. 409 from the LinkedIn address. A LinkedIn account on a Pinterest item returned 403 | PASS |
| Lead attribution             | One lead for Pinterest and none for LinkedIn                                                                   | PASS |
| Database access              | Reviewer, nonmember and foreign workspace saw no rows in either table                                          | PASS |
| Older campaigns              | A brief without a Pinterest count still compiled                                                               | PASS |

Screens of the queue: [1440 px](pinterest-1440.png), [768 px](pinterest-768.png), [360 px](pinterest-360.png). Screens of Studio: [1440 px](pinterest-studio-1440.png), [768 px](pinterest-studio-768.png), [360 px](pinterest-studio-360.png). No detected axe violations or horizontal overflow.

## Tests

Local PASS. 165 tests: 94 unit, 46 integration, 25 browser, all on the final build. Production build, strict TypeScript, lint, formatting, migration replay 0001 to 0020, Redis recovery and isolated restore passed. pnpm audit reported no known vulnerabilities. Integration tests ran in two temporary databases, which were removed.

## Limits

- Live Pinterest BLOCKED. App access, review and price are not verified.
- The tall-only image and three Pins per day are simulator rules.
- No video, carousels, board sections, secret boards, scheduling, batches, editing, deletion or analytics from Pinterest.
- The website, plan and leads in the browser test are fixtures.

## Migration and rollback

0020_pinterest_demo is applied to the local database. See [rollback](../../database.md#p13-migration-0020_pinterest_demo).

Owner accepted Pinterest locally on 2026-12-26 and requested a live draft on a WordPress staging site.
