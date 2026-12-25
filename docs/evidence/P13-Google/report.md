# P13 Google Business Profile simulator - 2026-12-25

LinkedIn local acceptance at c055645. Branch phase/p13-google-business on Windows. Local-only scope while paid validation is pending. No Google Business account, OAuth consent, external post, secret change or spend.

Open [Workspaces](http://127.0.0.1:3000/workspace) and follow the [owner check](../../testing.md#p13-google-business-owner-check). Decision record: [ADR 0016](../../adr/0016-google-business.md). Provider facts: [Google Business Profile](../../providers.md#p13-google-business-profile-simulator---2026-12-25).

## Results

| Expected                            | Actual                                                                                                      | Gate |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---- |
| Approved location only              | Sending returned 409 while the other location was connected                                                 | PASS |
| No sending before approval          | 409                                                                                                         | PASS |
| Link in the button, not in the text | The saved address matched the approved one and the text had no link                                         | PASS |
| Two sends at the same moment        | Both answered and one post was stored                                                                       | PASS |
| Optional image                      | One 1080 square JPEG with the approved alt text. A text post stored no image                                | PASS |
| Limit per location                  | Two requests for the last place returned one 201 and one 409                                                | PASS |
| Revoke and reconnect                | Verification returned 409 after revoking and worked again after reconnecting                                | PASS |
| Another workspace or network        | 404 from another workspace. 409 from the LinkedIn address. A LinkedIn account on a Google item returned 403 | PASS |
| Lead attribution                    | One lead for Google Business and none for LinkedIn                                                          | PASS |
| Database access                     | Reviewer, nonmember and foreign workspace saw no rows in either table                                       | PASS |
| Older campaigns                     | A brief without a Google Business count still compiled                                                      | PASS |

Screens: [1440 px](google-1440.png), [768 px](google-768.png), [360 px](google-360.png), with no detected axe violations or horizontal overflow.

## Tests

Local PASS. 153 tests: 84 unit, 46 integration, 23 browser, all on the final build. Production build, strict TypeScript, lint, formatting, migration replay 0001 to 0018, Redis recovery and isolated restore passed. pnpm audit reported no known vulnerabilities. Integration tests ran in two temporary databases, which were removed.

## Full browser pass

One temporary Chrome script used a new account on http://127.0.0.1:3000 and went through every page. All 29 steps passed on the final build, with no page errors, broken links, detected axe violations or horizontal overflow. The script was removed afterwards.

Click path: home, policies, register, verify, MFA, workspace, brand scan, SEO, plan, Studio, Instagram graphic, approval queue, all five channels, calendar, automation, insights, billing, client portal, team, sign out and sign in. Editor, reviewer and viewer accounts then opened every page.

| Found                                                                 | Fixed                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------- |
| Pages a role cannot open said Forbidden, some still marked as loading | They say access is missing and to ask the workspace owner |
| Campaign planner had no page frame or way back when access was denied | Normal page with a link back to the workspace             |
| Billing had no page heading when access was denied                    | Heading added                                             |
| Studio said the character count included the link for Google Business | It says the link is not counted                           |
| Home listed three channels                                            | It lists all five                                         |
| Automation gave a misleading reason when nothing was due              | It says no new items fall in the next seven days          |
| The browser tab icon was missing                                      | Icon added                                                |

tests/access.spec.ts now covers the icon, home channels, Studio label and every page for each role. The automation wording has no test of its own.

Still open, both minor: every page has the same browser tab title, and the calendar does not move to the month of a newly scheduled item.

## Limits

- Live Google Business Profile BLOCKED. API access, price, text length and photo rules are not verified.
- The limits of 1,500 characters and three posts per day are simulator rules.
- Google's review of posts, rejection and archiving are not simulated.
- A live photo needs a public address. Studio graphics are private.
- No offers, events, other buttons, scheduling, batches, editing, deletion or analytics from Google.
- The website, plan and leads in the browser test are fixtures.

## Migration and rollback

0018_google_demo is applied to the local database. See [rollback](../../database.md#p13-migration-0018_google_demo).

Owner accepted Google Business Profile locally on 2026-12-25 and requested Threads local.
