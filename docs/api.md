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

## Insights

GET /v1/workspaces/:wid/insights?from=&to=&campaign=&channel= returns website totals, tracked links, search totals, the previous equal range, weekly summaries and one next action. The range is at most 185 days. Owners, editors and viewers can read. Reviewers get 403. Rates are null when the denominator is zero. Search data covers the whole property and is not filtered by campaign or channel. GET /v1/workspaces/:wid/insights/export takes the same query and returns CSV.

Owner-only POST /v1/workspaces/:wid/insights/key takes replace and returns the signing key and event address. POST /v1/workspaces/:wid/insights/demo sends an event as the demo website and works only with demo on.

Owner-only POST /v1/google-search/:wid/start takes simulated and returns an authorization URL. GET /v1/google-search/callback consumes the state once. GET /v1/google-search/:wid returns the connection without the token. POST there takes revision and action: select with property, import with from and to (at most 90 days), or disconnect.

### Website events

POST /v1/events/:wid needs no session. Send JSON of at most 4096 bytes with the header X-GrowthPilot-Signature: t=UNIX_SECONDS,v1=HEX, where HEX is HMAC-SHA256 of the time, a dot and the exact body. The time must be within five minutes.

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| type    | click or form_success                                                     |
| id      | 8 to 100 characters, unique per event. Use the same ID when sending again |
| at      | ISO time with offset, within the last 24 hours                            |
| consent | true or false                                                             |
| visitor | Random ID of 16 to 100 characters, only with consent. Never an email      |
| utm     | click only: source, medium, campaign and content from the address         |

200 returns accepted or duplicate. 400 is an invalid event or an unknown field. 401 is any signature problem. 409 is an ID already used with other content. 429 (over 600 per minute) and 503 mean send the same event again later.

```js
import { createHmac, randomUUID } from "node:crypto";
// Run on the website server after the form is saved.
const body = JSON.stringify({
  type: "form_success",
  id: "form-" + randomUUID(), // store it with the form and reuse it on retry
  at: new Date().toISOString(),
  consent: false,
});
const t = Math.floor(Date.now() / 1000);
const v1 = createHmac("sha256", process.env.GROWTHPILOT_EVENT_KEY)
  .update(t + "." + body)
  .digest("hex");
await fetch(process.env.GROWTHPILOT_EVENT_URL, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-GrowthPilot-Signature": `t=${t},v1=${v1}`,
  },
  body,
});
```

## P11 billing

Workspace owner session required under /v1/workspaces/:wid/billing. GET returns the usage meter, checkout preview, invoices, events and entitlement. GET /export downloads workspace.json with workspace, billing, campaigns, drafts, reviews and facts. Media binaries, credentials and a full database backup are outside this export.

POST takes action and current integer sequence. Use checkout with plan solo or agency, then confirm with checkout UUID. Other actions are downgrade, cancel, renew, fail, expire, refund, reconcile, replay (event UUID), support and delete (request only). Optional delay simulates missed delivery. Sandbox mutations require demo mode. Refresh on 409 and reconcile pending events before retrying. Owner actions and exports are audited.

POST /v1/billing/sandbox/webhook accepts raw JSON with x-signature (lowercase hex HMAC-SHA256). Only events matching the recorded provider snapshot and next sequence apply. Invalid signatures return 403. Duplicate deliveries return duplicate.

## P12 operations

GET /ready returns 503 when the billing schema probe, Redis or worker heartbeat fails. GET /health remains liveness only. Aggregate minute counters cover the Nest API and auth handler. The operator command reads them locally without exposing a public metrics endpoint. An outbound pause prevents new manual sends and model extraction. Queue leases are deferred. Requests denied by the budget return 403.

## P13 Instagram local simulator

GET /v1/workspaces/:wid/reviews includes instagram only for an owner with DEMO_ENABLED. Send the optional instagram handle to POST /reviews/submit on the same workspace. Without a handle the review is export-only for this channel.

POST /v1/workspaces/:wid/reviews/instagram supports connect (handle and account revision), publish (review id, review version and account revision), verify (review id) and revoke (account revision). Start at revision 0. The /instagram/revoke subroute accepts only revoke and permits disconnection during read-only access. Refresh the queue after changes. The server renders the approved image, checks rights and source freshness and rejects stale or mismatched accounts. Only approved snapshot content is used. No external URL or token is accepted.

## P13 LinkedIn local

GET /v1/workspaces/:wid/reviews exposes linkedin state to demo workspace owners. Select linkedin on /reviews/submit to bind a connected author to a LinkedIn item. Absence keeps export-only behavior.

POST /v1/workspaces/:wid/reviews/linkedin accepts connect with handle and account revision, publish with review id, review version and account revision, verify with review id, or revoke with account revision. Use /linkedin/revoke relative to /reviews for revocation during read-only access. Commands are strict. Invalid author or stale approval returns 409, inaccessible reviews return 404. Client-supplied replacement content is rejected. A replay verifies the saved receipt.

## P13 Google Business local

GET /v1/workspaces/:wid/reviews exposes google state to demo workspace owners. Pass google with the connected location to /reviews/submit for a Google Business item. Without it the item is export-only.

POST /v1/workspaces/:wid/reviews/google takes the same connect, publish, verify and revoke commands as LinkedIn. Use /google/revoke for revocation during read-only access. A location other than the approved one, a stale revision or a full quota returns 409. Another workspace returns 404. Only the owner can call it.

## P13 Threads local

GET /v1/workspaces/:wid/reviews exposes threads state to demo workspace owners. Pass threads with the connected profile to /reviews/submit for a Threads item. Without it the item is export-only. Text and tracked link above 500 characters return 400, when saving in Studio and when submitting.

POST /v1/workspaces/:wid/reviews/threads takes the same connect, publish, verify and revoke commands as LinkedIn. Use /threads/revoke for revocation during read-only access. A profile other than the approved one, a stale revision or a full quota returns 409. Another workspace returns 404. Only the owner can call it.

## P13 Pinterest local

GET /v1/workspaces/:wid/reviews exposes pinterest state to demo workspace owners. Pass pinterest with the connected board to /reviews/submit for a Pinterest item. Without it the item is export-only. An item without a tall graphic returns 400.

POST /v1/workspaces/:wid/reviews/pinterest takes the same connect, publish, verify and revoke commands as LinkedIn. Use /pinterest/revoke for revocation during read-only access. A board other than the approved one, a stale revision or a full quota returns 409. Another workspace returns 404. Only the owner can call it.

Studio graphics accept a third layout, tall, at 1000 by 1500 pixels.
