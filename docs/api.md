# P00 HTTP API

The browser uses Next.js routes on 3000. Nest listens on loopback 4000. GET /docs and /docs-json expose Swagger UI and OpenAPI.

| Nest GET                          | Next GET                  | Result                                                               |
| --------------------------------- | ------------------------- | -------------------------------------------------------------------- |
| /health                           | /health                   | 200 alive when process responds                                      |
| /ready                            | /api/ready                | 200 healthy or 503 degraded with database, redis and worker booleans |
| /v1/demo/harbor or /v1/demo/north | /api/harbor or /api/north | One fictional profile, no IDs, credentials or cross-tenant joins     |
| /v1/destinations                  | /api/destinations         | Three preview-only labels with connected false                       |

Unknown demo slugs and disabled demo endpoints return 404 at Nest. The proxy rejects unknown routes and reports invalid or unreachable upstream data with 502. /privacy, /disconnect and /deletion are local information pages. No token revocation or data erasure is implied.

## P01 access

Better Auth is mounted at /api/auth. Allowed flows include sign-up/email, verify-email, sign-in/email, get-session, sign-out, request-password-reset, reset-password, revoke-other-sessions and two-factor enrollment, TOTP and recovery verification. Writes require the configured Origin and browser cookies. Mail is captured locally.

- GET /v1/workspaces?q= returns the caller's memberships filtered by business name.
- POST /v1/workspaces creates an owner membership and brand under the caller's payer organization. Requires MFA.
- GET /v1/workspaces/{id} returns a profile. Only owners receive the team and invitation lists.
- POST /v1/workspaces/{id}/access accepts invite, accept, cancel, role, remove or transfer. Use the strict schemas in packages/contracts/access.ts. Invite lifetime is 48 hours. Transfer requires a current password and a member with MFA.

Missing session returns 401. Wrong origin or insufficient permissions returns 403. Nonmember detail returns 404. Owner removal or an ineligible transfer returns 409. Invalid form data returns 400. Reauthentication throttling returns 429. The Better Auth routes use the library contract outside Nest Swagger.

## Google sign-in

GET /api/auth/status returns googleEnabled, challenge and a minimal user profile only when allowed. POST /api/auth/google requires the application Origin, fixes provider, callback and scopes on the server and returns the authorization URL with state cookies. GET /api/auth/callback/google passes the state-bound code to Better Auth. With missing configuration the Google routes return 404. The generic social endpoint remains closed. Google sessions pending a second factor cannot read or write workspace data.

## P02 Brand Hub

All paths below use /v1/workspaces/{wid}. Authentication, membership and same-origin writes are required. Owners manage websites and fact state. Editors can submit manual sources. Other members have read access.

| Method | Path               | Behavior                                                                                                                                                               |
| ------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | /brand             | Site status, owner-only proof tokens, facts with original source and timestamp, ten recent runs with per-page reasons. No shared caching.                              |
| POST   | /sites             | Previewed HTTPS url and locale (en-US or en-GB). Saves a challenge without crawling.                                                                                   |
| POST   | /sites/{id}/verify | Check the exact plain text ownership file. Failure clears verification.                                                                                                |
| POST   | /scans             | siteId and consent set to true. Returns 202 with runId and statusUrl. Poll /brand. Active duplicate returns 409.                                                       |
| POST   | /brand/manual      | Send field, value and source, or filename and text for a UTF-8 .txt import.                                                                                            |
| PATCH  | /facts/{id}        | Quoted revision in If-Match. Actions are edit with value, approve, lock, unlock, reject and restore. A stale revision returns 412. Locked facts reject edits with 409. |

No external send operations. Source history shows queued, running, completed, partial or failed. A lost queue job expires after two minutes on the owner's next status check or scan attempt.

## P03

GET /v1/workspaces/:wid/brand includes each site's seo and seo_version. Owner POST /v1/workspaces/:wid/sites/:id/seo accepts {version,issue,ignored} or {version,competitors} (up to five HTTPS URLs). Use the latest seo_version. Stale writes return 412. POST /scans under the same workspace accepts optional repair=true for the local fixture only. Consent remains required.

## Campaigns

Owner/editor GET /v1/workspaces/:wid/campaigns returns workspace briefs, typed drafts, source choices and approved CTA paths. POST there accepts save, compile, edit, regenerate (zero-based index), undo, duplicate or cancel. Existing records require id and revision. 409 indicates stale, cancelled or locked state. 400 indicates invalid fields or constraints. POST /interpret below the same route requires an enabled provider and owner MFA. It returns proposed fields only.

## Content Studio

Under /v1/workspaces/:wid/campaigns/:cid/studio, authenticated owner/editor GET returns the campaign and revision history. POST {revision,campaignRevision} generates a pack. Include snapshot for edits or restore. Invalid input returns 400, inaccessible campaign 404, stale write or missing source evidence 409. POST /assets accepts multipart image and rights=true. POST /render accepts photo and optional logo IDs, color, layout, alt, x, y and zoom. Returns private PNG bytes. GET /demo/source and /demo/cta return local fixture text with demo mode enabled.

## Reviews

GET /v1/workspaces/:wid/reviews lists permitted rows, role and connection options. GET /:rid/image beneath this route renders the authorized attachment privately. POST /connect checks a session-only Application Password or local simulation. POST /submit binds campaign, revision, slot, optional reviewer membership and destination. POST to the collection requires id, version and action. Supported actions are comment, resolve, changes_requested, approve, reject, revoke, draft and publish. A parent identifies the thread. Only assigned owner/reviewer can decide. Owner controls delivery. Refresh after every action and inspect delivery.status even after HTTP success. Conflicts return 409 or a stored conflict outcome.

## Facebook Page connections

Owner-only POST /v1/facebook/:wid/start takes simulated plus optional campaign and slot. Follow the returned authorization URL. GET /v1/facebook/callback consumes the returned state once and redirects to the workspace queue. GET /v1/facebook/:wid returns redacted health, scopes, expiration, options and revision. POST there takes action (select, health, disconnect, revoke), page and revision. Revoke affects the entire Meta app grant.

POST /v1/workspaces/:wid/reviews/submit optionally includes facebook identity (id, name, simulated). The server obtains authoritative details from the connection. POST /v1/workspaces/:wid/reviews/facebook takes id, version and page. A successful replay returns the stored receipt. Inspect receipt or reason after each request. A sending or uncertain result must be reconciled before retry. There is no implicit send on approval.

Owner-only POST /v1/workspaces/:wid/reviews/reconcile takes id, version and outcome. release requires a delivery that has been sending for over five minutes and marks it uncertain. not_sent and sent apply only to an uncertain Facebook delivery and set paused or published. Other states or a stale version return 409.

## Calendar

GET /v1/workspaces/:wid/calendar?from=&to= returns schedules in the range, items needing attention, approved items ready to schedule, pause state and the overdue count. Viewers are denied. POST takes one action: schedule, move, cancel, confirm_time, pause or resume. Items carry id and revision, and a batch succeeds or fails as a whole. schedule uses the review id and version. local is workspace wall time as YYYY-MM-DDTHH:mm, with fold set to earlier or later when a clock change repeats it. A skipped or past time returns 400. A stale revision, a post on the same channel within 15 minutes, or a started delivery returns 409. Only the owner can change schedules. The assigned reviewer can confirm a time. Reviews submit accepts article, the slot of a WordPress item to link. The Idempotency-Key header is not implemented. One schedule per review and revision checks prevent duplicates.

## Client portal, notices and automation

GET /v1/workspaces/:wid/portal returns the items assigned to the caller, with preview, destination, comments, history, the previous version and any schedule. Owners and reviewers only. Decisions use the reviews endpoints. POST /v1/workspaces/:wid/reviews/batch takes items of id and version and approves all or none.

GET /v1/workspaces/:wid/notices returns the caller's notices, unread count and email preferences. POST takes action read, or preferences with mode (off, instant, daily), digest, quiet_start, quiet_end and timezone. A digest time inside quiet hours returns 400.

Owner-only GET /v1/workspaces/:wid/automation returns reviewers, eligible items, batches and rules. POST takes one action: reviewer (default for editors), batch (name plus items of id and hash), batch_state, rule (campaign, reviewer, weekday, time, cap), rule_state or rule_run. State is active, paused or revoked, and revoked is final. A stale revision, a changed hash or an item that is already planned returns 409.

Editors may submit without a destination. The server uses the connected Page for Facebook items and keeps the reviewer and WordPress destination of the earlier version.
