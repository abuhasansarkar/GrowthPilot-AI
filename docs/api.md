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

Better Auth is mounted at /api/auth. Allowed flows include sign-up/email, verify-email, email-otp/verify-email, send-verification-email, sign-in/email, get-session, sign-out, request-password-reset, reset-password, revoke-other-sessions and two-factor enrollment, TOTP and recovery verification. Writes require the configured Origin and browser cookies. Mail is captured locally.

- POST /api/auth/email-otp/verify-email confirms an address with `{ email, otp }`. The six digits work once, for 30 minutes, and stop after three wrong tries (403). POST /api/auth/send-verification-email with `{ email }` sends a new code. Its answer is the same for an unknown address. One account gets at most three of these emails a minute, six an hour and 15 a day. Reset emails count on their own, with three a minute and six an hour. The answer stays 200 when a limit is reached, and the last code or link still works. The other email-otp routes of the library answer 404. `mailIssue` in GET /api/auth/status is true while the mail server accepts nothing, also after a reset.
- GET /v1/workspaces?q= returns the caller's memberships filtered by business name.
- POST /v1/workspaces creates an owner membership and brand under the caller's payer organization. Requires verified email and either an account under 168 hours old or active MFA. GET /api/auth/status returns user.mfaReminder when the grace period has ended without enrollment.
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
| POST   | /sites/{id}/verify | Check the exact plain text ownership file. A clear failure clears verification. A website that does not answer keeps it (400).                                         |
| POST   | /scans             | siteId and consent set to true. Returns 202 with runId and statusUrl. Poll /brand. Active duplicate returns 409.                                                       |
| POST   | /brand/manual      | Send field, value and source, or filename and text for a UTF-8 .txt import.                                                                                            |
| PATCH  | /facts/{id}        | Quoted revision in If-Match. Actions are edit with value, approve, lock, unlock, reject and restore. A stale revision returns 412. Locked facts reject edits with 409. |

No external send operations. Source history shows queued, running, completed, partial or failed. A lost queue job expires after two minutes on the owner's next status check or scan attempt.

## P03

GET /v1/workspaces/:wid/brand includes each site's seo and seo_version. Owner POST /v1/workspaces/:wid/sites/:id/seo accepts {version,issue,ignored} or {version,competitors} (up to five HTTPS URLs). Use the latest seo_version. Stale writes return 412. POST /scans under the same workspace accepts optional repair=true for the local fixture only. Consent remains required.

## Campaigns

Owner/editor GET /v1/workspaces/:wid/campaigns returns workspace briefs, typed drafts, source choices and approved CTA paths. POST there accepts save, compile, edit, regenerate (zero-based index), undo, duplicate or cancel. Existing records require id and revision. 409 indicates stale, cancelled or locked state. 400 indicates invalid fields or constraints. POST /interpret below the same route requires an enabled provider and the owner access check. It returns proposed fields only.

## Content Studio

Under /v1/workspaces/:wid/campaigns/:cid/studio, authenticated owner/editor GET returns the campaign and revision history. POST {revision,campaignRevision} generates a pack. Include snapshot for edits or restore. Invalid input returns 400, inaccessible campaign 404, stale write or missing source evidence 409. POST /assets accepts multipart image and rights=true. POST /render accepts photo and optional logo IDs, color, layout, alt, x, y and zoom. Returns private PNG bytes. Both answer 503 with `retryable` when the picture storage does not answer, and nothing is saved. GET /demo/source and /demo/cta return local fixture text with demo mode enabled.

## Reviews

GET /v1/workspaces/:wid/reviews lists permitted rows, role and connection options. GET /:rid/image beneath this route renders the authorized attachment privately. POST /connect checks a session-only Application Password or local simulation. POST /submit binds campaign, revision, slot, optional reviewer membership and destination. POST to the collection requires id, version and action. Supported actions are comment, resolve, changes_requested, approve, reject, revoke, draft and publish. A parent identifies the thread. `text` with changes_requested or reject is stored as a comment next to the decision, and `parent` makes it a reply to an open one (409 for a closed one). Without `text` only the decision is stored. Send no `text` with approve. Only assigned owner/reviewer can decide. Owner controls delivery. Refresh after every action and inspect delivery.status even after HTTP success. Conflicts return 409 or a stored conflict outcome.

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

## WordPress staging

WP_STAGING_WRITES allows drafts and WP_STAGING_PUBLISH also allows publishing. Both are off by default, and a blocked action returns 403. GET /v1/workspaces/:wid/reviews returns stagingPublish.

POST /v1/workspaces/:wid/reviews/connect returns 400 with the cause, such as a certificate, address or permission problem.

POST /v1/workspaces/:wid/reviews/reconcile accepts not_sent for a WordPress item with an uncertain or conflict result and no recorded post. Only the owner can use it. The item can then be sent again.

In demo mode the review queue returns an empty staging origin and stagingPublish is false. External WordPress requests are rejected even with staging flags present. When both connection options are unavailable, review and HTML export continue to work.

## QA audit · 2026-12-27

The health and destination responses now include OpenAPI content schemas. See the [operation inventory](qa/evidence/api.csv) and [contract test](../tests/integration.test.ts).

## Workspace tools · 2026-12-27

Every route needs a session and membership. Another workspace returns 404.

| Route                                           | Role          | Purpose                                                                                                                                                                                      |
| ----------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /v1/workspaces/:wid/overview                | Member        | Credits and runs (owner, editor), leads (not reviewer), items to decide, last delivery and channel state (owner), and the plan: name, status, end, days left, readonly, renews and unstarted |
| GET /v1/workspaces/:wid/search?q=               | Member        | Campaigns, posts and ideas the role may read. Two to 80 characters. A viewer gets an empty list                                                                                              |
| GET /v1/workspaces/:wid/activity?group=&cursor= | Owner         | Ten entries for each page, with nextCursor                                                                                                                                                   |
| GET and POST /v1/workspaces/:wid/ideas          | Owner, editor | List, create, edit, move and delete. A change needs the current revision, or it returns 409                                                                                                  |
| PUT /v1/workspaces/:wid                         | Owner         | Business profile with its revision. A stale revision returns 409                                                                                                                             |

POST /v1/workspaces/:wid/access accepts leave from any member except the owner, who gets 409. POST /v1/workspaces/:wid/billing accepts keep to withdraw a deletion request. Campaign briefs accept days, a list of weekdays from Sunday 0. Without it Tuesday and Thursday apply.

## Production server · 2026-12-27

- POST /v1/workspaces/:wid/reviews/connect also takes mode site with site, user and password. The site must be an address that the workspace has verified. The password is stored encrypted and never returned. Only the owner can call it.
- POST /v1/workspaces/:wid/reviews/wordpress/disconnect deletes the stored login.
- GET /v1/workspaces/:wid/reviews returns wordpress with ready, live, sites and connection for the owner. Draft and publish commands with auth mode site use the stored login and need no password.
- POST /v1/account/close takes the password, or the authenticator code for a Google account. An owner of a workspace gets 409.
- Billing returns erases, the date on which a requested deletion happens, and contact, the support address.
- An unexpected error returns 500 with a trace code. The same code is in the server log.
- Outside local mode the API documentation at /docs is off, demo routes return an error and sign-up needs a listed address or an open invitation unless SIGNUP_MODE is open.

## Weekly draft eligibility preview

Owner only. Send `POST /v1/workspaces/:wid/automation` with action `rule_preview`, campaign and reviewer UUIDs, weekday 0–6 (Sunday first), time `HH:mm` and cap 1–100. Returns `next`, `timezone`, `drafts` (channel and date), `reviewed`, `limited` and `continues`. No draft text is generated. Uses the same validation as creating a rule. An existing active or paused rule for the selected campaign returns 409. See [decision 0025](adr/0025-workspace-and-rule-preview.md).

## Conditional weekly drafts

Owner-only `POST /v1/workspaces/:wid/automation` now supports optional `conditions` on `rule` and `rule_preview`. Supply the complete object with `reviewLimit` (null or an integer from 1 through 100), `waitForChanges` and `respectPause` (booleans). Preview returns a `check` with counts and reasons. For existing rules send `rule_check` or `rule_conditions` with id, revision and conditions. The first only reads. The second saves the new settings, increments the revision and writes an audit event. Stale and revoked rules return 409. See [decision 0026](adr/0026-conditional-weekly-rules.md).

## Local quote email follow-up

Owner-only `GET /v1/workspaces/:wid/followups` returns a sequence and the most recent 100 test contacts. POST actions are `save`, `pause`, `stop` and `stage`. Mutations check the current revision. Steps contain a plain-text subject, body and a delay in minutes. The owner demo form accepts either the original site event or a wrapper with `event` and `signup` containing `email` and `optIn: true`. Only a new simulated form success may enroll. The signed website endpoint still accepts only the original event. `POST /v1/email-choice` accepts workspace, id, action and the purpose-specific token from the email. See [decision 0027](adr/0027-local-followup.md).

On a server with `FOLLOWUP_LIVE=true` the same routes work with real addresses. `GET` takes `before` (a contact ID from `next`) and `find` (a part of an address), and answers with `live`, `sender` and `next`. `save` needs a `sender` with `replyTo` and `address`. `erase` removes an address for good. People join through `POST /v1/forms/:wid/:key` with the fields `followup_email` and `followup_consent`, or through the signed event with a `signup`. `POST /v1/email-choice/:workspace/:id/:token` takes the unsubscribe button of a mail program, and `GET` on the same address leads to the page. See [decision 0047](adr/0055-live-follow-ups.md).

## Custom webhook and private reports

Owner-only GET and POST under `/v1/workspaces/:wid/crm` read the latest 40 delivery events and accept configure, test, sync or retry with a revision. A test has no contact data. Sync requires a confirmed, staged contact ID. Retry uses the failed event ID. The demo accepts no URL or key from the client. With `CRM_LIVE=true`, `connect` takes the address of a receiver, and `POST /v1/workspaces/:wid/crm/key` shows the signing key or replaces it. Updates start after an accepted test. The internal POST `/v1/crm-receiver` requires the original signed body and a matching queued event. See [the event contract](adr/0028-crm-reports.md).

GET and POST `/v1/workspaces/:wid/weekly-reports` return the owner preview, schedule and 12 recent snapshots or replace the schedule with active, revision, weekday (Sunday is zero) and clock (24-hour HH:mm). The timezone is read from the workspace. Stale changes return 409.

## Inbox automation and launch preparation

Local owner and assigned editor access is available at GET and POST `/v1/workspaces/:wid/inbox`. Actions are receive, settings, assign, draft, status and simulate. Editors can write drafts for assigned threads only. The optional signed POST `/v1/workspaces/:wid/inbox/webhook` is off by default. See [request details](adr/0029-inbox.md).

## Supervised client rehearsal

GET and POST /v1/workspaces/:wid/client-pilot require a local demo owner. POST takes revision, action (save, start, pause, resume, close), checks, blocker and people as in packages/contracts/client-pilot.ts. GET returns revision 0 before creation. Responses are private and uncached. Invalid inputs return 400, unauthorized roles 403, unavailable workspaces 404 and stale or illegal transitions 409. Reload and reconcile before retrying.

## Local release review

[Operation inventory](qa/evidence/api.csv) covers 149 operations at 122 paths on 2026-12-31. Every one documents its successful answer: 146 a JSON body or a file, 3 a redirect. JSON request schemas use input validation contracts where available. The Studio image form accepts multipart image and rights. The five simulated channel families share a set of possible actions in Swagger. Only the matching channel action applies, and revoke routes require revoke. The sandbox billing event documents its envelope. Runtime validation, signing, role checks and revision rules still apply.

GET /v1/workspaces/:wid/billing/automation-export returns automation.json to a local demo owner including during read-only expiry. The regular workspace download remains separate. This archive contains confirmed, non-withdrawn contacts, inbox content, workflow rules, CRM event status, email sequences, report settings and history. It excludes connection credentials, CRM endpoints, contact secrets and pilot notes. Treat user-authored content as private.

## B2B and B2C performance

GET and POST /v1/workspaces/:wid/outcomes require an owner. GET accepts month (YYYY-MM) and segment (B2B or B2C). POST requires the same fields plus revision and the full set of nullable integer figures defined in packages/contracts/outcomes.ts. All amounts are USD cents. Reads return current and previous, each nullable. Create with revision 0, then use the latest revision. Invalid submissions return 400 and conflicts 409. Responses are private and uncached. Exports are generated in the owner browser from the saved month only.

## Sales CRM

`/v1/workspaces/:wid/sales` requires an authenticated workspace owner. GET returns the private profile, sale, campaign-choice and entry lists. GET `/monthly?segment=B2B&month=2026-01` returns only gross sales, refunds, first-time customers and an activity flag. POST commands are `create`, `edit`, `erase`, `open`, `advance`, `record` and `import`. POST `/preview` accepts a normalized array of 1–100 transactions and returns rows, added count, expiry and signature. Submit rows, expires and signature with the import action. Duplicate references with identical details are safe to replay. Changed references or invalid transitions return 409. Amounts are positive integer USD cents. See [examples](qa/SALES.md) and [contracts](../packages/contracts/sales.ts).

## Workflow builder

GET and POST /v1/workspaces/:wid/journeys require an owner. POST actions are `preview`, `save`, `enable`, `pause`, `approve`, `cancel`, `complete` and `retry`. `preview` returns the dry run and saves nothing. Every other action returns the workflow list with its tasks. GET /journeys/mine and POST /journeys/mine serve assigned tasks to owners and editors. A stale revision or a changed eligibility returns 409. See [ADR 0034](adr/0034-journeys.md).

## CMO desk and tasks

GET /v1/workspaces/:wid/strategy returns the owner desk: scorecards, open recommendations, goals, audiences, tests, decisions, ratings and brief history. POST takes one of `audience`, `audience_archive`, `goal`, `goal_close`, `experiment`, `experiment_close`, `decide`, `outcome`, `score`, `briefing` and `position`, and returns the new desk. POST /strategy/advise returns a short AI explanation, or 403 while the quality gate, the model switch or the daily budget is closed.

GET /strategy/budget?month=2027-01 returns the plan of a month with the requests, won jobs and costs of each line, up to three months ahead. POST saves `month`, `revision` and `content`. GET /strategy/review?quarter=2026-Q4 returns the numbers, goals, decisions and tests of a quarter with the owner's answers. POST saves `quarter`, `revision` and `content` with `keep`, `stop` and `start`. Without a parameter both return the running period. A stale revision returns 409. All of them are owner-only and money is in USD cents. See [ADR 0056](adr/0056-marketing-plan.md).

GET and POST /v1/workspaces/:wid/tasks serve owners and editors. An owner uses `create`, `move`, `finish` and `reopen`. An editor may finish or reopen assigned tasks only.

## Ad costs and ad previews

GET /v1/workspaces/:wid/economics?from=2026-12-01&to=2026-12-30 returns spend, leads, recorded sales, channel credit and the monthly comparison for up to 185 days. POST /economics/preview takes 1–300 normalized rows and returns new, unchanged and corrected rows with an expiry and a signature. POST /economics saves exactly those rows. GET and POST /v1/workspaces/:wid/ads hold previews with the actions `save`, `approve`, `withdraw` and `archive`. All routes are owner-only. Money is in USD cents.

## Client reports, links and portfolio

GET /v1/workspaces/:wid/client-reports returns published reports to members and everything to the owner. POST takes `brand`, `create`, `publish`, `withdraw` and `share`. The link of a new share appears in that one response only. POST /client-reports/logo takes a multipart image. POST /client-reports/revoke turns off a link and works in a read-only workspace. GET /v1/portfolio lists the first 20 owned workspaces.

POST /v1/shared-reports is public. It takes workspace, id and token, and returns the report or 404. The limit is 60 requests a minute for each address.

GET /v1/workspaces/:wid/billing/growth-export returns sales-strategy.json to the owner, also during read-only expiry. The response contract lists every field.

## Live connections

Owner routes. All of them need a signed-in owner.

- GET /v1/channels/:wid returns the state of five networks: ready, enabled, health, account, options, expires, notice and revision.
- POST /v1/channels/:wid/:network/start returns the sign-in address of the network. GET /v1/channels/callback receives the answer and returns to the Channels view.
- POST /v1/channels/:wid/:network takes action select, check or disconnect with the current revision.
- POST /v1/workspaces/:wid/reviews/website/connect takes platform, site and login. The WordPress route /connect stays.
- POST /v1/workspaces/:wid/reviews/channel/verify reads a sent post again and never sends one.
- GET /v1/account/allowance says what the signed-in person can do next: next is `trial` (the first workspace, free), `plan` (another workspace, which needs its own plan) or `none`, with the workspace that needs a plan first, and a message for the page. POST /v1/workspaces follows the same rule and answers 403 with `plan_needed`. Decision [0053](adr/0053-one-trial.md).
- POST /v1/workspaces/:wid/billing/checkout takes plan, and today to skip the rest of the trial. It returns an address at Stripe or Polar. /billing/portal returns the page where the customer changes or cancels the plan. Both answer 404 while BILLING_LIVE is off and 409 with a reason when a subscription is already running or the service does not answer.
- POST /v1/workspaces/:wid/billing/start ends the trial of a chosen plan and takes the first payment. A refused card answers 409 and the trial goes on.
- GET /v1/workspaces/:wid/billing also returns linked (a subscription runs at the payment service), partner (its name) and test (only test cards work). During a trial with a chosen plan subscribed is true and state.next names the plan.

Public routes.

- POST /v1/billing/stripe accepts signed messages of Stripe, POST /v1/billing/webhook those of Polar. Only the address of the chosen service answers, the other one returns 404.
- POST /v1/forms/:wid/:key counts a form as a lead. A repeat of the same message answers "duplicate". The limit is 300 requests a minute for each workspace.
- GET /v1/media/:token/image.jpg serves one approved image for 45 minutes.

## Workflow and retention review

The automation and client portal reads, automation commands, follow-up settings, email preference receipt, CRM controls and receiver, inbox reads and commands and inbox webhook now publish success shapes. See packages/contracts/automation-responses.ts and the [local audit](evidence/Workflow-Review/README.md). The CRM receiver requires an idempotency-key matching the event ID.

## Phone app

The app uses the same routes as the website. [Guide for the app](MOBILE.md) · [Decision](adr/0042-phone-app.md) · Contracts in packages/contracts/app.ts.

**Token.** Send `Authorization: Bearer <token>` instead of a cookie. The Origin rule applies to requests with a cookie. A wrong token answers 401 and never falls back to a cookie.

| Route                                      | Use                                                                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| POST /v1/sessions                          | Email, password and device. Returns a token, or a challenge when a code is needed              |
| POST /v1/sessions/verify                   | Challenge with an authenticator or recovery code. Returns the token                            |
| POST /v1/sessions/handoff                  | Website only. Returns a link that opens the app for a signed-in person                         |
| POST /v1/sessions/browser                  | Code of that link with the secret of the app. Returns a token                                  |
| GET /v1/sessions/current                   | Person, expiry and device                                                                      |
| PUT /v1/sessions/current/device            | Version and push address, at every start of the app                                            |
| GET /v1/sessions, DELETE /v1/sessions/:id  | All signed-in devices. `current` ends the own session                                          |
| GET /v1/app                                | Oldest accepted version, stores, scheme and public links. Needs no sign-in                     |
| GET /v1/app/links/ios and /android         | Served by the website as /.well-known files. 404 until the owner sets the app IDs              |
| GET /v1/workspaces/:wid/home               | Counts, next posts and problems for one screen                                                 |
| GET /v1/workspaces/:wid/schedule?from=&to= | Planned posts of up to 62 days                                                                 |
| GET /v1/workspaces/:wid/approvals          | `view` waiting or decided, `limit` up to 50, `cursor`. One item: /approvals/:id with `actions` |
| GET /v1/workspaces/:wid/notices            | Now also takes `limit` and `cursor`. POST read accepts `ids`                                   |
| GET /v1/workspaces/:wid/reviews/:rid/image | `?width=320`, 640 or 1080 returns a smaller JPEG                                               |
| POST /v1/connect                           | The app collects the result of a provider sign-in with the ticket from the link                |

**Errors.** Every refusal has `statusCode`, `code`, `retryable` and `message`. Codes: sign_in_required, mfa_required, plan_ended, plan_needed, forbidden, not_found, conflict, in_progress, already_done, idempotency_mismatch, invalid_idempotency_key, invalid_fields with `field` and `fields`, invalid_request, too_large (more than 1 MB of JSON), rate_limited with Retry-After, unavailable and server_error with `trace`. When every database connection is taken, a GET answers unavailable with Retry-After and `retryable: true`. A change answers `retryable: false`, because a part of it may be saved.

**Brand updates.** PATCH /v1/workspaces/:wid/facts/:id requires the current revision in If-Match, including double quotes. A stale value returns 412 with `precondition_failed`. Reload the latest fact before offering the action again. An updated revision needs a new replay key.

**Repeats.** Signed-in changes that accept `Idempotency-Key` are marked in the [local schema](MOBILE.md). Use 16 to 100 letters, digits, hyphens or underscores. A successful request reserves its key for 24 hours. The same session and workspace seat can retrieve the saved answer with `Idempotency-Replayed` while the role is unchanged. A different JSON body returns 409. Uploads use the key alone, so use a fresh one for each file. Refresh after `already_done`, including large responses and changes of session or role. Sign-in, session changes, public receivers and image rendering do not use this replay mechanism. The CRM receiver requires its own event ID.

## Workflow branches and mobile reliability

The [operation index](evidence/Release-Review/api-index.md) lists the 146 routes of that review with query names, response formats and optional replay support. `POST /v1/emails` came later. `pnpm api:export` writes a current index. The [release review](evidence/Release-Review/README.md) describes the separate checks for binary files and redirects.

## Single emails

`POST /v1/emails` sends one email to one person. The website reaches it at `/api/send-email`, an app with its token at `/v1/emails`. The email of the account must be listed in `EMAIL_API_USERS`. In local mode every signed-in account may send to a test address such as `ana@example.test`, which stays in Mailpit. Without `SMTP_LIVE=true` every address stays there.

```ts
const answer = await fetch("/api/send-email", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Idempotency-Key": crypto.randomUUID(),
  },
  body: JSON.stringify({
    to: "ana@customer.com",
    subject: "Your receipt",
    html: "<p>Thank you for your order.</p>",
    text: "Thank you for your order.",
  }),
});
// 200 { "status": "sent", "id": "<…>", "live": true }
```

Send `html`, `text` or both, each up to 100,000 characters. The whole request may have 1 MB.

| Status | Code               | Meaning                                                                                                    |
| ------ | ------------------ | ---------------------------------------------------------------------------------------------------------- |
| 200    |                    | The mail server accepted the email. That does not prove delivery. `live` is false for the local inbox      |
| 400    | `invalid_fields`   | `field` and `fields` name what is missing or wrong                                                         |
| 401    | `sign_in_required` | Nobody is signed in                                                                                        |
| 403    | `forbidden`        | The account is not listed, or the request came from another website                                        |
| 429    | `rate_limited`     | More than ten emails in a minute                                                                           |
| 500    | `email_failed`     | The mail server failed. `message` names the cause. Repeat only when `retryable` is true, with the same key |

Code on the server calls `sendEmail({ to, subject, html, text })` from packages/providers/mail.ts. It throws an `EmailError` with `code` and `retryable`.

## Quote requests, reviews and customer emails

Owner routes, unless another role is named. Contracts are in packages/contracts: leads.ts, customer-sources.ts, reputation.ts, google-profile.ts, photo-post.ts, report-mail.ts and customer-mail.ts.

- GET and POST /v1/workspaces/:wid/leads read and change quote requests, the form and calls that were added by hand. GET takes `find`, a part of a name, a number, an email or the text. GET /leads/export returns all requests as a CSV file, for the owner only, and leaves a line in the access history. GET /leads/:id/photo returns one photo. GET /leads/sources takes month and returns where customers came from.
- GET and POST /v1/workspaces/:wid/reputation hold the review link, the message and who was asked.
- GET and POST /v1/workspaces/:wid/google read the reviews and details of the connected profile, and send or remove an answer. GET /google/month takes month. The limit is 20 requests a minute for each workspace.
- GET and POST /v1/workspaces/:wid/photo-posts turn one or two photos into drafts. Editors may use it too.
- GET and POST /v1/workspaces/:wid/client-reports/weekly hold the weekly email to the client.
- GET and POST /v1/workspaces/:wid/customer-mail hold the sender, the consents and the letters.

Public routes.

- GET and POST /v1/quote/:key show one form and take a request. A repeated request is stored once.
- POST /v1/stop-emails takes workspace, kind, id and token from a stop link. It answers the same way when it is pressed again.
