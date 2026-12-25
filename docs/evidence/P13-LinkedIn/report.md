# P13 LinkedIn simulator - 2026-12-25

Instagram local acceptance at 13ee755. Branch phase/p13-linkedin on Windows. Local-only scope while paid validation is pending. No LinkedIn app, OAuth consent, external post, secret change or spend.

Open [Workspaces](http://127.0.0.1:3000/workspace) and follow the [owner check](../../testing.md#p13-linkedin-owner-check). Decision record: [ADR 0015](../../adr/0015-linkedin.md). Capabilities: [provider matrix](../../providers.md#p13-linkedin-simulator---2026-12-25).

## Results

| Expected                     | Actual                                                                                                 | Gate |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ | ---- |
| Approved author only         | A company post was refused with 409 while the member account was connected                             | PASS |
| Exact approved content       | The saved post had the approved text and a link with utm_source=linkedin                               | PASS |
| No sending before approval   | An unapproved version returned 409                                                                     | PASS |
| Two sends at the same moment | Both answered and one post was stored                                                                  | PASS |
| Optional image               | One 1200 by 630 JPEG with the approved alt text. A text post stored no image                           | PASS |
| Limit per author             | Two requests for the last place returned one 201 and one 409. The other author still had its own limit | PASS |
| Revoke and reconnect         | Verification returned 409 after revoking and worked again after reconnecting                           | PASS |
| Another workspace or network | 404 from another workspace. 409 from the Instagram address                                             | PASS |
| Database access              | Reviewer, nonmember and foreign workspace saw no rows in either table                                  | PASS |

Screens: [1440 px](linkedin-1440.png), [768 px](linkedin-768.png), [360 px](linkedin-360.png), with no detected axe violations or horizontal overflow.

## Tests

Local PASS. 147 tests: 80 unit, 46 integration, 21 browser, all on the final build. Production build, strict TypeScript, lint, formatting, migration replay 0001 to 0017, Redis recovery and isolated restore passed. pnpm audit reported no known vulnerabilities.

Integration tests ran in two temporary databases, which were removed. The Redis test ran alone after the other browser tests.

## Limits

- Live LinkedIn BLOCKED. App access, permissions, API version, quotas, price and commercial eligibility are not verified.
- The three-post limit and the 3,000 character limit are simulator rules, not confirmed LinkedIn limits.
- No scheduling, batches, reminders, editing, deletion, comments or analytics for LinkedIn.

## Migration and rollback

0017_linkedin_demo is applied to the local database. See [rollback](../../database.md#p13-migration-0017_linkedin_demo).

Owner accepted LinkedIn locally on 2026-12-25. This does not authorize live access or posting.
