# 0028 · Custom CRM webhook and weekly reports

Real servers follow [decision 0055](0055-live-follow-ups.md) for the receiver, its key and its attempts. The contract below is the same for both.

## Scope

The owner selected a custom CRM or webhook. This is a one-way push from confirmed quote contacts. No vendor API, OAuth grant, paid subscription or third-party SDK is used. The current source is the synthetic local quote workflow. Both APIs require a local demo with live publishing disabled. The built-in receiver is the default and uses a per-workspace signing key. The client cannot set a destination or read a key.

## Receiver contract

POST a UTF-8 JSON document with content type `application/json`. Version 1 includes `schema` equal to 1, `workspace`, `eventId`, `occurredAt` (ISO UTC), `version` and `type`. See [the exact schema](../../packages/contracts/crm.ts).

- `test` carries only the envelope. It is allowed while paused.
- `contact.upsert` adds `contactId`, `email` and `stage`. Map the contact by workspace and contact ID. Stages are `new`, `contacted`, `won` and `lost`.
- `contact.withdraw` adds only `contactId`. Stop outreach and apply the receiving system's suppression policy. Retain a version marker so a late update cannot restore this contact.

The receiver should check `X-GP-Time` (Unix seconds, five-minute window) and compare `X-GP-Signature` in constant time with the lowercase hex HMAC-SHA256 of the timestamp, one period and the unmodified request bytes. Verify the expected workspace, schema and the match between `Idempotency-Key` and `eventId`. See [the local implementation](../../packages/providers/crm.ts). Reject unknown or altered content. Atomically record the event ID and latest version for each workspace and contact. Ignore duplicate deliveries and older versions. Versions can skip numbers. Acknowledge previously processed events with a 2xx response. No response body is required.

A 2xx records acceptance. Network failures, timeouts, 408, 429 and 5xx receive up to two retries with the original event ID. Other statuses, including redirects, require review. Timeout is four seconds. The local queue replaces superseded work. Leases protect against two workers claiming the same job. Already dispatched requests can still arrive. An individual pause holds contact updates and permits withdrawals. A global outbound pause holds all deliveries.

## Configuration

Default local mode uses the API loopback receiver and needs no settings. Before the first connection in a separate test workspace, the operator can set `CRM_LOCAL_WORKSPACE` to that workspace UUID, `CRM_LOCAL_URL` to a trusted receiver and `CRM_LOCAL_SIGNING_KEY` to an independent secret of at least 32 characters in server configuration. Restart the API and worker together. Keep the secret out of source control and client code. With `CRM_TEST_SEND=false`, a custom receiver must be HTTP on 127.0.0.1 with an explicit port.

A separately authorized external **test** receiver requires the workspace settings above plus `CRM_TEST_SEND=true` and a trusted HTTPS hostname on the default port. Use no URL credentials, query or fragment. No outbound test was authorized or run against an external service. Use isolated credentials and reviewed egress rules. Changing the URL cannot silently redirect a connected workspace. Revert the setting or use a fresh workspace. Verify accepted payloads, deduplication and opt-out in the destination before any live work. Production sources, account onboarding, secret rotation, delivery reconciliation and approval for real contact data remain separate work.

## Reporting and persistence

Weekly reports use workspace-local day and time. The stored interval includes its start and excludes its end. A skipped clock time moves forward to the next valid hour. A repeated clock time uses its first occurrence. Missed runs advance one period per claim. Changing the schedule starts a new series of windows. Timezone changes hold the old plan at its next run. Read-only workspaces cannot generate new snapshots. Preview uses the last complete minute. Counts cover simulated quote submissions by receipt time, confirmations, withdrawals and CRM update events created. Snapshots store totals only. The owner can see the latest twelve in the UI. There is no report email delivery.

Migrations [0026](../../packages/db/migrations/0026_crm/migration.sql) and [0027](../../packages/db/migrations/0027_reports/migration.sql) extend the queue and add owner-only tables. Apply with the project migration command, regenerate Prisma, then deploy matched API and worker versions in the isolated QA environment. To roll back, pause schedules, freeze outbound work and stop workers. Retain records and isolate the two new job kinds before reverting binaries. Review outstanding withdrawals before enabling outbound work again.
