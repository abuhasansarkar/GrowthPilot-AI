# P04 campaign planner - 2026-12-25

Local Windows, Chrome, PostgreSQL, Redis and Mailpit. phase/p04 follows owner acceptance of P03 at 6894607. [Workspace](http://127.0.0.1:3000/workspace) and [login, fixture and click path](../../testing.md#p04-owner-check).

## Coverage

- Sample brief should yield four weeks and five export-only draft slots. Confirm lock persistence across regeneration and reload. Verify undo, duplication, cancellation and workspace isolation.
- Evaluate ten industry inputs, five sparse or conflicting inputs and five hostile pages. Reject missing CTA, unsupported channel, malformed JSON after a single repair, simultaneous conflicting times, insufficient budget and missing approved sources. A hostile policy override initially escaped the page filter. The regression passed after widening that check.
- Live OpenAI, paid usage, human scoring, external delivery and remote CI have not been run. Local passing tests do not establish model quality. Free-form instructions beyond supported field extraction remain in the saved command for manual review. The planner does not write articles, schedule publication or execute reporting.

## Files and recovery

Changes include apps/api/app.ts and planner.ts, workspace dashboard and plan route, packages/contracts/planner.ts and providers/planner.ts, crawl filter, Prisma schema and migration, environment example, launcher, restore and migration checks, CI evidence paths, unit and browser tests, README and docs. Run pnpm migrate and pnpm generate before build. Migration 0006 adds campaigns without modifying existing rows. To revert, stop services and run 6894607 with its matching generated client while retaining the additive table. Restore a verified backup to a separate database if a schema reversal is needed. Reconcile newer campaign data before cutover.

## Results

Chrome successfully saved the brief, rejected a four-credit budget, accepted five, rendered five slots, moved and locked the Facebook date, regenerated week two and preserved the lock across reload. Undo restored the previous goal. The duplicate was cancelled and the other workspace returned no campaigns. No detected axe violations or horizontal overflow at [360 px](planner-360.png), [768 px](planner-768.png) or [1440 px](planner-1440.png). Disposable migration replay verified the owner could see only their workspace row and a nonmember saw zero. Local evaluations passed 20/20 as part of the unit suite.

Local PASS. pnpm verify passed formatting, ESLint, strict types, 36 unit, 15 integration, production builds, 14 browser tests including Redis recovery and isolated database restore. Dependency audit reported no known vulnerabilities.

Owner accepted P04 locally.
