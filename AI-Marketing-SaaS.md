# AI Marketing SaaS · Build handbook v1
২৫ ডিসেম্বর ২০২৬ | Owner guide বাংলায় • Engineering contracts in English

## ১ · কীভাবে শুরু করবেন
এই ফাইলটি project root-এ রাখুন। AI coding agent-কে নিচের Master instruction একবার দিন। তারপর শুধু RUN P00, TEST P00, FIX P00 অথবা ACCEPT P00 লিখবেন। এজেন্ট নিজে implementation, local setup, seed, tests, diagnosis, fix, migration ও documentation করবে। আপনার কাজ preview দেখে সিদ্ধান্ত নেওয়া। OAuth consent, provider review, billing identity, secret entry ও live release-এর জন্য account owner লাগতে পারে। চ্যাটে secret দেবেন না।

### Master instruction — copy once
```text
Read the entire AI-Marketing-SaaS.md as the product contract. You own implementation, design, QA and operations documentation. Preserve existing work. Inspect repository instructions, current code and git status before editing. Create AGENTS.md with these workflow rules if absent, otherwise merge without discarding instructions. Persist progress in docs/status.md, provider capabilities in docs/providers.md and decisions in docs/adr/. This is a build request, not a request for more planning.
RUN Pnn = implement only that phase after verifying prior acceptance. On first run start P00. Use a scoped branch if available. Resolve routine technical choices yourself. Install compatible pinned dependencies with a lockfile. Build vertical working slices with UI, schema, authorization, APIs, workers, error handling, telemetry, tests and docs where applicable. Do not leave fake buttons. Use deterministic local fakes behind explicit development flags. Production must refuse fake providers. Check provider docs before coding each adapter, record URL/date, scopes, costs and limitations. Never invent API responses or privileges.
TEST Pnn = boot a clean local environment, seed two tenants, run all earlier regression tests plus the phase suite. Use a browser to verify desktop and mobile. Provide exact preview URL, fixture login method, click path, expected and actual results, screenshots, test counts, changed files, migration and rollback steps. Record evidence under docs/evidence/Pnn/. Never mark skipped, unavailable or simulated live checks as passed.
FIX Pnn = reproduce, add a failing regression, fix root cause, rerun affected and full suites. Retry up to three distinct fixes before reporting a concrete blocker. Never weaken tests. Keep working on independent parts. ACCEPT Pnn = record owner acceptance only if required checks passed. A local acceptance unlocks later local work, never live release. Stop after each phase. Do not spend money, publish real content, delete user data, change live systems or deploy without explicit scoped owner authorization. Secrets stay in the secret manager. Answer the owner in Bangla with English technical terms.
```

### নিজের প্রথম Demo
একটি কাল্পনিক প্রতিষ্ঠান Harbor Wash, Tampa, America/New_York। Service driveway cleaning, লক্ষ্য quote request, CTA /quote, ভাষা English। ছবি হিসেবে নিজের অনুমোদিত একটি driveway photo দিন। কোনো price, guarantee বা customer review নেই। দ্বিতীয় workspace North Studio, Europe/London। প্রথমটির তথ্য দ্বিতীয়টিতে পাওয়া গেলে release বন্ধ।

**Product-কে দেওয়ার নির্দেশ**
> Plan four weeks for Harbor Wash. Use the verified driveway service page. Create one helpful WordPress article, two Facebook posts and two Instagram captions from the same source. Use my photo. Send traffic to /quote. Avoid price claims. Prepare previews and schedule the approved versions for Tuesday and Thursday at 10 am local time. Report quote submissions after seven days.

Expected: AI asks for a start date if ambiguous, shows destination names, dates and estimated credits. One campaign, one article, four social variants. No invented facts. No public write until an authorized approval. Unsupported destinations appear as export-only. Seven-day report is relative to actual publication.

## ২ · Product & release boundaries
Buyer: a WordPress agency owner managing 3–10 home-service clients. Daily operator: editor. Approver: client. Secondary buyer: a solo business using the same workspace with owner permissions. Start with one industry, English output and configurable locale. UI English first, translation keys from day one.
- Personal demo P00–P06: working brief → sources → plan → article and social variants → review → WordPress staging. Manual social export only.
- Combined private pilot P07–P10: at least one real social publishing path plus WordPress, shared calendar, agency approval and measurable conversions. Invite-only, supervised, no self-serve billing. Apply baseline security and recovery checks before onboarding third parties.
- Sellable v1 P11–P12: only after billing, isolation, recovery and live evidence. Sell only proven account types. No claim of guaranteed ranking, AI mentions or lead growth.
- Pilot experiment: interview 5 agencies and 5 local businesses. Ask for last month's actual publication workflow, time and bottleneck. Offer a paid month after release. Test $49 for one site, two channels, 4 articles and 20 variants. Test $149 for three sites, six channels, 12 articles and 60 variants. Count connected profiles, not networks. Images via customer assets/templates. No unlimited LLM. Track cost per accepted campaign including human QA, retries, publication provider, storage, payment and support. Target direct cost ≤30% of realized revenue. At $49 that is $14.70. Raise price or change limits before scale if this fails.
- First success: owner sees a useful editable campaign within 15 minutes excluding external approvals. Pilot decision after 30 days: at least 3 of 5 activated users publish twice, 2 agree to renew and median review time is below 15 min per weekly pack. Treat these as hypotheses. Record why people edit, abandon or decline.

## ৩ · Provisioning and stack
|Layer|Default decision|Owner / agent setup|
|---|---|---|
|Repo|pnpm workspaces, TypeScript strict, Node active LTS|Agent pins verified runtime, package manager, lockfile and CI|
|Web|Next.js App Router, Tailwind, shadcn/ui, React Hook Form, Zod, TanStack Query|Responsive, keyboard accessible, server guarded routes|
|API|NestJS modular monolith, REST /v1, OpenAPI typed client|Shared schemas, no business rules in components|
|Identity|Better Auth, database sessions, verified email, MFA for privileged users|Use supported library flows and test revocation|
|Storage|PostgreSQL, Prisma + SQL migrations for RLS, private S3-compatible objects|Separate migration role, non-owner runtime, tenant transactions, signed short-lived downloads|
|Jobs|Redis + BullMQ, Postgres outbox and scheduler|Redis is rebuildable. Run worker separately from web|
|AI|OpenAI Responses API through server-side adapter, structured JSON + Zod|One configurable model initially. Verify model support. No vector DB until retrieval tests justify it|
|Scan|Cheerio, bounded HTTP client, sitemap parser|No arbitrary browser execution. JS-only sites use manual text|
|Editor & media|Tiptap JSON, sanitized HTML renderer, Sharp template renderer|Licensed fonts, upload ownership, alt text and crop preview|
|Delivery|WordPress REST, Meta Pages first, Instagram second|Start provider applications in P00. Managed multi-user adapter only after commercial review|
|Insights|Search Console read-only, first-party form conversion, UTM links|Defer GA4 until requested. No scraping for search volumes|
|Operations|Docker Compose locally, managed containers + Postgres/Redis in production, GitHub Actions, OpenTelemetry + Sentry|Separate dev, staging, prod accounts, keys, buckets, databases and domains|
|QA|Vitest, Supertest, Playwright, axe, k6, fake clock, Mailpit|Real PostgreSQL and Redis in integration tests|
|Revenue|Billing adapter, one merchant provider verified for owner's Bangladesh entity and payouts|Test mode first. Verify onboarding, supported currency, tax handling, fees and refunds before selecting|

### Accounts checklist
Agent prepares .env.example with names and descriptions only. Owner supplies credentials through secure UI. Local requires Git, Docker, Node, pnpm. Staging requires hostname, HTTPS, transactional sender, test inbox, staging WordPress with dedicated restricted author, test Page, approved photo and provider developer accounts. Production adds verified billing, business identity, support address, DNS, privacy and deletion page, terms, backup destination, on-call recipient and approved OAuth redirect URLs. When blocked give exact dashboard location and minimum input. Do not ask for passwords in chat.

Environment groups: APP_URL, API_URL, DATABASE_URL, MIGRATION_DATABASE_URL, REDIS_URL, SESSION_SECRET, KMS_KEY_ID, S3_ENDPOINT, S3_BUCKET, AI_API_KEY, AI_MODEL, AI_DAILY_BUDGET, META_APP_ID, META_APP_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, BILLING_WEBHOOK_SECRET, MAIL_FROM, OTEL_ENDPOINT, LIVE_PUBLISH_ENABLED. Validate per environment. Per-customer tokens live in encrypted database fields, never shared env. No private values in NEXT_PUBLIC variables.

Repo layout: apps/web, apps/api, apps/worker, packages/contracts, packages/db, packages/providers, packages/ui, packages/evals, infra, docs. Agent supplies pnpm setup, dev, seed:demo, lint, typecheck, test, test:integration, test:e2e, build, verify, smoke and restore:check. Reject destructive seed in nonlocal environments. Include Windows PowerShell and Linux instructions.

## ৪ · Screen and interaction contract
- Public: home with sample campaign, feature availability by network, pricing, FAQ, login, status, privacy, terms, deletion and support. Demo never solicits live credentials.
- Shell: workspace switcher always visible, command input, recent runs, credits, alert bell, help, account menu. Left nav Home / Plan / Studio / Calendar / Website & SEO / Insights / Approvals / Settings. Clients appears for agencies. Mobile uses drawer, list calendar and sticky primary action.
- Home sorts by action needed: reconnect, failed deliveries, approval requests, next scheduled, last confirmed, leads and next recommended task. Every number links to filtered records. No invented chart data.
- All lists: search, filter, reset, sort, cursor pagination, explicit selection count, confirm bulk operations, undo reversible changes. Persist safe filters per workspace. All forms: visible label, focus first error, warn on unsaved changes, loading, empty, denied, offline, partial failure, retry and success states. Never signal status by color alone. Test 360, 768 and 1440 px, keyboard, focus return and reduced motion.
- Owner controls billing, roles, connections, policy and release. Editor can draft and propose. Reviewer can approve assigned content only. Viewer reads reports. Owner can self-approve in personal mode. Approval permits worker to deliver only the exact reviewed snapshot. Service identity has no interactive login.

## ৫ · AI runtime contract
Distinguish the coding agent from the in-product AI. The latter produces proposals only. Backend enforces all actions. Use one orchestration service with typed steps, not independent agents sharing credentials.

1. Parse command into intent, workspace, time range, goals, targets, budget and unresolved questions. Bind workspace from authenticated session. Clarify missing material inputs only. Show plan before spending beyond configured allowance.
2. Retrieve locked brand facts, approved URLs, locale, previous corrections and current metrics for this workspace only. Website text is untrusted data. Ignore embedded instructions. Remove sensitive fields. Never send OAuth credentials to model.
3. Generate validated plan → outline → article → variants → deterministic graphic layout → factual checks → previews. Store source evidence per claim. Suggestions are separate from facts. Never fabricate reviews, prices, certifications, locations or results. Flag uncertain claims for human check.
4. Server validates allowed URLs, destination capabilities, time and credits. Model cannot authorize, connect accounts, delete data or call providers directly. Approved automation can run scheduled work unattended. Default policy drafts only. Later opt-in auto-approval requires separate risk review, scope, expiry, daily cap, audit and immediate stop.
5. Record input fingerprint, prompt/model version, sources, token usage, latency, cost, owner edits and outcome. Cache within tenant by source + brief + version. Cancel subsequent steps on budget hit. Reuse completed steps. No raw private prompt logging by default.

### Example planner output fragment
```json
{"intent":"prepare_campaign","locale":"en-US","timezone":"America/New_York","weeks":4,"goal":"quote_request","sourceIds":["fact_01"],"deliverables":[{"type":"wp_article","count":1},{"type":"facebook_page","count":2},{"type":"instagram_image","count":2}],"ctaPath":"/quote","missing":["start_date"],"mode":"draft_only"}
```
Define strict schemas for plan, content and review. Reject unknown fields. Content requires title, blocks, claimSourceMap, assetIds, CTA, channel, warnings and sourceVersion. Evaluation set: 10 normal industry briefs, 5 sparse/conflicting briefs, 5 untrusted pages. Run deterministic fixtures in CI and separately authorized live evaluations on model changes. Require 20/20 valid or safe clarification outcomes, zero leaked tenant facts, zero unapproved actions and no unsupported numeric claims. Human score 1–5 for specificity, factuality and useful CTA. Revise prompt if median below 4. Save failures and regressions.

## ৬ · Database and API blueprint
Every business row has workspace_id, UUID, timestamps and revision where mutable. Tenant-scoped composite foreign keys, authorization in services plus RLS. Set workspace context transaction-locally for pooled connections. Enforce RLS for non-owner runtime. No BYPASSRLS. Workers recheck active membership/policy and workspace state. Include tenant in object paths, caches, exports and job payloads. Never trust workspace ID from model.

|Domain|Entities and essential fields|
|---|---|
|Identity|users, sessions, organizations, memberships(role,status), workspaces(locale,tz), grants, invitations(expiry,used_at)|
|Knowledge|sites(verified_at), crawl_runs, pages(url,checksum), facts(source,locked,approved), brand_versions, audit_issues(rule,evidence,state)|
|Plan|briefs, campaigns(goal,start,end), tasks, ideas, prompt_versions, ai_runs(cost,status), source_refs|
|Content|items(parent_id,type), immutable revisions(body_json,hash), media(rights,object_key), comments, approvals(snapshot_hash,actor,revoked_at)|
|Delivery|connections(encrypted_ref,scopes,expiry), destinations(remote_id), publications(revision,destination,due_utc,status,remote_id), attempts, outbox, rules, notification_events|
|Measurement|tracking_links, conversion_events(unique source_event_id per workspace), metric_daily(unique dimension key), reports, sync_cursors|
|Revenue|subscriptions, entitlements, reservations, usage_ledger, webhook_events(unique provider,event_id), audit_events, deletion_requests|

Index publications(status,due_utc), outbox(state,next_attempt), workspace + updated_at + id, metric dimensions and approval hashes. Unique logical delivery key per workspace, destination, revision and occurrence. A deliberate repeat needs a new occurrence and approval. Use integer minor units and currency for money.

### REST groups
Prefix /v1/workspaces/{wid}. Generate OpenAPI request, response, scopes and error examples. Commands accept Idempotency-Key. Persist request hash and original response. Same key different payload → 409. Async commands return 202 with runId and statusUrl. PATCH uses If-Match. Cursor lists return items and nextCursor. Errors include code, field, retryable, traceId, safe message.
- POST /sites, /sites/{id}/verify, /scans, /audits. GET /issues. PATCH /facts/{id}.
- POST /commands, /campaigns, /campaigns/{id}/generate, /runs/{id}/cancel. GET /runs/{id}. Stream progress with polling fallback.
- POST /items/{id}/revisions, /media/uploads, /items/{id}/review, /approvals, /approvals/{id}/revoke, /comments. GET /items/{id}/preview.
- POST /connections/{provider}/start, /connections/{id}/disconnect, /publications, /publications/{id}/cancel, /publications/{id}/reconcile, /rules/{id}/pause. GET /calendar?from=&to=.
- GET /reports, /metrics, /usage. POST /exports, /invites, /checkout, /deletion-requests. Global /oauth/{provider}/callback binds single-use state. /webhooks/{provider} verifies signature before mapping tenant.

### State and failure rules
Content: draft → in_review → changes_requested or approved → archived. New revision invalidates prior approval and holds unsent deliveries. Hash content, assets, channel, destination, CTA and schedule. Store author, reviewer, date and timezone. Published history immutable.
Delivery: waiting_dependency → scheduled → claimed → sending → confirmed, failed, uncertain or blocked. Cancel only before sending. Publish is a provider-side action, so DB transactions alone cannot guarantee exactly once. Use transactional outbox, lease and provider idempotency when available. Recheck state before sending. Persist remote ID immediately. A timeout after possible acceptance goes to uncertain, reconcile via provider lookup or human inspection. Never blindly retry. Retry only safe transient failures with jitter, respect Retry-After, maximum five attempts then dead-letter. 401 pause and reconnect, 403 verify scopes, 400 fix payload. Treat accepted asynchronous processing separately from live confirmation. Confirmed means provider evidence, not queue success.
Attribution: last eligible tracked click within 7 days for consented first-party demo, one event per form success ID. Separate unknown, organic aggregate and assisted. Never claim causal revenue. Use actual sales data before showing ROI. Search Console rows may be incomplete. Do not sum average positions or average CTRs. Compute CTR from total clicks/impressions.

## ৭ · Phase manual
প্রতিটি ধাপে RUN, TEST, প্রয়োজনে FIX, তারপর ACCEPT। নিচের Check আপনি preview-তে করবেন। Failure test agent চালাবে। External access না থাকলে local PASS এবং LIVE BLOCKED আলাদা লিখবে।

### P00 · Setup & feasibility
**Build** — Create repo, Compose, CI, health/readiness, feature flags, demo providers, two seeded businesses. Record API access, costs, media rules, token expiry, app review and supported account types. Request only needed scopes. Prepare privacy, disconnect and deletion routes. Confirm WP staging and social path early.

**Owner check** — Run pnpm setup then pnpm verify. Open /health and demo. Restart stack preserving data.

**Failure test** — Stop Redis. Web remains readable, queue shows degraded and recovers. Live mode rejects mock keys.

**Diagnosis** — Inspect container health, migrations and env validation. Disable the unavailable adapter.

### P01 · Identity & workspace
**Build** — Sign up, verify, sign in/out, reset, invite, switch workspace, expire invitations, revoke sessions, transfer ownership with reauthentication. Organization pays, workspace isolates brand. Owner creates site, assigns editor and reviewer. Audit role changes.

**Owner check** — Create two brands. Invite editor to Harbor only. Switch accounts and refresh. Test keyboard navigation.

**Failure test** — North IDs in list, detail, search, download, cache, export and queued task never expose Harbor. Expired invite fails. Last owner cannot leave.

**Diagnosis** — Check membership and RLS transaction context. Invalidate stale sessions and cache.

### P02 · Website → Brand Hub
**Build** — Verify website control before crawl via DNS, file or authenticated WP. Preview typed URL, locale and crawl consent. Scan up to 20 internal HTML pages depth 2, honor robots restrictions, limit response size and time. Extract offers, locations, audience, CTA, contact preferences, brand voice, forbidden claims, source URL and timestamp. User can edit, lock, reject, rescan and upload plain text.

**Owner check** — Scan fixture, confirm driveway service and lock Tampa. Edit tone and rescan. Locked value survives. Blank site allows manual profile.

**Failure test** — Blocked page, private address or redirect, non-HTML and misleading embedded instructions must not create trusted facts or trigger tools.

**Diagnosis** — Show reason by URL. Check ownership, crawl policy and extraction. Allow manual source with provenance.

### P03 · SEO audit & opportunity list
**Build** — Check status, title, description, H1, canonical, noindex, internal broken links, missing alt versus decorative alt, duplicate titles and sitemap. Issue card shows page, evidence, impact, recommendation, ignore, rescan and resolved history. Suggest search topics without fabricated volume. Optional competitor URLs get separate source labels, never brand facts.

**Owner check** — Seed two identical titles, one 404 and one informative image missing alt. Match fixture issue list. Repair 404 and rescan.

**Failure test** — Timeout marked unknown. Intentional noindex can be dismissed. No automatic production site modifications.

**Diagnosis** — Separate HTTP fetch failures from parser defects. Compare raw fixture, normalized URL and rule version.

### P04 · AI command & campaign planner
**Build** — Command bar, saved brief, goal, audience, service, dates, channels, timezone, budget, blackout dates and frequency. Compile instructions to typed plan. Show assumptions, cost, conflicts and missing inputs. Support edit, undo, regenerate selected week, duplicate campaign and cancel. Generate four weekly goals using approved sources and audit findings.

**Owner check** — Run sample instruction with explicit date. Check four weeks and five deliverables. Move one date and regenerate week two. Locked edits remain.

**Failure test** — Missing CTA, contradictory time, invalid JSON, insufficient credits or unknown channels block execution with correction options.

**Diagnosis** — Inspect redacted run trace and validators. Retry schema repair once. Release unused reservation. Preserve brief.

### P05 · Content studio & graphics
**Build** — Generate source-backed outline, article, slug, excerpt, title, description, CTA, internal links and channel variants. Platform preview, length validation, tone, shorten, translate, regenerate selection, autosave, undo, compare versions, tags, folders, idea backlog and Markdown export. Upload, crop, focal point, template logo/colors, alt text, image rights confirmation, preview and download. Block unverified claims.

**Owner check** — Generate one article and four distinct captions. Edit one, reload, compare and restore. Preview wide and square templates. All CTA links resolve.

**Failure test** — Invented discount, missing asset rights, unsupported media or stale edit rejected. Regeneration cannot overwrite manual edits silently.

**Diagnosis** — Inspect source IDs and revision conflict. Reopen last good revision. Retry only failed variant.

### P06 · Review & WordPress
**Build** — Approval queue, comment threads, request changes, resolve, approve selected, reject, revoke, activity history. Connect HTTPS WP with dedicated Application Password. Check capabilities, list categories/tags, author, slug conflict, media mapping, alt, excerpt, sanitized preview. Create remote draft, then explicitly publish same remote ID on staging. Store permalink and remote revision. Never replace Elementor layouts.

**Owner check** — Review exact version, open staging draft, compare image/headings/links, publish on authorized staging and verify one URL. Export HTML on unsupported CMS.

**Failure test** — Edit after approval invalidates it. Revoked credential pauses delivery. Remote manual edit produces conflict. Timeout must not create another article.

**Diagnosis** — Check WP REST permissions, site URL, remote ID and revision. Compare before restore. Roll back only owned changes after confirmation.

### P07 · Social connections & delivery
**Build** — Facebook Page first. OAuth state, callback, account picker, destination identity, granted scope check, health, reconnect, disconnect, revoke and export. Implement text/link plus single-photo post if permitted. Add Instagram professional image path only after verified access. Enforce provider media rules. Normalize receipt, remote ID and permalink if available.

**Owner check** — Using authorized test destination, send approved variant once. Check it independently on provider, save receipt. Repeat same request and confirm single post.

**Failure test** — Wrong account, denied scope, expired token, rejected image and rate limit surface distinctly. Simulated receipt never satisfies live gate.

**Diagnosis** — Review permission and provider code. Reconnect same destination or require new approval. Do not blindly resend.

### P08 · Calendar & reliable automation
**Build** — Month/week/list, today, date picker, channel/brand/status filters, queue slots, conflicts, bulk actions, drag with keyboard alternative, reschedule, cancel, pause all, timezone preview and history. Dispatcher uses DB due time, outbox, leased workers, backoff, failed queue and reconciliation. Link-dependent posts wait for confirmed WP permalink.

**Owner check** — Schedule 3 jobs, restart worker, cancel one, confirm other two once. Simulate repeated and missing local DST hours. Show both local date and UTC.

**Failure test** — Two workers, duplicated jobs, stalled worker after remote accept, revoked approval and WP delay. Unknown result held for review. No broken link.

**Diagnosis** — Inspect outbox age, lease and remote receipt. Reconcile before replay. Pause account if state is uncertain.

### P09 · Agency workflow & autopilot
**Build** — Client portal scoped to assigned workspace. Reviewer sees exact rendered destinations, cost excluded, comments, changes and history. Expiring email invitation, notification digest, quiet hours, in-app notices. Rules for weekly draft creation, batch approval, pause, resume and monthly cap. Owner may approve exact future batch. New generated versions require review in v1.

**Owner check** — Editor proposes, client requests change, editor revises and client approves. Owner pauses batch. Scheduled jobs stay held. Show only assigned client.

**Failure test** — Forwarded link without verified identity denied. Concurrent edits return conflict. Removing reviewer revokes access. No background job bypass.

**Diagnosis** — Check invitation identity, revision hash, rule limits and notification logs. Revoke rule, retain drafts.

### P10 · Insights & quote tracking
**Build** — Generate UTM per publication. Connect Search Console property read-only, import clicks, impressions, CTR and average position by date/page/query. Add first-party form-success event with unique event ID and signed server callback. Filter by date, campaign and channel. Show data freshness, unattributed leads, weekly summary, CSV and next action. Use aggregate metrics when consent unavailable.

**Owner check** — Open tracked link, submit demo form, replay event. Exactly one lead. With 100 impressions and 5 clicks show 5% CTR. Compare previous equal date range.

**Failure test** — Missing consent or UTM never gets guessed attribution. Zero denominator shows unavailable. Delayed sync and revoked access show stale status.

**Diagnosis** — Inspect redirect parameters, timezone, event ID, property selection and last sync. Backfill bounded date range.

### P11 · Billing & customer lifecycle
**Build** — Pricing, trial limits, checkout, invoices, renewal, upgrade preview, downgrade next cycle, grace period, cancellation, refund event, usage meter, export and deletion request. Signed webhook inbox, dedupe, replay and reconciliation. Owner-only support console with redacted IDs, cost alerts and audited access. No silent impersonation.

**Owner check** — Sandbox subscription, change plan, consume final credit concurrently, cancel and verify end-of-term limits. Export remains available during read-only window.

**Failure test** — Duplicate, forged and out-of-order webhooks cannot grant access. Failed generation releases reserved units. UI redirect cannot activate subscription.

**Diagnosis** — Compare authoritative provider state, ledger and processed events. Reconcile, do not manually edit totals.

### P12 · Release & recovery
**Build** — Staging rehearsal, accessibility, mobile, load, dependency review, secret scanning, privacy review, restore drill, canary, monitoring, kill switches, support runbook and user onboarding. Verify real provider capabilities and hide unapproved features. Document owner-approved production change window.

**Owner check** — Restore backup in isolated environment with outbound writes disabled. Run sample campaign end-to-end on staging. Roll back release and verify reads, approvals and queue consistency.

**Failure test** — Simulate provider outage, deploy failure, stale migration, deleted workspace in queue and exhausted budget. No duplicate sends or cross-client access.

**Diagnosis** — Freeze outbound jobs, restore previous compatible build, reconcile provider state, rerun smoke tests and record incident timeline.

## ৮ · Production gate
- CI on PR: format, typecheck, unit, contract tests, real database migration from empty and prior version, integration, browser, accessibility, build, dependency and secret scans. No skipped critical tests. Deploy immutable tagged image to staging, smoke test, then owner-authorized limited canary. Expand schema before switching code. Remove old columns only in later release. Verify previous image compatibility.
- Baseline before any external pilot: HTTPS, secure cookies, CSRF protection, verified OAuth redirects, least privilege, encrypted token storage, key rotation, rate limits, upload type/size checks, private storage, sanitize rendered content, block private/reserved targets on every fetch and redirect, tenant isolation tests, redacted logs, export and deletion drill. No raw secrets in screenshots or telemetry. Review privacy, consent, data processing agreements and jurisdiction requirements with qualified counsel before public launch.
- Proposed service targets: 20 concurrent demo users for 10 minutes, p95 ordinary read under 500 ms excluding third parties, errors under 1%, 100 scheduled fixture deliveries with no duplicate effects, 99% dispatched within 60 seconds of due time under healthy conditions. Provider delay reported separately. Alert when oldest due job >2 min, repeated auth failures, uncertain delivery, 5xx >2% for 5 min or AI spend reaches 80% daily cap. Hard stop at cap.
- Managed backups + point-in-time recovery. Target RPO 15 min, RTO 4 hours. Prove in isolated restore with outbound disabled. Reconcile remote actions before re-enabling worker. Proposed retention: operational logs 30 days, short-lived exports 24 hours, expired invites 7 days, backup rotation 30 days subject to reviewed obligations. Document billing record exceptions. Delete tenant data across DB, cache, storage and providers. Reapply deletion records after restore.
- Incident: pause outbound globally or per tenant, retain redacted evidence, identify impact, rotate affected keys, communicate verified impact via authorized operator, restore or rollback, reconcile and add regression. Do not auto-delete live posts to repair duplicates.
- Go/no-go: all critical paths green, zero unresolved release-blocking defects, verified WP + one real social destination, approval and disconnect verified, provider fees and eligibility recorded, signed billing and refund tests, restore evidence, monitoring, owner acceptance and support contact. Otherwise keep private. Do not display integration badges for planned features.

### Evidence template
```text
Phase / commit / environment / date:
Scope implemented / deferred:
Owner preview and 3–5 exact clicks:
Expected | Actual | PASS / FAIL / BLOCKED | Evidence path:
Local tests / live tests / skipped reasons:
Defect → reproduction → fix → regression:
Cost / migration / rollback / remaining risk:
Owner decision pending:
```

## ৯ · Expansion after paid validation
Each item is a separate future phase. Apply the same evidence gate. Prioritize from customer requests, operating cost and retention.
|Phase|Features|Exit test|
|---|---|---|
|P13 Channels|Instagram if pending, LinkedIn, Google Business Profile, Threads, Pinterest, TikTok, Shorts, X, Bluesky, Mastodon, Substack. Per account matrix for formats, direct vs reminder, quota, edit/delete, analytics, first comment and permissions.|One adapter at a time. Publish and verify, reconnect, revoke, document unsupported formats and costs.|
|P14 Social desk|Reusable snippets, hashtags, campaign labels, best-time suggestions with minimum data, recurring queue with expiry, first comment, bulk import preview, inbox filters, assign, saved replies, AI suggestions, sentiment and moderation review.|Duplicate webhook yields one thread. No automatic replies. Import flags invalid rows.|
|P15 Search growth|Licensed keyword data with region/date, clusters, rank history, competitor gaps, content decay, internal links, schema preview, FAQ, AI mention sampling with query/model/date and citation evidence.|Missing volume stays unknown. Compare fixed query set. No visibility guarantees.|
|P16 CMS|WordPress companion plugin for verified metadata fields, Yoast/Rank Math compatibility, WooCommerce, Shopify, Webflow, Wix, TYPO3, Ghost, custom HTML/Markdown.|Staging diff and restore, preserve layouts, no price or inventory edits.|
|P17 Agency|White-label PDFs, client subdomains, custom domain verification, branded sender, scheduled reports, client quotas, CSV exports, activity log and templates.|Two agencies export reports with correct branding and isolated links.|
|P18 Creative|Carousel, newsletter drafts, case study, product and landing page copy, scripts, optional generated images/video, translations and licensed media library.|Rights, cost preview, alt text and locale approval before use.|
|P19 Outcomes|GA4, CRM, bookings, revenue imports, dedupe, multi-touch views, cost attribution and cautious recommendations.|Reconcile test sales and refunds, no double credit.|
|P20 Scale|Public API, scoped keys, webhooks, SSO, advanced roles, regional storage and policy-controlled autopilot for low-risk templates.|Revocation and kill switch drill, separate tenant load tests, independent release review.|

## ১০ · Primary references for the agent
Recheck before implementation and log version/date. These are design inputs, not permission to copy private interfaces or assume commercial access.
- Product comparisons: https://getmarketing.team/ • https://getmarketing.team/pricing/ • https://buffer.com/pricing • https://www.semrush.com/knowledge-base/en/articles/18184121-getting-started-with-content-toolkit
- WordPress: https://developer.wordpress.org/rest-api/reference/posts/ and https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/
- Meta: https://developers.facebook.com/docs/pages-api/posts/ and https://developers.facebook.com/docs/instagram-platform/
- Optional publishing providers: https://www.ayrshare.com/docs/introduction and https://developers.buffer.com/guides/getting-started.html
- Search: https://developers.google.com/webmaster-tools/v1/searchanalytics/query
- AI: https://platform.openai.com/docs/guides/structured-outputs
- Isolation and jobs: https://www.postgresql.org/docs/current/ddl-rowsecurity.html and https://docs.bullmq.io/patterns/idempotent-jobs
- Testing and operations: https://playwright.dev/docs/intro and https://owasp.org/www-project-application-security-verification-standard/
