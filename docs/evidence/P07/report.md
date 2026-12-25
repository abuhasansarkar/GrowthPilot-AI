# P07 social delivery - 2026-12-25

Local Windows checkout on phase/p07 follows P06 local acceptance at 0488072. Open [Account](http://127.0.0.1:3000/account), register a local owner, verify in [Mailpit](http://127.0.0.1:58025), enroll MFA and open [Workspace](http://127.0.0.1:3000/workspace). Use the Harbor Wash walkthrough through Studio. See [P07 steps](../../testing.md#p07-owner-check) and [Meta setup](../../providers.md#p07-facebook-pages).

## Gates

Live verification BLOCKED. No configured Meta app credentials, token key, workspace or test Page binding. No live consent, independent provider inspection, external send, remote CI run, Instagram integration or commercial access verification. A simulated receipt is local evidence only.

## Files and recovery

API app, identity, social and reviews controllers, web review queue and Facebook controls, shared social and review contracts, provider config and Facebook transport, Prisma migration/schema, environment example, launcher, CI evidence, migration/restore checks, tests, README and guides changed. Run pnpm migrate and pnpm generate. Disposable replay of 0001 through 0010 confirmed owner visibility and denied reviewer and foreign workspace access. Disable both send flags, stop services and reconcile unknown outcomes before rolling back. Keep additive connection data and key. A P06 application rollback must keep social-reviewed items out of old workflows. Recover from a verified backup in an isolated database and reconcile later reviews and receipts before any cutover. Never roll back a provider post automatically.

## Observed results

- Chrome consumed the simulated callback once and rejected replay with 400. The selected Page reported healthy. Wrong Page delivery returned 409. Reconnecting the original Page allowed one approved single-photo send.
- A repeated request returned the same receipt and history contained one send. Receipt JSON download, disconnect, reconnect and simulated revocation passed. Another workspace had no connection. No axe violations or horizontal overflow were detected at [360 px](facebook-360.png), [768 px](facebook-768.png) and [1440 px](facebook-1440.png).
- A mocked Graph transport exercised the link payload and normalized ID/permalink. Unit tests checked denied scope, missing task, expired token, rate limit, rejected image, wrong Page, unsupported Instagram and encrypted grant isolation. No provider response was used as live proof.

## Interrupted delivery

Before the fix, a review left in sending by a stopped process had no recovery path. The new browser regression failed at that point, and two new unit tests failed because the rules did not exist. After the fix:

| Expected                                                    | Actual                                                 | Gate |
| ----------------------------------------------------------- | ------------------------------------------------------ | ---- |
| A one-minute-old send cannot be released                    | 409, no release button                                 | PASS |
| A send older than five minutes can be released by the owner | Status became uncertain, nothing was resent            | PASS |
| Not on the Page allows one new send                         | One simulated receipt, one send in history             | PASS |
| Found on the Page closes the delivery                       | Published without a receipt, resend returned 409       | PASS |
| Releasing a WordPress delivery keeps its post ID            | Uncertain with the same ID, Page outcomes returned 409 | PASS |
| Other workspace and editor are denied                       | 404 and 403                                            | PASS |

The interruption was created by editing the test's own review row in local PostgreSQL. No process was killed during a send. The rule for late provider results has unit coverage only. Screens: [360 px](reconcile-360.png), [768 px](reconcile-768.png), [1440 px](reconcile-1440.png), with no detected axe violations or horizontal overflow. No migration was added for this fix. To roll it back, revert the application code.

## Result

Local PASS. Formatting, ESLint, strict TypeScript, 48 unit, 15 integration and 14 browser tests, production build, Redis recovery, disposable migration replay and isolated restore passed. The steps of pnpm verify were run individually, not as one command. pnpm audit reported no known vulnerabilities. Live gates remain BLOCKED. Owner accepted P07 locally. This does not authorize live delivery.
