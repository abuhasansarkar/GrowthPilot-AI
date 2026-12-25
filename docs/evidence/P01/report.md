# P01 · 2026-12-25 · Local PASS

Owner accepted P00 at 931150d. P01 snapshot on phase/p01. Windows, Node 26.13.0, pnpm 10.34.10, local Docker, Chrome. Zero live sends and no purchases.

| Check          | Observed                                                                                                                                                                      | Result  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| pnpm verify    | Exit 0. Prettier, ESLint, tsc, 6 unit, 14 integration, production build, 13 Playwright and isolated restore completed.                                                        | PASS    |
| Identity       | Signup, Mailpit verification, sign in/out, TOTP enrollment and challenge, reset and session revocation worked.                                                                | PASS    |
| Private brands | Selection survived immediate reload. Editor could read only Harbor. Search excluded North and direct private access returned 404.                                             | PASS    |
| Team           | Wrong recipient, replay, expiration, cancellation, unprivileged mutations, invalid role and wrong transfer password were denied. New MFA owner could remove the former owner. | PASS    |
| Accessibility  | Sign-in, workspace and P00 demo passed axe and width checks at 360, 768 and 1440. Keyboard tests included sign-in focus and demo workspace selection.                         | PASS    |
| Migration      | Temporary database retained the P00 profile through 0002. Direct last-owner deletion failed. Restore matched workspace rows.                                                  | PASS    |
| Operations     | PostgreSQL, Redis, independent worker, recovery after Redis stop and frontend smoke passed. pnpm audit reported no known vulnerabilities.                                     | PASS    |
| External       | Mailpit only. GitHub Actions and real delivery have no remote evidence.                                                                                                       | BLOCKED |

## Owner check

1. [Create an account](http://127.0.0.1:3000/account) with a unique test password. Open [Mailpit](http://127.0.0.1:58025) for verification.
2. Sign in, save recovery codes and confirm authenticator setup. Create Harbor Wash and North Studio.
3. Select Harbor Wash, invite an editor and accept in a separate browser profile with a verified matching email. Check that North Studio is absent.
4. Change role or remove access. Refresh the editor view. See [testing guide](../../testing.md) for recovery and transfer.

| Width | Account                     | Private workspace             |
| ----- | --------------------------- | ----------------------------- |
| 360   | [Mobile](account-360.png)   | [Mobile](workspace-360.png)   |
| 768   | [Tablet](account-768.png)   | [Tablet](workspace-768.png)   |
| 1440  | [Desktop](account-1440.png) | [Desktop](workspace-1440.png) |

Screenshots use generated addresses. Keep Mailpit private. The public sample dashboard is separate from private memberships. File downloads, tenant cache and business job endpoints are absent. Their URL probes returned 404. Isolation for future implementations remains unverified. No live service release or external identity provider was tested.

Changes span apps/api, apps/web, packages/contracts, packages/db, tests, infra, Compose, workflow, toolchain and docs. [Migration and rollback](../../database.md) · [Defect regressions](../../bugs.md) · [Access design](../../adr/0002-identity.md). Local P01 accepted on 2026-12-25.

## Google sign-in

33 local tests passed including four Google integration tests and one browser redirect test. Google code exchange, profile and browser consent are simulated. Live sign-in is blocked until server credentials and an authorized callback are configured. [Setup](https://console.cloud.google.com/auth/clients) and [simulated login screenshot](/docs/evidence/P01/google-button-simulated.png).
