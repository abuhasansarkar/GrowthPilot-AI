# Local release review

Use fictional customers and the local preview only. See the [phone client](../../MOBILE.md), [workflow builder](../../qa/JOURNEYS.md) and [decision](../../adr/0043-branches-and-retries.md).

## Test paths

1. Sign in → Settings → Devices. A phone signs in with a verification code, reads its workspace, reviews tasks and is signed out remotely. An invalid token cannot fall back to a web cookie.
2. Workspace → Automation → Workflow builder → Condition. Add two thresholds above the minimum. In a dry run a $900 opportunity with a $500 minimum, $850 branch and $1,500 branch selects the first branch. An invalid order is rejected. The selected instructions persist to the worker. B2C still requires owner approval. View [360 px](branches-360.png), [768 px](branches-768.png) and [1440 px](branches-1440.png).
3. The task page uses a strict cursor and returns at most 50 rows, default 20. Editors receive their assignments. A stale revision returns 409. Facts use a quoted revision and return 412 if the fact changed.
4. Repeat an eligible write with the same key in the same session. An identical request gets the first answer. A changed payload or precondition gets a mismatch. A different session or role requires a refresh. Do not keep real credentials in test output.
5. Use the local billing simulator. One signed event is applied, a second copy is marked duplicate and the invoice count stays at one.
6. Compare the response shape with the running server. `pnpm api:export` produces the schema and index in `.local`. `node infra/contract-report.mjs <log>` compares JSON responses recorded under `CONTRACT_LOG`. A missing observation differs from a schema mismatch. Files and redirects have separate media or header assertions.

## Verification on 2026-12-31

| Check                         | Observed locally                                                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build and static checks       | API and web builds, strict TypeScript, lint, formatting and launch configuration check passed                                                                                                                            |
| Unit tests                    | 246 passed                                                                                                                                                                                                               |
| Integration tests             | 139 passed across two groups of 34 and 105                                                                                                                                                                               |
| Browser                       | 63 passed on Chrome in 12.4 minutes, including the Redis outage and recovery. After the last fact revision and mobile changes, the affected Brand Hub and mobile scenarios were run again and both passed.               |
| Mobile client                 | Tested against the running server from Node with a test store. MFA, monthly B2B and B2C figures, workflow dry run and draft, compact tasks, session revocation and handoff all passed.                                   |
| [API inventory](api-index.md) | 146 documented operations. 123 declare bearer access, 72 advertise optional replay. 4,491 answers across all 138 JSON operations matched, with zero schema mismatches.                                                   |
| Other eight operations        | Three redirect destinations, plain text preview, rendered PNG, PNG and JPEG review variants, approved JPEG media and CSV attachment checked separately. The media and channel fixtures use test doubles and local files. |
| Local pilot and smoke         | Local pages, anonymous access denial, Mailpit incident and recovery, health, readiness and both demo workspaces passed.                                                                                                  |

Two different test scopes are recorded here. The full browser pass used the production web build and the matching local API at that stage. Its browser results were supplemented by targeted checks on the last API build. The contract comparisons include integration routes, browser runs and local health checks. A route with several response variants can have branches that require live configuration.

## Infrastructure

A local database backup was taken before deploying migration 0038 to the loopback QA database. The migration rehearsal preserved the prior workspace, checked 29 tenant tables and verified phone isolation. A separate restore matched the contents of 84 public tables. The backup is excluded from source control. See [database rollback guidance](../../database.md#migration-0038_app_devices).

The first operations check reported seven refused authentication requests during tests that included intentional refusals. Aggregate monitoring stores no identities or paths, so these counts cannot identify individual causes. The next five-minute window contained four refusals and two readiness errors during test restarts. No threshold or stored count was changed. The monitor reported no active issues, zero lag and no uncertain deliveries. The local preview was restarted without comparison logging and passed smoke checks.

## Human checks still open

- With a physical keyboard and a screen reader, move through the form, add a branch, move focus to the threshold error and dry-run results, then switch workspace and verify unsaved-change warnings. Record the browser, assistive technology, result and any missing announcements.
- Use an installed Expo build on both platforms for link handoff, secure storage, expiry, remote sign-out, weak connectivity and notification delivery. Local HTTP and browser checks cannot establish those results.
- Keep production credentials and live switches outside this review. The owner still has to review model outputs and accept the pilot. Hosted recovery, delivery and provider approvals require their own evidence.
