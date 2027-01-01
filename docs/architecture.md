# P00 architecture

Browser → Next.js App Router on 3000 → allowlisted same-origin routes → NestJS on 4000 → Prisma / PostgreSQL. TanStack Query separates fixture keys and refreshes readiness every five seconds. Zod validates API responses at the boundary. Tailwind v4, shadcn configuration, a shared button and Radix Select support keyboard use.

The worker consumes only BullMQ probe jobs. Redis holds the queue and a heartbeat expiring after seven seconds. API liveness is independent of Redis. Degraded readiness returns 503 and cached workspace information remains visible. No job can publish.

- apps/web contains UI, translations and API proxy. apps/api owns public probes, OpenAPI and demo routes. apps/worker is a separate process.
- packages/contracts shares schemas and IDs. packages/db owns migrations and transaction helpers. packages/providers validates flags and returns demo capabilities. packages/ui owns component source. packages/evals holds regression fixtures.
- infra provides startup, smoke and restore scripts. Compose binds data services to loopback. No external provider secrets are needed.
- CI installs a frozen lockfile on Linux, scans dependencies and secrets, applies the initial migration twice, runs verification and saves evidence. Manual candidate packaging has no deployment credentials. Prior release migration testing starts with a second migration.

## P01 private application

Next.js checks the database session server-side on /workspace. Same-origin rewrites pass /api/auth and /v1 to loopback Nest. Better Auth handles a restricted endpoint list before body parsing. Private APIs check verified session and write origin. The only browser-persisted workspace preference is an ID per user. Private JSON uses no-store. PostgreSQL remains authoritative for roles and invites. See [identity decisions](adr/0002-identity.md).

## P02 Website to Brand Hub

Next.js guards /workspace/brand/{wid} with a server-side membership request. The API supplies a no-store read model. BullMQ website-scans jobs carry only actor, workspace and run IDs. The worker gets the source and consent from PostgreSQL, checks permission and ownership, traverses eligible links, then saves results transactionally. The scanner and the existing probe worker run in the separate worker process. User-provided text is always data. Read [0003](adr/0003-brand-hub.md) for decisions and limitations.

## P03

The verified scan worker collects static metadata alongside candidates. seo-1 compares each result with the last site snapshot in the same transaction as source writes. It keeps unresolved evidence when a recheck fails. Duplicate detection covers normalized titles in the bounded crawl. A reported broken link identifies the target and referring pages. Only observed HTTP 404/410 are classified as unavailable. Other fetch or parsing failures remain unknown.

## P04

The planner has two steps. Local command extraction or an explicitly enabled Responses request proposes form fields. The server evaluates the reviewed brief against workspace facts, CTA allowlist, SEO observations, dates, blackouts and estimated credit limit. A deterministic compiler returns four weeks validated with Zod. Edits use the workspace transaction lock plus revision checks. The synchronous draft path has no delivery jobs. Week regeneration changes only that goal and retains dates. A full rebuild replaces edits. The brief is private application data. Traces omit command text.

## P05

Local bilingual templates create a draft per scheduled slot. The campaign pins the approved offer, its version and the page. The API rechecks ownership and website crawl evidence for both the service and CTA before saving. Tiptap-compatible doc, paragraph and text nodes are rendered as escaped React text. No raw HTML. Manual editing uses a textarea. Transformations propose replacements for one selected item and preserve the graphic. Autosave waits 1.2 seconds. The API serializes edits within the workspace and checks both campaign and content revisions. A changed campaign starts a new pack on the next generation. Filters flag obvious unsupported numerical, promotional and credential claims. They cannot establish factual accuracy of arbitrary prose. No publication path.

## P06

Approval records pin one Studio slot, its pack hash, schedule, author, destination, taxonomy and attachment references. Workspace membership and reviewer assignment are rechecked server-side. Open threads prevent approval. A workspace advisory lock serializes decisions. A draft or publish action first commits sending, then calls WordPress outside the transaction. The subsequent transaction stores the result. Failed or uncertain delivery does not imply success. Publication only sends a status change to the recorded post after checking the remote fingerprint. A process crash can leave sending blocked until the owner releases it to uncertain after five minutes and inspects the destination. No automatic retry, delete or restore. WordPress core provides no atomic comparison between the preflight GET and POST. Coordinate a staging editing freeze during publication.

## P07

The Facebook flow binds a random Redis state to session, owner, workspace and return selection for ten minutes. Redis GETDEL prevents reuse. Eligible Page grants are encrypted for a five-minute picker. A selected Page is encrypted at rest with AES-256-GCM using workspace and owner context. User and Page tokens are never returned to the browser. Review snapshots bind provider mode, Page identity, version and assets. The sender rechecks ownership, approval, reviewer, source, scopes, Page identity and task permissions. Approved graphics render privately as PNG. Text uses a link attachment. Photo captions include the CTA.

Manual sends commit sending under the workspace lock before calling Meta. Concurrent sends are blocked. Confirmed replays reuse the receipt. Unknown outcomes stay blocked even after credential changes. A crash between API acceptance and persistence needs owner reconciliation in the Approval queue. Scope, credential, image and throttling failures have distinct messages. No automatic resend. Simulation receipts are labeled and excluded from live acceptance.

## P08

The worker looks for due outbox rows every two seconds. It commits sending under the workspace lock, calls the provider outside the transaction and stores the result in both the publication and its review. Database triggers block a schedule when its approval ends and release waiting posts when their article is published. A first attempt more than six hours late is blocked for a new time. The worker receives the Page token key for test sends. The Meta app secret stays in the API. Each delivery logs one JSON line with status, attempt and lag, without content.

## P09

Every two seconds the worker claims due automation_queue rows in PostgreSQL: notify groups a person's unread notices into one email, rule creates weekly drafts and batch schedules an approved item that the owner authorized. Work runs as the current workspace owner, so row policies apply. Each task logs one JSON line with its kind and identifier. The API and worker share scheduling, source checks and review hashing from packages/db. The worker receives APP_URL for links, never the session secret.

## P10

The website server posts signed events to the API. The API checks the signature on the raw body, then a per-workspace limit in Redis, then saves the event and its attribution in one transaction under the workspace lock. If Redis is down it answers 503, and the website should send the same event again.

A separate worker loop claims one Search Console import at a time from automation_queue, so a slow Google answer does not delay notices or batches. An import covers up to seven days per task and queues the next part. The answer is dropped if the connection changed meanwhile. A daily task reads the last ten days again. A refused grant ends the connection, removes the saved token and notifies the owner. A limit waits six hours and other failures one hour.

The weekly summary is saved three days after the week ends, so that search data is final. The worker now receives the Google client and the Search Console key to refresh access. It still does not receive the session secret. The local .env watcher reloads only the API, so restart the preview after changing these values.

## P11 subscription boundary

The contracts package defines billing states, limits and commands. The simulator computes transitions. The API owns the signing key and validates owner access. PostgreSQL commits the authoritative sandbox snapshot, applied event and entitlement under the workspace transaction lock. Delayed delivery commits only the snapshot until reconciliation. Redirects have no authority. Planner, Studio and weekly rules reserve credits in the generation transaction. Rollback releases the reservation. Delivery checks entitlement before publishing. See [ADR 0012](adr/0012-billing.md).

## P12 controls

The API records short-lived minute buckets in Redis. The local operator combines five complete buckets, heartbeat, readiness and PostgreSQL delivery counts. The global model reservation and workspace quota are updated atomically. Publication checks honor a local file, environment freeze and workspace canary. These cover this host only. See the [operator procedure](runbook.md) and [privacy review](privacy-review.md).

## P13 Instagram

[ADR 0014](adr/0014-instagram.md) describes the review-bound local simulator. The review queue and client portal display the selected handle. The simulator reads existing Studio assets and writes one immutable media record per review. Calendar and background scheduling remain unavailable for Instagram.

## P13 LinkedIn local

The API social-demo service serializes owner actions per workspace for LinkedIn and Instagram. Network-specific contracts restrict authors. The LinkedIn provider prepares approved text, CTA and an optional JPEG. The UI distinguishes a fictional member from a company page. See [ADR 0015](adr/0015-linkedin.md).

## P13 Google Business local

The social-demo service handles three networks from one list in packages/contracts/demo.ts. The Google provider separates the approved text from the button link and prepares an optional JPEG. Links use utm_source=google_business, so Insights attributes leads to this channel. See [ADR 0016](adr/0016-google-business.md).

## P13 Threads local

Threads is the fourth network in packages/contracts/demo.ts. The provider keeps the tracked link in the text. LinkedIn, Google Business and Threads share one image step in packages/providers/photo.ts. Studio counts a Threads draft with its tracking already added, so the count does not grow at submission. See [ADR 0017](adr/0017-threads.md).

## P13 Pinterest local

Pinterest is the fifth network in packages/contracts/demo.ts. The provider keeps title, description and link apart. Graphic sizes for every channel come from one table, sizes in packages/contracts/studio.ts. See [ADR 0018](adr/0018-pinterest.md).

## WordPress staging

A read that fails before the first write pauses the item, because nothing was sent. A failure after a write starts stays uncertain. infra/wordpress-check.ts runs the same adapter against a disposable WordPress. See [ADR 0019](adr/0019-wordpress-staging.md).

## Authenticator enrollment

The API and workers share packages/contracts/owner-security.ts. Account age is measured from the persisted creation timestamp, independent of browser time and login provider. Workers recheck owner eligibility when processing work. The dashboard reads mfaReminder from the uncached status response. QR rendering uses the enrollment URI in component state without an external service. On an unfinished setup, requesting setup again replaces the pending key and recovery codes.

## Workspace interface

apps/web/app/workspace/layout.tsx checks the session and renders shell.tsx, which holds the workspace list, the menu and the unsaved-change guard. Shared pieces are in ui.tsx and app.css. See [ADR 0020](adr/0020-interface.md).

## Production server

compose.production.yaml runs Caddy, web, API, worker, monitor, backup, PostgreSQL and Redis on one server. Only Caddy has open ports. It sends /v1 and /api/auth to the API and everything else to the web app. One image holds the web app, API, worker, monitor and operator commands, runs as an ordinary user and has a read-only file system. The web container receives no secrets.

- packages/providers/environment.ts checks settings before a service starts.
- packages/providers/keys.ts encrypts stored logins and accepts older keys during a rotation.
- packages/db/wordpress.ts holds the connection to a customer's own website. The worker publishes scheduled articles through it.
- apps/web/proxy.ts sends the page policy with a new nonce for each request.
- apps/web/app/install.ts and policies.ts choose the public texts for a local preview or a live server.
- infra/operator.ts holds commands for the person who runs the server.

See [ADR 0022](adr/0022-production.md) and [the deployment guide](deployment.md).

## Sales, strategy and agency features

- packages/contracts/advice.ts turns one evidence object into recommendations, scorecards and the weekly brief. It has no database or network access.
- packages/db/strategy.ts, economics.ts and client-reports.ts collect the evidence inside a workspace-scoped transaction.
- apps/worker/journeys.ts and briefing.ts run from automation_queue under the existing lease rules.
- packages/providers/advisor.ts builds the model input and checks the answer. engine.ts makes the only model request.
- apps/web/app/workspace/resource.tsx loads, saves and reports errors for the new screens. shared-report is the only public page that reads workspace data.

See decisions [0034](adr/0034-journeys.md), [0035](adr/0035-cmo-desk.md), [0036](adr/0036-economics.md) and [0037](adr/0037-client-reports.md).

## Live connections

- `packages/providers/cms` holds one file for each website platform and the shared flow. `packages/providers/channels` holds one file for each network. Both turn every failure into retry, blocked, failed or uncertain, and the worker decides what happens next.
- `packages/db/channels.ts` stores, reads and renews grants. `packages/db/wordpress.ts` does the same for every website platform. The name is historical.
- `packages/providers/connections.ts` lists every outside service with its keys, its switch and its addresses. `pnpm launch:check` prints the list, and the production check stops when a switch is on without its keys.
- `packages/providers/stripe.ts` talks to Stripe and turns a subscription into a plan. `packages/db/stripe.ts` stores that plan and reads again when another change was faster. `infra/stripe.ts` holds the commands stripe-setup, stripe-check and stripe-sync.
- `packages/contracts/coming.ts` is the only list of planned work. It has no links or buttons.

See decisions [0038](adr/0038-website-platforms.md), [0039](adr/0039-live-channels.md), [0040](adr/0040-payments.md) and [0046](adr/0046-stripe.md).

## Phone app

- apps/api/setup.ts configures the server once for main.ts and the tests: errors, repeats, the document check and the API document.
- apps/api/sessions.ts signs phones in. identity.ts turns a token into the session cookie that Better Auth reads, so all rules have one place.
- apps/api/phone.ts holds the small answers. Rules of visibility come from the same functions as the website.
- apps/api/idempotency.ts keeps first answers in Redis. apps/api/connect.ts finishes provider sign-ins for browser and app.
- apps/worker/push.ts sends notifications from automation_queue. packages/providers/push.ts is the only file that talks to Expo.
- packages/mobile is the client for the app. It imports zod and packages/contracts only.

See decision [0042](adr/0042-phone-app.md) and [the guide](MOBILE.md).

## Pictures

- packages/providers/storage.ts is the only file that talks to Cloudflare R2.
- packages/db/pictures.ts knows whether a picture is in the database or in the bucket. All other code asks this file.
- packages/db/delivery.ts collects the parts of an approved picture inside a transaction. They are drawn after it.
- apps/worker/maintain.ts removes files that are no longer needed. infra/media.ts holds the commands media-check and media-move.

See decision [0045](adr/0045-picture-storage.md).
