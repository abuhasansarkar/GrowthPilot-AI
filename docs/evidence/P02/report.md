# P02 Â· Website and Brand Hub Â· 2026-12-25

Local Windows checkout on phase/p02 after owner acceptance of P01 at 6ed4aeb. Node 26.13.0, pnpm 10.34.10, Docker PostgreSQL and Redis, Mailpit and Chrome. Owner accepted P02 locally. No deployment, paid action or live website crawl.

| Check                 | Expected and observed                                                                                                                                                                                                   | Gate    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Local verification    | 21 unit, 15 integration and 14 browser tests passed. Strict TypeScript, lint, formatting and production builds completed.                                                                                               | PASS    |
| Ownership and consent | Unverified scan rejected with 403. Missing consent rejected with 400. Local proof verified and a real BullMQ worker completed the simulated website scan.                                                               | PASS    |
| Fixture               | Three readable pages yielded seven pending suggestions. Four URLs were blocked or skipped for robots restrictions, redirect, non-HTML content and misleading instructions. No trusted facts were created automatically. | PASS    |
| Review                | Confirmed driveway cleaning and locked Tampa. Edits to voice, rejected audience, approval and lock remained after a second scan and reload. No duplicates. Stale and locked edits denied.                               | PASS    |
| Manual and isolation  | Blank second workspace received a manual fact with reference and .txt import. No first workspace facts. Editor site creation denied. Cross-workspace fact ID returned 404.                                              | PASS    |
| DB controls           | Replayed migrations 0001 through 0004. Nonmember and foreign workspace contexts returned zero sites. Cross-tenant site reference and last-owner deletion both failed.                                                   | PASS    |
| Browser               | Axe and overflow checks at 360, 768 and 1440. P00 and P01 regressions, including Redis outage and recovery, exercised.                                                                                                  | PASS    |
| Live                  | No owner-controlled HTTPS origin with a deployed challenge was provided. No live Google test, external provider approval or remote CI run.                                                                              | BLOCKED |

## Reproduce

1. Open [private workspace](http://127.0.0.1:3000/workspace). Use your local verified owner account or [register](http://127.0.0.1:3000/account) using a fictional email and [Mailpit](http://127.0.0.1:58025). Set up MFA before creating a workspace. There is no shared login.
2. Choose **Open Brand Hub â†’ Use local demo site â†’ Add site**. Select **Verify ownership**, grant consent and select **Scan website**. The sample hostname has simulated responses. The queue, API, database and browser are real local services.
3. Inspect the partial status and review the seven facts. Confirm the offer and location, lock Tampa, change the tone and **Rescan website**.
4. In another workspace use **Add manual source** and check the original source label.

[Mobile](brand-360.png) Â· [Tablet](brand-768.png) Â· [Desktop](brand-1440.png)

Changed areas include apps/web/app/workspace, apps/api, apps/worker, packages/contracts, packages/providers, packages/db, infra, tests, pnpm dependencies, CI and documentation. See [migration and rollback](../../database.md), [architecture decision](../../adr/0003-brand-hub.md), [known limitations](../../providers.md) and [fixes](../../bugs.md). The English rule-based parser does not execute JavaScript or invoke AI. Public transport validation is covered with local inputs. Live TLS and domain control remain unverified.

Final pnpm verify returned exit 0. Restore comparison included all rows in workspaces, sites, crawl_runs, pages, brand_facts and brand_versions. pnpm audit reported no known vulnerabilities.
