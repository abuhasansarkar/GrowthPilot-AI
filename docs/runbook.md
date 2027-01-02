# Release and support runbook

On a production server follow [the deployment guide](deployment.md) for commands. The sections below describe the local rehearsal and the rules that apply everywhere. On a server the pause marker is `control/outbound.pause`, the monitor runs by itself every minute, and it reports by email or webhook. It also reports a late backup, a disk with less than 15% free space and automatic work that is more than 15 minutes late. It cannot report that the whole server is down, so an outside uptime check of `/api/ready` is needed.

## First response

1. Record UTC time, version, impact and a private incident reference. Ask for a redacted event reference and action. Never request tokens, recovery codes, customer exports or screenshots with credentials.
2. From the repository root on each Windows host create a pause marker with the following commands. Confirm the path and current service working directory.

```powershell
New-Item -ItemType Directory -Path .local -Force
New-Item -ItemType File -Path .local/outbound.pause
pnpm.cmd ops:check
```

3. For one client use Calendar pause. For a full freeze stop the API and worker and disable egress. The marker covers new publication and model attempts only. It does not recall in-flight calls, mail, scans or imports. Keep the marker through restart. A process can also start with OUTBOUND_PAUSED=true.
4. Inspect the destination before retrying an ambiguous result. Compare approval version, due time, attempt, receipt and provider state. Use review reconciliation for delivery and Billing reconciliation for signed events. Never repair duplicates by deleting external posts or changing counters.
5. Escalate an isolation incident to the owner immediately. Preserve redacted evidence, invalidate affected sessions and rotate affected keys with authorized operators. Only an authorized contact communicates verified impact.

## Monitoring

Run pnpm ops:check every minute under an authorized local operator. Exit 0 means no detected issues, 1 indicates alerts and 2 indicates monitor failure. Observe five completed UTC minutes. Investigate over 2% server errors, five failed auth requests, missing heartbeat, readiness failures, overdue jobs over two minutes and any uncertain publication. The API logs daily_ai_budget at the estimated spend thresholds. Counters expire after seven minutes. Configure persistent alert routing and test notification delivery before external access.

## Candidate, rollback and change window

- Production change window is **unapproved**. Record owner, UTC start and stop, on-call contact, artifact digest, backup point, target workspace, rollback version and explicit go/no-go before deployment. Do not infer permission from local phase acceptance.
- Keep the previous compiled API from accepted P11 at .local/p11-3f4de1f/apps/api/main.js with its sibling compiled packages. For a fresh checkout build commit 3f4de1f separately with the frozen lockfile, generate Prisma and compile tsconfig.server.json. Copy its dist contents to .local/p11-3f4de1f. Build the current checkout separately.
- Verify migration status and backup first. Use additive schema changes. Run pnpm release:drill on a local fixture database only. The drill uses port 4101. It tests a failed boot and restarts P11 before simulating stale schema in the disposable copy. Never change migration history on a real database.
- For future hosted staging use a reviewed immutable image digest. Start with egress off, verify reads, tenant isolation and approvals, then exercise a synthetic campaign. After separate approval set OUTBOUND_CANARY to the single approved workspace UUID, retain provider allowlists and confirm one receipt before considering expansion. Empty canary removes that restriction. Do not remove the pause marker until authorized.
- Roll back on unavailable readiness, stale migration, unexplained costs, wrong tenant, lost approvals or duplicate delivery. Stop writers, restore the previous compatible artifact, compare queue state, reapply deletion records and reconcile remote effects before starting workers. Run smoke and monitoring again. Record timestamps, evidence and a regression test.
- Managed PITR, a 15-minute recovery point and four-hour recovery target require a hosted exercise. Local dump timing does not establish these guarantees.

## Workflow, brief and report links

- A workflow or brief stops by itself when the owner changes, the assignee leaves or the workspace is read-only. The page names the reason. The new owner turns it on again.
- If a report link reached the wrong person, turn the link off or withdraw the report. Both take effect at the next request.
- Before going back to a build without these features, empty the two job kinds as described in [the database guide](database.md#migrations-0032_journeys-to-0035_client_reports).
- After a restore the existing step that repeats erasures also covers the new tables.
