# PostgreSQL and Redis

Compose exposes PostgreSQL 17 on 55432 and Redis 7.4 on 56379, both on 127.0.0.1. Retain .env privately alongside local volumes. Changing a bootstrap password alone will not rotate an initialized cluster.

1. infra/init.sql creates gp_runtime with no superuser or bypass privilege. gp_admin is the local bootstrap and migration role.
2. `pnpm migrate` deploys 0001_foundation. workspaces has a UUID workspace_id, locale, timezone, optional profile fields, timestamps and revision. FORCE RLS compares the row key to a transaction-local setting. Runtime receives SELECT only. The server chooses fixture IDs from an allowlist. The setting alone does not authenticate a user.
3. `pnpm seed:demo` only inserts missing IDs on the local demo database. Harbor Wash has Tampa, Driveway cleaning and /quote. North Studio has London time and no inherited facts.
4. `pnpm restore:check` dumps the local DB into memory, restores into a random temporary database, compares full workspace rows and removes only that temporary database. This is a small local rehearsal.

Rollback by stopping app processes and preserving volumes with docker compose stop. P00 has no predecessor. Keep the schema in place and restore a reviewed backup to a separate database before any switch. Never drop a shared schema or delete volumes as a rollback.

## P01 migration 0002_identity

Better Auth uses user, account, session, verification and twoFactor tables. The migration adds organizations, memberships, invitations and access_events, plus a nullable organization_id on workspaces for compatibility with public P00 rows. The app role cannot access private profiles without an actor matching a membership. Protect DB backups as sensitive authentication data.

Deploy with pnpm migrate after backing up the database. Keep SESSION_SECRET stable and private. For rollback stop application processes, keep all database volumes and restore a reviewed pre-P01 snapshot into an isolated database for P00 commit 931150d. Do not drop identity tables or overwrite the only copy of account data.

Migration 0003_google_identity adds session.google_mfa_verified, false by default. A PostgreSQL trigger discards access, refresh and ID tokens and expiry fields on Google account inserts and updates. Use pnpm migrate, preserve existing sessions and leave additive changes in place if reverting the application. Disable Google access first before rolling back to code without the MFA gate.

## P02 ? 0004_brand_hub

Sites store an HTTPS URL, locale, per-site proof token and verification outcome. crawl_runs records actor, website consent and status. Pages store the source label or URL, checksum, depth and failure reason. brand_facts keeps original and reviewed values, revision, lock, status and a composite reference to the source page. brand_versions records snapshots on owner changes. Every new table enforces RLS using both workspace and membership. A partial index prevents two simultaneous scans of one workspace.

Use pnpm migrate and pnpm generate with the application stopped. The disposable migration test replays all four migrations and checks an earlier workspace and its owner. To roll back the app, stop scan submission, allow active scans to finish, stop the worker and run P01 commit 6ed4aeb with the additive schema retained. Preserve volumes and secrets. Use a separate restored database for destructive recovery rehearsal.

## Migration 0005_seo

Adds sites.seo (nullable JSONB), sites.seo_version (optimistic concurrency) and crawl_runs.repair (default false). Existing workspace RLS and grants apply. The snapshot holds current audit issues, evidence, dismissals, references, observations and the latest 100 resolutions. No backfill. Roll back application code first, retaining additive columns and data.

## 0006_campaigns

Forced RLS restricts campaign rows to owners and editors in the current workspace. JSONB stores brief, plan and redacted trace, with one previous snapshot for undo, revision and timestamp. No delete grant. Backup comparisons include campaigns. No wallet debit or reservation occurs for a local draft.

## Migration 0007_studio

Composite campaign foreign keys, forced RLS, owner/editor membership, SELECT and INSERT only for runtime. studio_versions stores an immutable pack, SHA-256 digest including local time and timezone, campaign revision, author and timestamp. Restoring appends a version. studio_assets stores normalized PNG bytes, author, mandatory rights flag and creation time. Backups compare versions and image checksums. UI reads the newest 30 versions. Uploaded but unattached assets remain stored. Plan limits and retention before production.

## 0008_reviews and 0009_review_guards

Reviews reference a specific composite workspace, campaign and studio revision. A unique slot key prevents resubmission. Forced RLS limits assigned reviewers to their own records and attached images. Owners and editors have workspace access. Removing the membership immediately removes access. Runtime can update state, history, delivery, version and timestamp only. Database triggers supersede active reviews on campaign or content change, preserve published history and refuse edits during sending. PostgreSQL backup checks include reviews. No WordPress credentials are stored.

## Migration 0010_social

social_connections has one row per workspace, restricted to owners by forced RLS. Stores Page identity, actor, encrypted grant, scopes, expiry, health, timestamps and optimistic revision. Disconnect clears the encrypted grant and retains status. Revocation also requests provider-side removal. Reviews retain the pinned destination and delivery receipt even after disconnect. Restore comparisons include connections. Preserve the external encryption key for restoration. Rotate by disconnecting, rotating and reconnecting under operator supervision.

## Migration 0011_calendar

Adds publications (one per review), outbox and delivery_controls with forced RLS, a composite key on reviews and the review_delivery_sync trigger. No existing row changes. Reviewers see only schedules of reviews assigned to them. Roll back by pausing deliveries, stopping the worker and running the P07 application with its own generated client. Keep the added tables. P07 has no worker for scheduled items, so nothing is sent. Reconcile sending and uncertain items first.

## Migration 0012_agency

Adds notices, notification_preferences, workspace_settings, batches, batch_items, rules, rule_runs and automation_queue with forced RLS, plus the review_notices and publication_notices triggers. No existing row changes. People read only their own notices while they are members. Rules are visible to the owner only. The dispatcher sees queue identifiers, never notices or drafts.

To roll back, pause deliveries first: P08 ignores batch pauses, so items held only by a paused batch would become sendable. Stop the worker, drop the two triggers so the older application does not add notices, and run P08 with its own generated client. Keep the added tables. No rule runs under P08. Drafts and reviews remain.

## Migration 0013_insights

Adds tracking_links, event_keys, conversion_events, search_connections, metric_daily and reports with forced RLS, the track_review trigger, and the insights kind in automation_queue. No existing row changes. Editors and viewers can read links, events, search numbers and reports. Reviewers cannot. Only the owner can read the connection. The Search Console token is encrypted with GSC_TOKEN_KEY, and disconnecting removes it.

To roll back, pause deliveries and stop the worker. The P09 worker treats an unknown queue kind as a rule and would keep failing on it, so remove the queue rows of kind insights. They hold only timing and are created again by P10. Drop the track_review trigger, then run P09 with its own generated client. Keep the added tables. P09 does not add UTM, so items approved under P10 but not yet sent no longer match and need a new review.

## P11 migrations 0014 and 0015

subscriptions stores one row per workspace with separate provider and entitlement snapshots, a pending checkout and deletion request time. billing_events uniquely indexes workspace with event ID and sequence. Runtime cannot update applied events. usage_ledger sums positive units per workspace and cycle. RLS limits billing details to owners and allows editors to account for usage. workspace_entitlement checks membership. Without a row, trial dates derive from workspace creation.

Apply with pnpm migrate. For rollback stop writers, retain a verified backup and revert the application to 7670d86. Leave additive tables intact for recovery. Restore a pre-phase backup into an isolated database for exact schema reversal and compare data before switching.

## P12 rollback drill

No schema changes. The current migration set ends at 0015_billing_access. pnpm release:drill restores a local custom-format dump into a randomly named database, runs candidate and previous read checks and compares checksums for reviews, publications and outbox. A malformed configuration and stale migration are injected only in the disposable exercise. The database is dropped after the exercise. See [runbook](runbook.md).

## P13 migration 0016_instagram_demo

instagram_demo_accounts stores the current owner connection and revision. instagram_demo_posts stores the immutable simulated JPEG, caption, alt text and approved hash. The review foreign key includes workspace ID. RLS restricts access to workspace owners. Runtime cannot update or delete posts. Treat local images as private customer content. Use fictional assets only. Revocation preserves historical receipts.

Apply pnpm migrate and pnpm generate. Stop writers before rollback and retain a verified backup. Revert application code to 577fbaf, leaving additive tables for recovery. Restore the pre-phase backup into an isolated database for exact schema reversal. Reconcile simulated review history before enabling writes.

## P13 migration 0017_linkedin_demo

linkedin_demo_accounts keeps the active handle, actor, revision and connection state. linkedin_demo_posts stores a local ID, caption, alt text, approved hash and zero or more JPEG bytes. The workspace and review form a unique key and reference a review in the same workspace. Owner-only RLS, insert-only runtime posts and a rolling usage index match the private simulator model. Use synthetic content and keep backups private.

Apply pnpm migrate and pnpm generate. For rollback freeze writes and retain a verified dump. Revert app code to 13ee755 while preserving additive tables. Older code cannot interpret LinkedIn briefs and snapshots, so isolate affected workspaces until forward recovery or restore a pre-phase backup separately. Do not discard newer approvals or receipts.

## P13 migration 0018_google_demo

google_demo_accounts and google_demo_posts match the LinkedIn tables, with a button and url column on posts. Forced RLS limits both to the owner. Runtime can insert posts but not change them. No existing row changes.

Apply pnpm migrate and pnpm generate. On Windows stop the preview first, because it locks the generated client. For rollback freeze writes, keep a verified dump and return to c055645 while keeping the tables. Older code cannot read Google Business briefs and reviews, so isolate those workspaces until forward recovery.

## P13 migration 0019_threads_demo

threads_demo_accounts and threads_demo_posts match the LinkedIn tables. Forced RLS limits both to the owner. Runtime can insert posts but not change them. No existing row changes.

Apply pnpm migrate and pnpm generate. On Windows stop the preview first. For rollback freeze writes, keep a verified dump and return to 0b5308e while keeping the tables. Older code cannot read Threads briefs and reviews, so isolate those workspaces until forward recovery.

## P13 migration 0020_pinterest_demo

pinterest_demo_accounts and pinterest_demo_posts match the LinkedIn tables, with title and url columns on posts. A Pin cannot be stored without an image. Forced RLS limits both to the owner. Runtime can insert Pins but not change them. No existing row changes.

Apply pnpm migrate and pnpm generate. On Windows stop the preview first. For rollback freeze writes, keep a verified dump and return to da5bd26 while keeping the tables. Older code cannot read Pinterest briefs and reviews, or a tall graphic on any channel, so isolate those workspaces until forward recovery.

## Migration 0021_workspace_tools

Adds ideas with forced RLS for owners and editors. The author, source and creation time cannot be changed by the runtime role. Adds an UPDATE policy on workspaces for the owner, limited to the profile columns. Grants SELECT on access_events with a restrictive policy, so only the owner of a workspace can read its log. Adds one index on access_events. No existing row changes.

Take a dump, then run pnpm migrate and pnpm generate with the app stopped. For rollback keep the table and policies and return to the earlier code, which ignores them.

## Migration 0022_production

- wordpress_connections holds one site login for each workspace, encrypted by the app, with forced RLS for the owner.
- subscriptions.erase_after holds the date of a requested deletion. Older requests keep no date and are never erased automatically.
- erasures records the workspace ID, the dates and the invoice numbers and amounts of an erased workspace. The runtime role cannot read it.
- maintain() runs every hour from the worker. It erases workspaces whose date has passed and removes expired invitations, sessions and verification rows.
- repeat_erasures() removes erased workspaces again after a restore. close_account() removes personal data of the current user. invited() and ops_snapshot() answer single questions without exposing rows.
- require_owner() now allows the last owner to go only together with the workspace.

The role that runs migrations must be a superuser or have BYPASSRLS, because the functions act across workspaces. Take a dump, then run pnpm migrate and pnpm generate with the app stopped. For rollback keep the tables and functions and return to the earlier code, which ignores them. An erased workspace returns only from a backup taken before its date.

## Migrations 0032_journeys to 0035_client_reports

| Migration           | Tables                                                                            | Access                                                  |
| ------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 0032_journeys       | journeys, journey_runs                                                            | Owner                                                   |
| 0033_strategy       | audiences, goals, experiments, decisions, briefing_plans, briefings, office_tasks | Owner. An assigned editor reads and completes own tasks |
| 0034_economics      | ad_costs, ad_previews                                                             | Owner                                                   |
| 0035_client_reports | report_brands, client_reports, report_shares                                      | Owner. Members read published reports                   |

All tables force row security and are removed with their workspace. The migrations only add tables, policies, indexes and two values in the automation_queue kind check. No existing row changes.

Take a dump, stop the app, then run pnpm migrate and pnpm generate. On Windows a running preview locks the generated client. For rollback keep the tables and return to the earlier code. First turn off weekly briefs and pause workflows, or run `DELETE FROM automation_queue WHERE kind IN ('journey','briefing')` as the migration role, because an older worker does not know these jobs.

infra/migration-check.mjs upgrades an older database with data and checks 28 tenant tables for the owner, a reviewer, another workspace and a stranger. `pnpm release:scale` fills one fictional workspace, times the owner screens, erases it and checks every tenant table for leftovers.

## Migration 0036_live_channels

Adds channel_connections with one row for each workspace and network, and the function channel_renewals(). Forced RLS lets only the current owner read a row. The grant is encrypted by the application with TOKEN_KEY. The function runs with the rights of its owner and returns only workspace and network of the rows that need a new token. No existing row changes. Deleting a workspace removes its rows.

To roll back, pause deliveries and stop the worker. Reviews that are bound to a channel account are unknown to the older build, which treats them as export only, so cancel their schedules first. Keep the table. The older build does not read it.

## Workflow and retention review

Migration 0037_journey_guards adds triggers to memberships, sales_customers and followup_contacts. They act on future changes and preserve completed tasks. Back up before applying. For rollback keep the additive guards with compatible builds. If the triggers themselves must be removed, pause workflows first and use a reviewed forward migration after checking a restored backup. Removing a trigger cannot reverse a cancelled task.

## Migration 0038_app_devices

Adds `app_devices` with one row for each signed-in phone. The row references its session, so sign-out, expiry, password reset and account deletion remove it. Forced RLS lets a person read only their own phones. Adds `notices.pushed_at` and the kind `push` in automation_queue. No existing row changes.

- claim_push() moves a push address to the session of the caller and takes it from any other session.
- has_phone() answers only yes or no. notify_members() uses it to plan a phone message for people who have a phone.

Take a dump, stop the app, then run pnpm migrate and pnpm generate. For rollback set PUSH_LIVE=false, stop the worker and run `DELETE FROM automation_queue WHERE kind='push'` as the migration role, because an older worker does not know this job. notify_members() keeps planning such jobs while phones are signed in, so also run `DELETE FROM app_devices`, which signs nobody out of the website. Keep the table and the functions. The older build ignores them.

## Migration 0039_picture_storage

A row of `studio_assets` now holds either `image` or the pair `object_key` and `digest`, checked by the database. The key must begin with the workspace of the row. Existing pictures stay as they are.

- `media_removals` holds file names and dates only. It has no workspace column, so it outlives an erased workspace. The runtime role cannot read or change it.
- plan_media() writes a new name down before its upload. A picture with an unplanned name is refused.
- Deleting a row plans the removal of its file at once. Moving a picture back to the database plans it after 35 days.
- media_due() and media_removed() are for the hourly job of the worker. A file that a picture uses is never returned.

Take a dump, stop the app, then run pnpm migrate and pnpm generate. For rollback set MEDIA_STORE=database, run `pnpm ops media-move database` and wait for its success before the older build starts, because that build cannot read a picture from the bucket. Keep the columns, the table and the functions.

## Migration 0040_stripe

Adds the unique column `stripe_customer` to `subscriptions`. It is empty for every existing row and follows the same row security. It holds the ID of a customer at Stripe, no card and no name.

The trial is now 7 days. A workspace without a row counts from its creation, so a trial that is older than 7 days ends when this build starts. Trials with a row keep the end that they have.

Take a dump, stop the app, then run pnpm migrate and pnpm generate. For rollback set BILLING_LIVE=false first and keep the column. The older build does not know subscriptions at Stripe and cannot stop them when a workspace is deleted, so cancel those in the Dashboard of Stripe.

## Migration 0046

Adds the kind `plan` to automation_queue and two triggers. `watch_trial` plans a daily look at the plan for each new workspace. `watch_plan` starts it at once when a plan changes. Workspaces with an owner whose plan still runs get their first look with the migration, and no other row changes.

**The first look can send a real email.** An owner whose trial ends within two days hears about it, when SMTP is on. That is the purpose, but tell your test accounts before.

Take a dump, stop the app, then run pnpm migrate and pnpm generate. For rollback stop the worker, drop both triggers and run `DELETE FROM automation_queue WHERE kind='plan'` as the migration role, because an older worker does not know these jobs.

## Migration 0047

Adds the table `trials` with one row for each account that has used its free trial, and the function `owned_plans()`, which returns the plans of all workspaces that the signed-in person owns. Row security shows everybody only the own row. The runtime role can read and add, not change or delete. Everybody who owns a workspace gets a row with the migration. No existing workspace, plan or trial changes.

Take a dump, stop the app, then run pnpm migrate and pnpm generate. For rollback keep the table and the function: the older build ignores both and gives each new workspace a trial again. Workspaces that were made without a trial stay read-only there until they have a plan.

## Migrations 0041 to 0045

Five migrations for the customer needs of [the plan](CUSTOMER-NEEDS-PLAN.md). They add tables and columns and change no existing row, except that open posts get their first daily look.

| Migration           | Adds                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------ |
| 0041_quote_requests | quote_forms, quote_requests, quote_photos, sales_customers.phone                     |
| 0042_review_asks    | review_setup, review_asks                                                            |
| 0043_agency_care    | client_report_plans, client_report_people, reminder settings, two times on reviews   |
| 0044_google_profile | google_replies and a task for each connected Google profile                          |
| 0045_customer_mail  | news_setup, news_consents, news_stops, news_letters, news_sends, quote_requests.news |

- Row security lets only the owner read all of these tables.
- quote_form_owner() tells which workspace owns a public form and nothing else. clean_quote_requests() removes old contact details once an hour.
- news_sent_lately() counts the customer emails of the last hour over all workspaces. It returns one number.
- news_stops has no reference to the customer and the runtime role cannot delete from it.
- Each migration widens the check on automation_queue.kind: lead, ask, waiting, client_report, google and news.

Take a dump, stop the app, then run pnpm migrate and pnpm generate. For rollback stop the worker and run `DELETE FROM automation_queue WHERE kind IN ('lead','ask','waiting','client_report','google','news')` as the migration role, because an older worker does not know these jobs. Keep the tables. The triggers watch_reviews and watch_google keep planning such jobs, so also drop both triggers before the older build starts.

## Migration 0048_live_followups

Allows real addresses in `followup_contacts`, where only `@example.test` was accepted. Adds `reply_to` and `address` to `followup_flows`, and `url`, `signing_key` and `connected_at` to `crm_links`. The new columns are empty for existing rows and follow the same row security. `signing_key` is sealed with `TOKEN_KEY`. The function `forget_signups()` replaces addresses that nobody confirmed within a day. The worker calls it every hour after `maintain()`, and only `gp_runtime` may run it.

Take a dump, stop the app, then run pnpm migrate and pnpm generate. For rollback set FOLLOWUP_LIVE=false and CRM_LIVE=false first and keep the columns. Restore the old address check only when `followup_contacts` holds no real address.

## Migration 0049_automation_lag

Adds the function `automation_lag()`. It returns how many seconds the oldest task of `automation_queue` is late, and nothing about the task or its business. Only `gp_runtime` may run it. No table changes.

Run pnpm migrate. An older build works with it. For rollback run `DROP FUNCTION automation_lag()` after the monitor of the older build has started.

## Migration 0050_marketing_plan

Adds `positions` with one row for each workspace, `budget_plans` with one row for each month and `quarter_reviews` with one row for each quarter. Forced row security keeps them with the owner. An editor may read `positions`, because the writing assistant uses it. All three are part of the download of the owner and leave with the workspace. No existing row changes.

Take a dump, stop the app, then run pnpm migrate and pnpm generate. An older build ignores the tables. For rollback close goals that count `requests` or `requests_won` first, because the older build does not know these results, and delete decisions whose advice has the area `Reputation` or one of these results. Keep the tables.

## Locks and connections

Every request of one business takes the lock of that business. A change takes it alone. A request that only reads takes it together with other readers, so the pages of a team open side by side and still never show half a change. `principal()` in apps/api/identity.ts decides it from the method. The return from a provider is a GET that saves something, so it counts as a change.

A GET route must not change data that another request could change at the same moment. An added line in the access history is fine.

compose.production.yaml gives the API and the worker 20 connections each. Prisma alone would take five on a server with two processors.
