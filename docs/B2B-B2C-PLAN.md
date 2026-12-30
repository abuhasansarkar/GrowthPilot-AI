# GrowthPilot AI • B2B and B2C release plan

## Product decision

Start with owner-led service businesses and agencies. Keep each workspace isolated, preserve the existing English interface, and leave multilingual work parked. A client reviewer sees assigned material only. An owner needs a traceable path from campaign to outcome. Treat product billing and customer marketing revenue as separate data. No live sends, ad spend, credentials, deployment or real customer data during local work.

## Inventory and gaps

| Area                  | Available today                                                                 | Missing evidence or functionality                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Business setup        | Team roles, workspaces, ownership, Brand Hub, verified facts, SEO and ideas     | Audience-specific playbooks, account hierarchy, consent lifecycle and onboarding for agency clients                                     |
| Planning and creation | Four-week plans, editing, local assistant, versions, assets                     | Human-rated quality, broader templates, experiment controls, source and cost evaluation with live models                                |
| Operations            | Approvals, client portal, queue, calendar, delivery recovery, weekly conditions | Cross-channel workflow editor, idempotent replay across integrations, validated publishing and disconnect                               |
| Customer journeys     | Local opt-in email, contact stages, custom webhook, inbox moderation            | B2B qualification and deal stages, B2C purchase and retention, live sender reputation and suppression                                   |
| Measurement           | Tracked clicks, form events, search fixtures, weekly summaries                  | Owner revenue and spend, margin, refunds, acquisition cohorts, paid attribution and reconciliation                                      |
| Release               | Local build and tests, tenant checks, alerts, isolated restore, pilot rehearsal | Private configuration check, remaining API responses, manual keyboard and screen-reader tests, production monitoring and rollback proof |

## Execution order and acceptance

1. **Private pilot safeguards.** Add a separate offline pilot review that flags public registration and missing invite lists. Keep general launch checks distinct. Test both modes, malformed inputs, redaction and a no-network rehearsal.
2. **Owner performance dashboard.** Add a workspace month and market selector, independent B2B/B2C records, budget, target, spend, sales, refunds, direct costs, funnel and new customers. Start with owner-entered USD totals. Count one snapshot per segment per month, reject stale writes, keep unknowns blank, report missing denominators, allow legitimate loss months. Show a plain-language action from recorded facts. Require owner-only reads, writes and export, tenant isolation, audit events, mobile access, keyboard navigation and restore tests. No attribution claims.
3. **Revenue records and CRM.** B2B account, decision makers, opportunity, proposal, stage history and won/lost reason. B2C customer, order, return, repeat purchase and opt-out. Link events to campaign IDs when known. Require idempotent import and signed retries, reconcile backdated refunds and manual totals before aggregation, test currency separation and erasure. Never sum both ledger and manual totals for the same scope.
4. **Workflow and retention.** Design a visual trigger, condition, wait, assignment and approval builder with dry runs and cancellation. Pilot B2B lead routing and proposal reminders, then B2C onboarding, reorder and reactivation. Enforce consent at send time, frequency limits, quiet hours, suppression, deduplication and failure recovery.
5. **Marketing decisions.** Extend the strategy assistant with 30/60/90-day goals, ICP and consumer segments, content experiments, SEO gaps and competitor references. Tie recommendations to evidence and review outcomes. Require human approval for creative, targeting, claims and spend. Test fixture performance against a human-scored rubric before enabling models.
6. **Campaign economics and agency operations.** Import approved analytics, ad costs and sales through scoped adapters. Compare channel attribution models without double credit. Add role-scoped client summaries, branded reports, task deadlines, approved sharing and portfolio views. Test two unrelated agencies, expiry and revocation. Add paid channel previews before any separately approved live action.
7. **Release hardening throughout.** Expand API response contracts, route-specific error diagnostics without personal data, manual accessibility and performance checks. Exercise load, restore, deletion and rollback after migrations. Require no unresolved critical defects. Keep self-service, unrestricted agents, autonomous spending and advanced SSO outside the first supervised pilot.
8. **Live gate.** Owner-provided hosting, secret store, reviewed legal copy, support, email domain, private invite list, backup and external alerts. Verify approved WordPress and social receipts, disconnect, model spend limits, CRM withdrawal, billing charge/refund and rollback. Only then run the consented 30-day pilot. Require five activated users, three repeat publishers, two renewal commitments and median review below 15 minutes. Review direct costs against realized revenue separately. No simulated result authorizes launch.

## Test discipline

For each increment write expected behavior, test edge cases, fix failures and rerun. Use local fixtures, server and web builds, unit and integration suites, Chromium role and responsive checks, accessibility scans, migration and isolated restore checks. Record what was actually run, pending work and rollback in the evidence log. Never copy private client data into evidence.

## Sales CRM

Step 3 has a [local owner workflow](qa/SALES.md) and [validation notes](evidence/Sales/README.md). The scope is manual sales records and signed owner batch imports in USD. Payment provider sync, live verification, production scale testing and owner acceptance remain open.

## Progress on 2026-12-30

| Step                             | Local state | Evidence                                                                                                                                           |
| -------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Private pilot safeguards      | Done        | [Client pilot](qa/CLIENT-PILOT.md)                                                                                                                 |
| 2. Owner performance dashboard   | Done        | [Performance](qa/BUSINESS-PERFORMANCE.md)                                                                                                          |
| 3. Revenue records and CRM       | Done        | [Sales CRM](qa/SALES.md), with repeat purchase groups                                                                                              |
| 4. Workflow and retention        | Done        | [Guide](qa/JOURNEYS.md) and [decision](adr/0034-journeys.md)                                                                                       |
| 5. Marketing decisions           | Done        | [Guide](qa/CMO-DESK.md), [decision](adr/0035-cmo-desk.md) and [checks](evidence/CMO/README.md)                                                     |
| 6. Campaign economics and agency | Done        | [Ad costs](qa/AD-COSTS.md), [client reports](qa/CLIENT-REPORTS.md) and [checks](evidence/Growth/README.md)                                         |
| 7. Release hardening             | Ongoing     | [Checks](evidence/CMO/README.md). Open: screen-reader test by a person, hosted recovery exercise, response contracts of the remaining older routes |
| 8. Live gate                     | Blocked     | Needs the owner: hosting, domain, mail, secrets, legal copy, provider approvals, billing provider, backups, invited users                          |

"Done" means that the local checks pass. The owner has not accepted steps 4 to 7 yet, and no live check has run.

### Choices that differ from the first draft

- **Workflows create tasks, not messages.** A purchase is not a consent to marketing, so the reorder and reactivation steps give a person a task. Email sequences stay limited to confirmed subscribers.
- **Ad costs come from files.** A direct connection to an ad account needs an approved developer token for each platform. The importer covers the same reports without account access.
- **AI explains and never decides.** Fixed rules create the recommendations. The model needs 20 human ratings with a median of 4 before it can be turned on.
- **Reports are printed to PDF by the browser.** This avoids a second renderer on the server.
