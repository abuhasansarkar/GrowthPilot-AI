# P12 release and recovery - 2026-12-25

Windows local rehearsal on phase/p12 following accepted P11 at 3f4de1f. No additional schema migration. No paid service, public deployment, live publication or merchant test. Local acceptance remains pending.

## Owner preview

Open [My workspaces](http://127.0.0.1:3000/workspace), expand Getting started, select a fictional workspace, open Approval queue and inspect Calendar. See [owner steps](../../testing.md#p12-owner-check), [support runbook](../../runbook.md) and [architecture decision](../../adr/0013-release.md).

## Local results

- **Read performance passed.** The ten-minute test used 20 concurrent clients alternating between two seeded demo workspaces on a separate loopback API. Each client waited one second between requests. Of 11,760 reads, none failed. Measured p95 was 27.02 ms against a target below 500 ms and errors below 1%. After adding the model reservation the quick rerun completed 200 reads with zero errors and 185.95 ms p95. These are ordinary demo GETs, not authenticated browser load.
- **Dispatcher and failure tests passed.** Two database claimers leased 100 publications and duplicate handler calls produced 100 simulated effects. The test requires at least 99 confirmations within 60 seconds of the due time. This excludes BullMQ transport and third-party latency. An ambiguous outage paused delivery with one call, replay did not send again and a removed workspace produced zero calls. Canary exclusion kept attempts at zero. Two workspaces racing for one global model reservation received only one grant.
- **Recovery passed locally.** An isolated PostgreSQL restore took 4,200 ms in the first run and 3,189 ms in the second. Latest drill duration was 28,440 ms. Redis was unreachable by the drill APIs, worker absent and credentials for external providers withheld. Both API versions read the same seeded workspaces. A boot with missing session configuration failed. P11 reads matched after switching back. A missing migration and renamed column in the disposable database triggered manifest rejection and failed database readiness respectively. Checksums of reviews, publications and outbox remained unchanged. Migration replay and Prisma status passed through 0015.
- **Security checks.** Local pnpm audit reported no known vulnerabilities. Offline Gitleaks scanned 12 Git commits and a snapshot of 216 non-PNG working files with no findings. This excludes ignored secrets and does not scan pixels. The local operator probe reported no active issues during a healthy sample. Alerts use aggregate counters and are not connected to external paging.
- **UI evidence.** [Getting started at 360](workspace-360.png), [768](workspace-768.png), [1440](workspace-1440.png), [approval queue](review-1440.png), [calendar](calendar-360.png), [outage](demo-degraded.png). The local campaign flow covers fictional sources, planning, generated content, review, simulation, scheduling and reconciliation. It is separate from the isolated API rollback drill.

## Release decision

**External staging and production BLOCKED.** Local identity refuses hosted mode until transactional email is configured. No hosted immutable artifact promotion, live canary, remote CI, managed PITR, production RPO, real WordPress and social publication, merchant verification, end-to-end erasure, privacy approval, alert recipient, support contact or production window has been verified. Keep private. See the [provider record](../../providers.md), [privacy findings](../../privacy-review.md) and [rollback steps](../../runbook.md).

## Final regression

pnpm verify completed successfully on 2026-12-25 with 72 unit, 46 integration and 18 browser tests (136 total), formatting, lint, strict type checking, production build, Redis recovery and isolated restore comparison. Playwright exercised the local production build in Chrome at 360, 768 and 1440 pixels including automated axe and overflow assertions. Local rehearsal PASS. Hosted release BLOCKED. Owner accepted local P12 on 2026-12-25.
