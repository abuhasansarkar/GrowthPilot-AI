# Workflow and retention review

This review follows the [B2B and B2C release order](../../B2B-B2C-PLAN.md) on phase/ui-refresh. It covers local behavior. Nobody has approved a deployment or authorized live customer activity.

## How to reproduce

Open [GrowthPilot](http://127.0.0.1:3100/account) → owned workspace → Automation → Workflow builder. Select a template, click each of the five steps, choose Dry run, save the draft and enable it for fictional CRM records. Use Activity to approve, cancel or complete a task. An editor can see their assignment under Tasks. Use only generic instructions because the editor sees that field. The API is on port 4106. The work queue has no route to send a customer message.

## Plan and implementation

| Step                 | Review and remaining work                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Private pilot        | Offline validation, public registration checks and local incident rehearsal remain separate from a real invitation list.                                                                                                        |
| Monthly performance  | Owner snapshots stay separate from the receipt ledger. CRM and imported costs require explicit reconciliation.                                                                                                                  |
| CRM                  | Buyer counts now agree between sales and retention. Actual processor receipts, other currencies and live settlement remain outside this local check.                                                                            |
| Workflows            | Verify roles, suppression, receipt history, worker scheduling, retry and batch performance below. The editor is a five-step template builder with one condition path. A general branching workflow engine is outside this test. |
| Marketing decisions  | The CMO desk and experiment tests run against fixtures. Human assessment of model quality is still needed.                                                                                                                      |
| Agency and economics | Tests cover report sharing, workspace separation, tasks, ad costs and strategy. Import files and ad previews do not prove live advertising.                                                                                     |
| Release              | Added response documentation for the automation and portal routes, worker scale checks, migration fixtures and fresh regressions. Human screen-reader checks and recovery on a hosted environment remain open.                  |
| Live pilot           | Closed. The [owner checklist](../../OWNER-CHECKLIST.md) and separate live checks still apply.                                                                                                                                   |

## Reproduced issues and fixes

- Removing editor access previously left active workflows waiting for another sales event. A role change or removal now pauses affected workflows and cancels their pending tasks within the membership transaction.
- A paused workflow previously kept an open review after the buyer opted out. Suppression now cancels waiting, review and assigned tasks immediately, including paused workflows. A separate worker check clears the queue asynchronously. Tests check both the immediate state and the eventual result.
- After returning an order a repeat buyer could enter onboarding again. The buyer filter now counts distinct historically paid orders. Returned and fully refunded orders remain ineligible triggers.
- The original large-workspace enrollment exceeded the database transaction window. The worker now reuses dates within each check, inserts and updates in bounded groups of 500 and retains the workspace transaction and lease guards.
- The test at 08:59, 09:00 and a simulated refund verifies that a stale lease cannot release a task, one review opens in business hours, the second waits seven days and both are cancelled after a full refund.

## Evidence collected

- The older seeded database was upgraded to 0037 and 29 workspace tables were checked. The previous workspace was retained. A backup was saved locally before applying the migration to the QA database. An independent restore of the updated database matched 83 public tables.
- The scale fixture uses 2,000 customers, 5,000 sales, 10,000 entries, 3,000 cost rows and 20,000 events. The first successful run after batching enrolled 2,882 tasks in 731 ms. The slowest of five repeat evaluations was 428 ms. The test removed the fictional workspace and checked 76 tenant tables for leftovers. The number of matches can vary between seeded runs.
- Local unit suite 232 passed. Local integration suite 106 passed. TypeScript, lint, formatting, API and web builds passed. The offline launch inventory still lists external dependencies.
- Added documented success responses for twelve operations across the client portal, automation, follow-up, CRM and inbox. [Remaining route inventory](response-inventory.md).

- Fourteen targeted Chromium tests passed. Coverage includes private pilot, CMO desk, campaign assistant, spend, sharing, monthly reporting, sales conflicts, agency permissions, CRM sync, email preference, inbox moderation, both workflow cases, 12 viewport sizes and the end-to-end sales path. The entire browser suite was not rerun. Builder accessibility and page width were checked at 360, 768 and 1440 px.
- [Mobile](journeys-builder-360.png) · [Tablet](journeys-builder-768.png) · [Desktop](journeys-builder-1440.png)
- The delivery monitor found two synthetic Threads failures left by the provider tests. The test now closes only the identified simulated publication after asserting the uncertain state, retry protection and pause behavior. It also checks that another workspace cannot clear the fixture. No service was contacted, no post retried and no alert threshold changed.

See [decision 0041](../../adr/0041-journey-guards.md) for rollback and scope.
