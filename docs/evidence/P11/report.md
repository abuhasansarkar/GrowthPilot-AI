# P11 billing and customer lifecycle - 2026-12-25

Local PASS on phase/p11. P10 accepted at 7670d86. Open [Workspace](http://127.0.0.1:3000/workspace) as an owner and choose Billing. Follow the [owner check](../../testing.md#p11-owner-check). See [assumptions](../../adr/0012-billing.md).

## Verification

pnpm verify passed with 69 unit, 42 integration and 17 browser tests, including Redis outage recovery, formatting, lint, strict type checking, production build and isolated restore. After adding a redirect and audit scenario, lint and typecheck ran again and both billing browser tests passed. Total across runs is 129 distinct tests. Local dependency audit reported no known vulnerabilities. No remote CI run.

- Expected one final credit winner. Observed one successful transaction and one rejection. Failed generation left usage at zero.
- Expected no entitlement from a redirect or delayed checkout. Trial persisted until reconciliation. A forged HTTP signature returned 403. The database handler refused out-of-order state. Replay kept one invoice.
- Verified upgrade preview, next-cycle downgrade, grace, renewal, cancellation, refund and trial expiry. After term end campaign POST returned 403 and workspace.json remained downloadable. Deletion request was recorded only.
- Diagnostics shortened the workspace ID. Audit rows confirmed support, replay and reconciliation. Viewer could not read events and a nonmember could not read the entitlement.
- [Mobile](billing-360.png), [tablet](billing-768.png) and [desktop](billing-1440.png) had no horizontal overflow or automated axe violations in the captured state.
- Smoke passed through Next and Nest. Database, Redis and worker reported healthy. Migration replay through 0015 passed and restore matched billing and existing data. See [database rollback](../../database.md#p11-migrations-0014-and-0015).

## Scope and limits

Changes cover web billing and dashboard, API identity and workspace checks, planner, Studio and automation accounting, delivery checks, contracts, simulator, Prisma, migrations, infrastructure, CI evidence paths and tests. P09 automation test fixture isolation was corrected. Browser-side edits and local draft suggestions are unmetered. Export contains selected JSON records only.

External merchant sandbox and live billing BLOCKED. The local simulator does not process funds or issue tax invoices. No merchant account was activated. See [provider review](../../providers.md). Owner accepted local P11 on 2026-12-25.
