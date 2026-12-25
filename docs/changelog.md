# Changelog

## 2026-12-25 · P00

Initialized Git and a pinned pnpm workspace. Added web, API, worker, shared libraries, local bootstrap, PostgreSQL migration, two seeds, RLS, Redis heartbeat, BullMQ probe, provider guards, policy pages, regression suites, restore check, CI and manual candidate packaging. No live integrations or identity implementation.

Owner accepted the local P00 gate and authorized P01. No live release authorized.

## 2026-12-25 ? P01

P00 accepted in local commit 931150d. Added Better Auth, TOTP, session revocation, local Mailpit, workspace membership and roles, email invitations, access history, ownership transfer, RLS migration, guarded pages, browser tests and an isolated migration check. Live release remains disabled.

Added optional Google sign-in with verified profiles, explicit session MFA checks, token disposal and configuration-aware UI. No automatic account linking.

Owner accepted P01 locally and authorized P02. Google live verification remains pending.

## 2026-12-25 - P02

P01 accepted and committed as 6ed4aeb. Added the authenticated Brand Hub, file proof, explicit crawl consent, restricted HTTP reader, local demo transport, BullMQ scanner, manual facts and text import, review, edit history and locking. Added migration 0004_brand_hub, tenant and crawl tests, responsive captures, and extended restore checks. No public crawl or live publishing during development.

Added local preview API reload for Google settings and a regression test for configuration diagnostics.
Owner accepted P02 locally.

P03 adds SEO evidence, review actions, resolution tracking, competitor references, topic ideas and the local repair fixture. Corrected encoding in P02 acceptance notes.

Owner accepted P03 locally.

P04 introduces saved campaign briefs, optional command extraction, draft-only weekly planning, approval-based sources, edit locks, undo, duplication and cancellation. Added evaluation and browser coverage.

Owner accepted P04 locally.

P05 adds source-backed content packs, revision checks, template transformations, Markdown export, graphics uploads and private PNG rendering.

Owner accepted P05 locally.

P06 adds assignment and approval history, threaded comments, HTML export, staging REST transport, local simulation, review invalidation and failure guards.

Owner accepted P06 locally.

P07 adds Facebook Page OAuth, scoped account picker, encrypted token storage, manual link and single-photo delivery, replay protection, caption and receipt export, health, disconnect and revoke.

P07 also adds owner reconciliation of interrupted and uncertain Facebook deliveries, release of stuck WordPress deliveries, and accurate privacy, disconnect and deletion text.

Owner accepted P07 locally.

P08 adds the calendar, scheduled Facebook delivery, simulated scheduled WordPress publishing, article-dependent posts, pause and resume, retries and handling of interrupted sends.

Owner accepted P08 locally.

P09 adds the client portal, in-app notices, digest email with quiet hours, exact batches with pause and resume, group approval, weekly draft rules with a monthly cap, and editor proposals to a client reviewer.

Owner accepted P09 locally.

P10 adds tracked links inside the approved content, signed website form events counted once, attribution within seven days with consent, read-only Search Console import with a simulated mode, and an Insights page with filters, equal-range comparison, freshness, weekly summaries, CSV and one next action.

Owner accepted P10 locally.

## P11 - Local billing and support

Accepted P10 locally at 7670d86. Added workspace pricing, metering, simulated checkout and invoices, signed event processing, reconciliation, renewal and cancellation controls, audited diagnostics, JSON export and deletion requests. No live payments.

## P12 - Release and recovery rehearsal

Accepted local P11 at 3f4de1f. Added operator monitoring, workspace canary and publication pause, global model budget, safer provider visibility, onboarding, isolated rollback and stale migration drills, duplicate delivery load fixtures and CI quick load check. Documented support and privacy constraints.

## P13 - First channel rehearsal

Accepted local P12 at 577fbaf. Added an owner-only Instagram professional simulator, account capability matrix, explicit destination at review, local image delivery, receipt verification, revocation and reconnect. No external requests or scheduled Instagram publishing.

## P13 - LinkedIn local

Recorded local Instagram acceptance at 13ee755. Added LinkedIn campaign counts, local member and company authors, explicit review binding, approved text with tracked URL and optional single image, usage display, simulated receipts, verification and reconnect. Added migration 0017 and separate CI evidence paths.

## P13 - Google Business Profile local

Recorded local LinkedIn acceptance at c055645. Added Google Business campaign counts, two fictional locations, location-bound approval, a tracked Learn more button, an optional image, simulated receipts, revocation and channel attribution in Insights. Added migration 0018 and one shared channel list for the three simulators.

Checked every page in a browser for each role. Fixed the access messages, planner and billing frames, home channel list, Google Business character label, automation reason and tab icon. Added tests/access.spec.ts.

## P13 - Threads local

Recorded local Google Business Profile acceptance at 0b5308e. Added Threads campaign counts, two fictional profiles, profile-bound approval, a 500-character count that includes the tracked link and emoji bytes, an optional image, simulated receipts, revocation and channel attribution in Insights. Added migration 0019 and one shared image step for LinkedIn, Google Business and Threads.

## P13 - Pinterest local

Recorded local Threads acceptance at da5bd26. Added Pinterest campaign counts, two fictional boards, board-bound approval, a separate title and tracked link, a required tall image, simulated receipts, revocation and channel attribution in Insights. Added migration 0020 and a tall graphic layout in Studio, with one size table for all channels.
