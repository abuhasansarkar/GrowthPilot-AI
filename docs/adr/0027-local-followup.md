# 0027 · Local email follow-up and CRM handoff

Real servers follow [decision 0055](0055-live-follow-ups.md). This text describes the demo.

## Scope

A single owner-managed sequence per workspace handles local quote requests. Existing conversion measurement consent is unrelated. The website event contract still rejects email and arbitrary form content. The owner-only demo endpoint accepts a separate explicit signup accompanying a form event. Event acceptance and enrollment share one transaction, including replay protection.

Only local demos, loopback URLs and synthetic addresses at `example.test` are supported. This feature does not enable production mail, import tracking identities, change account mail settings or send data to a CRM provider. Local Mailpit accepts mail through the existing loopback adapter. No fallback to a production transport is configured for this flow.

## State and delivery

A new email address receives a confirmation challenge, never the campaign itself until confirmed. The message contains a confirmation link valid for 24 hours and a separate opt-out link. Links use purpose-scoped tokens in the URL fragment. The landing page waits for an explicit POST. Unsubscribe remains available after completion, suppresses future signups for the same address in that workspace and removes the active CRM stage.

A confirmed contact retains the sequence snapshot from enrollment. Changes apply only to future signups. The first delay starts at confirmation and later delays start from the previous delivery. Pause holds the queue, not elapsed wall time. Overdue work is eligible on resume. An already dispatched request cannot be recalled.

The worker checks the workspace owner, entitlement, active flag, consent and due date under the workspace lock. It consumes the lease and records sending before the mailbox call. Duplicate claims cannot replay an in-flight message. Refused connections allow two delayed retries. Uncertain receipts or interrupted sends stop automatic delivery and require checking Mailpit. A Mailpit receipt is local acceptance only.

Only confirmed contacts may enter the in-app CRM. A move to Contacted, Won or Lost suppresses remaining work. Moving back to New does not restart it. Reads return up to 100 recent contacts. Revisions prevent stale edits. Workspace policies restrict raw records to the owner. Audit events use IDs, with the sequence timeline on the contact.

## Deployment boundary

[Migration 0025](../../packages/db/migrations/0025_followups/migration.sql) extends the queue and adds workspace-scoped records. Regenerate Prisma after applying it. For rollback pause local sequences, stop the new worker, retain records and isolate pending follow-up queue entries before reverting worker code. Do not run an older dispatcher against pending tasks of this kind.

Before live use, design and verify a real provider, sender identity, bounce and complaint handling, retention and suppression policy, approved wording, public unsubscribe origin, delivery reconciliation, contact pagination and any external CRM mapping. No production credentials are needed for this local implementation.
