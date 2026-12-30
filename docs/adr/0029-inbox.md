# 0029 · Local conversation inbox

## Processing and permissions

This slice implements the inbox part of the social desk. A workspace can ingest synthetic conversations from its owner or through an optional signed HTTP test webhook. Both paths use the same transaction. They classify synchronously, so no worker or send queue is needed. The local template helper handles a small Bengali and English vocabulary. It never forwards text to a model or transport. No endpoint here sends a real reply. The existing account notification inbox and email unsubscribe flow are unchanged.

Workspace locking and unique workspace/event and workspace/channel/conversation keys handle concurrent repeats. An exact duplicate returns the existing ID with `duplicate: true`. A conflicting reuse returns 409. IDs must be unique across channels within a workspace. Status and draft writes use the latest revision. An incoming follow-up reopens a resolved conversation. A hold removes the assignment and persists through further messages until owner review. Drafts are retained for review and do not send automatically. Simulating a reply consumes the saved draft and closes the thread. The service records action and target IDs without copying message bodies into the access log.

The owner can choose an active editor seat, assign individual threads and maintain up to 20 shared replies. A removed membership loses access. If the assigned member changes role, the API and database recheck the current role before returning messages. RLS restricts editors to assigned threads, with the API admitting only draft changes. Other roles have no inbox access. The visible window is bounded to the 100 most recently updated threads with up to 25 recent messages each. The screen refreshes periodically while visible and idle.

## Optional local webhook

Disabled by default. The API requires a local demo, publishing off, `INBOX_TEST_ENABLED=true`, one explicit `INBOX_TEST_WORKSPACE` UUID and a dedicated random `INBOX_TEST_KEY` with at least 32 characters. Configure these only on the test API and corresponding test sender. Keep the secret out of the browser, repositories, screenshots and chat. The preview launcher strips it from the web and worker processes. Disable the flag and restart to stop inbound HTTP tests.

POST UTF-8 JSON to `/v1/workspaces/{workspace}/inbox/webhook`. The body has this shape.

```json
{
  "workspace": "11111111-1111-4111-8111-111111111111",
  "message": {
    "action": "receive",
    "event": "22222222-2222-4222-8222-222222222222",
    "conversation": "33333333-3333-4333-8333-333333333333",
    "channel": "instagram",
    "sender": "Demo customer",
    "body": "Do you have an appointment available?"
  }
}
```

Use a fresh event UUID for each inbound message and retain the same conversation UUID, sender and channel for follow-ups. Channel values are `facebook`, `instagram` and `email`. The sender must be 1–55 characters and the body 1–1500. Supply `X-GP-Time` in Unix seconds and `X-GP-Signature` as the lowercase hex HMAC-SHA256 over the timestamp, a period and the exact request bytes using the test inbox key. A timestamp more than five minutes away is rejected. The endpoint compares the workspace in the signed body to the path and selected workspace. The [request definition](../../packages/contracts/inbox.ts) and [HTTP tests](../../tests/automation.test.ts) document the checks.

## Data and rollback

[Migration 0028](../../packages/db/migrations/0028_inbox/migration.sql) adds three workspace-scoped tables. Use the project migration and client generation steps before running the matched API. To roll back, stop inbound tests, stop the preview and revert to the previous API and UI together. Retain the new tables and their access policies for review. No existing queue jobs require conversion.

Real connectors need provider-specific verification, account mapping, consent and deletion workflows, secure key management, volume limits, retention decisions and supervised tests. No vendor scope, pricing assumption, paid model or live transport was introduced.
