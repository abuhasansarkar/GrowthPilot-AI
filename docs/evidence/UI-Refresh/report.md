# Interface refresh - 2026-12-27

Branch phase/ui-refresh, based on the uncommitted WordPress staging work. Windows, local simulators only. No external site, spend or publishing. See [ADR 0020](../../adr/0020-interface.md).

## Problems found first

| Problem                                                           | Result                                                          |
| ----------------------------------------------------------------- | --------------------------------------------------------------- |
| No menu inside a workspace. Every page needed a trip back to Home | One sidebar, or a menu on a phone                               |
| Home mixed links, team and security, and showed no pending work   | Counts, review list, next posts and setup steps                 |
| Seven connection panels stood above the review queue              | Only the connection of the selected channel                     |
| Calendar details opened below the grid                            | A panel beside the grid                                         |
| Raw values such as in_review, TRIAL / trial and ISO dates         | Plain labels and dates                                          |
| Insights had numbers without a trend                              | Chart by day or week, date presets and the same data as a table |
| No Studio list, Settings page or styled error page                | Added                                                           |
| Planner and Billing showed errors in the success style            | Errors are red and announced as alerts                          |

Page height in pixels, measured with a seeded workspace:

| Page                           | Width | Before | After |
| ------------------------------ | ----- | ------ | ----- |
| Approvals with a selected item | 1440  | 4623   | 1812  |
| Approvals with a selected item | 390   | 6105   | 3218  |
| Planner                        | 390   | 4391   | 3878  |

## Defects found while testing

- A date near New Year used the UTC year instead of the workspace year. A unit test failed first.
- With reduced motion switched on, the menu appeared in stages. Motion is now fully off in that mode.
- The calendar panel covered the Month, Week and List buttons at 1440 px. The page now makes room.
- Empty pages skipped a heading level. The axe check found it.
- Channel icons added their letter to form labels. The letter is now drawn by CSS.

## Tests

Local PASS, against a production build in a separate copy with its own database, Redis, inbox and ports.

| Check                                  | Expected                                                   | Actual                |
| -------------------------------------- | ---------------------------------------------------------- | --------------------- |
| Unit                                   | All pass                                                   | 110 passed            |
| Integration                            | All pass                                                   | 47 passed (26 and 21) |
| Browser                                | All pass                                                   | 34 passed             |
| Layout                                 | No sideways scroll at 12 widths from 320 to 2560 px        | 0 px on every page    |
| Accessibility                          | No axe finding at 360, 768 and 1440 px                     | None                  |
| Roles                                  | Editor, reviewer and viewer get a clear page or a way back | PASS                  |
| Redis stop and return                  | Degraded, then healthy                                     | PASS                  |
| Restore                                | Rows match                                                 | PASS                  |
| Format, lint, strict TypeScript, build | Clean                                                      | Clean                 |

The browser specs ran in groups, not as one pnpm verify command. Running three groups at once reached the sign-up rate limit. The affected specs passed when repeated, and the last complete round had no failure. The integration run came before the final CSS-only change.

Specs were changed where a control moved or a label became plain text. Each check still asserts the same behavior. New: tests/shell.spec.ts and tests/screens.test.ts.

## Second check with demo businesses

`pnpm demo:data` created three businesses through the running app. All pages were opened as owner, editor and client at 1440 and 390 px: 112 captures, no sideways scroll, no axe finding and no script error. Pages that a role may not open returned 403, as expected.

Problems found and fixed:

- Published and scheduled posts still read Approved in the queue. They now show the delivery status.
- An item waiting for another person looked like the owner had to act. Home and the queue now name who is expected to decide.
- Times followed the browser. They now follow the workspace time zone.
- ISO dates remained in Insights, Billing and Automation.
- Long text boxes needed inner scrolling, and Planner goals were cut off.
- The simulated Facebook connection expired after one hour. It now lasts 30 days. Live connections are unchanged.

After the last change, a minimum height for text boxes, the build, format, lint, types, restore check and the layout, shell and access specs were repeated. The other suites ran just before it.

Captures: [home](demo/home-1440.png), [approvals](demo/reviews-1440.png), [insights](demo/insights-1440.png), [studio](demo/studio-1440.png).

## Click path

1. Sign in and open Home. Follow **Waiting for review**.
2. In the sidebar open **Content Studio**, choose a campaign, then **Send for review**.
3. In **Approvals** pick a post, read the exact content and decide in the bar at the bottom.
4. In **Calendar** schedule it, then open it to change the time.
5. At 360 px open the menu and choose **Settings**.

## Screens

[Home](home-1440.png), [phone home](home-360.png), [phone menu](menu-360.png), [approvals](review-1440.png), [calendar](calendar-1440.png), [insights](insights-1440.png), [studio](studio-1440.png), [settings](settings-1440.png). Earlier versions are in [before](before/).

A full-page capture shows sticky bars at one scroll position. In the browser they follow the screen.

## Gates

- Local: PASS. Owner acceptance is pending.
- Live: not authorized and not tested.
- Firefox and WebKit were not run for this change.

## Rollback

No migration. Restore apps/web, packages/ui, tests, package.json and pnpm-lock.yaml, then run pnpm install.
