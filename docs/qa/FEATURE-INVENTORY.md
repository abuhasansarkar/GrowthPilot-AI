# Implemented surfaces

Source inventory for 93b15b8 plus working edits. Entries are discovered, NOT TESTED until matched to results.

## Pages

- /[policy]
- /account
- /
- /workspace/automation/[wid]
- /workspace/billing/[wid]
- /workspace/brand/[wid]
- /workspace/calendar/[wid]
- /workspace/insights/[wid]/demo
- /workspace/insights/[wid]
- /workspace
- /workspace/plan/[wid]
- /workspace/portal/[wid]
- /workspace/reviews/[wid]
- /workspace/studio/[wid]/[cid]

Dynamic policies include privacy, disconnect and deletion. See evidence/controls.csv for 421 JSX control locations. Reusable components, options and conditional branches can produce different runtime counts.

## NestJS handlers

- ALL /api/auth/* via Better Auth
- GET /docs and /docs-json via Swagger
- GET /v1/workspaces/:wid/portal (apps/api/agency.ts)
- GET /v1/workspaces/:wid/notices (apps/api/agency.ts)
- POST /v1/workspaces/:wid/notices (apps/api/agency.ts)
- GET /v1/workspaces/:wid/automation (apps/api/agency.ts)
- POST /v1/workspaces/:wid/automation (apps/api/agency.ts)
- GET /health (apps/api/app.ts)
- GET /ready (apps/api/app.ts)
- GET /v1/demo/:slug (apps/api/app.ts)
- GET /v1/destinations (apps/api/app.ts)
- GET /v1/workspaces/:wid/billing (apps/api/billing.ts)
- POST /v1/workspaces/:wid/billing (apps/api/billing.ts)
- GET /v1/workspaces/:wid/billing/export (apps/api/billing.ts)
- POST /v1/billing/sandbox/webhook (apps/api/billing.ts)
- GET /v1/workspaces/:wid/calendar (apps/api/calendar.ts)
- POST /v1/workspaces/:wid/calendar (apps/api/calendar.ts)
- GET /v1/workspaces/:wid/brand (apps/api/hub.ts)
- POST /v1/workspaces/:wid/sites (apps/api/hub.ts)
- POST /v1/workspaces/:wid/sites/:id/verify (apps/api/hub.ts)
- POST /v1/workspaces/:wid/sites/:id/seo (apps/api/hub.ts)
- POST /v1/workspaces/:wid/scans (apps/api/hub.ts)
- POST /v1/workspaces/:wid/brand/manual (apps/api/hub.ts)
- PATCH /v1/workspaces/:wid/facts/:id (apps/api/hub.ts)
- POST /v1/events/:wid (apps/api/insights.ts)
- GET /v1/workspaces/:wid/insights (apps/api/insights.ts)
- GET /v1/workspaces/:wid/insights/export (apps/api/insights.ts)
- POST /v1/workspaces/:wid/insights/key (apps/api/insights.ts)
- POST /v1/workspaces/:wid/insights/demo (apps/api/insights.ts)
- POST /v1/google-search/:wid/start (apps/api/insights.ts)
- GET /v1/google-search/callback (apps/api/insights.ts)
- GET /v1/google-search/:wid (apps/api/insights.ts)
- POST /v1/google-search/:wid (apps/api/insights.ts)
- GET /v1/workspaces/:wid/campaigns (apps/api/planner.ts)
- POST /v1/workspaces/:wid/campaigns/interpret (apps/api/planner.ts)
- POST /v1/workspaces/:wid/campaigns (apps/api/planner.ts)
- GET /v1/workspaces/:wid/reviews (apps/api/reviews.ts)
- GET /v1/workspaces/:wid/reviews/:rid/image (apps/api/reviews.ts)
- POST /v1/workspaces/:wid/reviews/connect (apps/api/reviews.ts)
- POST /v1/workspaces/:wid/reviews/submit (apps/api/reviews.ts)
- POST /v1/workspaces/:wid/reviews/facebook (apps/api/reviews.ts)
- POST /v1/workspaces/:wid/reviews/batch (apps/api/reviews.ts)
- POST /v1/workspaces/:wid/reviews/reconcile (apps/api/reviews.ts)
- POST /v1/workspaces/:wid/reviews (apps/api/reviews.ts)
- POST /v1/facebook/:wid/start (apps/api/social.ts)
- GET /v1/facebook/callback (apps/api/social.ts)
- GET /v1/facebook/:wid (apps/api/social.ts)
- POST /v1/facebook/:wid (apps/api/social.ts)
- GET /v1/workspaces/:wid/campaigns/:cid/studio/demo/:kind (apps/api/studio.ts)
- GET /v1/workspaces/:wid/campaigns/:cid/studio (apps/api/studio.ts)
- POST /v1/workspaces/:wid/campaigns/:cid/studio (apps/api/studio.ts)
- POST /v1/workspaces/:wid/campaigns/:cid/studio/assets (apps/api/studio.ts)
- POST /v1/workspaces/:wid/campaigns/:cid/studio/render (apps/api/studio.ts)
- GET /v1/workspaces (apps/api/workspaces.ts)
- POST /v1/workspaces (apps/api/workspaces.ts)
- GET /v1/workspaces/:id (apps/api/workspaces.ts)
- POST /v1/workspaces/:id/access (apps/api/workspaces.ts)

## apps/worker

- apps/worker/automation.ts
- apps/worker/delivery.ts
- apps/worker/insights.ts
- apps/worker/main.ts
- apps/worker/scan.ts

## packages/providers

- packages/providers/billing.ts
- packages/providers/crawl.ts
- packages/providers/events.ts
- packages/providers/facebook.ts
- packages/providers/google-business.ts
- packages/providers/graphics.ts
- packages/providers/index.ts
- packages/providers/instagram.ts
- packages/providers/linkedin.ts
- packages/providers/mail.ts
- packages/providers/photo.ts
- packages/providers/pinterest.ts
- packages/providers/planner.ts
- packages/providers/release.ts
- packages/providers/search.ts
- packages/providers/seo.ts
- packages/providers/threads.ts
- packages/providers/website.ts
- packages/providers/wordpress.ts

## tests

- tests/access.spec.ts
- tests/agency.spec.ts
- tests/agency.test.ts
- tests/automation.test.ts
- tests/billing.spec.ts
- tests/billing.test.ts
- tests/brief.test.ts
- tests/calendar.test.ts
- tests/crawl.test.ts
- tests/delivery.test.ts
- tests/google-business.spec.ts
- tests/google.test.ts
- tests/helpers.ts
- tests/identity.spec.ts
- tests/insights.spec.ts
- tests/insights.test.ts
- tests/instagram.spec.ts
- tests/integration.test.ts
- tests/layout.spec.ts
- tests/linkedin-image.spec.ts
- tests/linkedin.spec.ts
- tests/measure.test.ts
- tests/pinterest.spec.ts
- tests/preview.spec.ts
- tests/release.test.ts
- tests/resilience.spec.ts
- tests/threads.spec.ts
- tests/unit.test.ts
- tests/wordpress-mode.spec.ts
- tests/wordpress.spec.ts

## Prisma models

Workspace, access_events, account, invitations, memberships, organizations, session, twoFactor, user, verification, brand_facts, brand_versions, crawl_runs, pages, sites, campaigns, studio_assets, studio_versions, reviews, social_connections, publications, outbox, delivery_controls, notices, notification_preferences, workspace_settings, batches, batch_items, rules, rule_runs, automation_queue, tracking_links, event_keys, conversion_events, search_connections, metric_daily, reports, billing_events, subscriptions, usage_ledger, instagram_demo_accounts, instagram_demo_posts, linkedin_demo_accounts, linkedin_demo_posts, google_demo_accounts, google_demo_posts, threads_demo_accounts, threads_demo_posts, pinterest_demo_accounts, pinterest_demo_posts

## Migration sequence

- 0001_foundation
- 0002_identity
- 0003_google_identity
- 0004_brand_hub
- 0005_seo
- 0006_campaigns
- 0007_studio
- 0008_reviews
- 0009_review_guards
- 0010_social
- 0011_calendar
- 0012_agency
- 0013_insights
- 0014_billing
- 0015_billing_access
- 0016_instagram_demo
- 0017_linkedin_demo
- 0018_google_demo
- 0019_threads_demo
- 0020_pinterest_demo
- migration_lock.toml

## Runtime inventory

Next.js 16, React 19, NestJS 11, Better Auth, Prisma 6, PostgreSQL, BullMQ and Redis. The web app, API and worker are separate processes. Local Mailpit captures synthetic email. The media flow uses Studio assets and versions. The billing adapter is simulated. Local roles include owner, editor, reviewer and viewer.

The 14 templates include three policy instances, making 16 browser routes. Next also exposes /api/[resource], /health and /icon.svg. Static scanning found 55 literal handler declarations. [Swagger](evidence/api.csv) covers 65 operations at 55 paths, including dynamic handlers. See [traceability](TRACEABILITY-MATRIX.md) for execution and [integration status](INTEGRATION-STATUS.md) for external gates. The migration lock is metadata, not a migration.
