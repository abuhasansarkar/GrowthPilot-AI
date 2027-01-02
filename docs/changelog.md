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

## WordPress staging draft

Recorded local Pinterest acceptance at 93b15b8. Separated permission for drafts and publishing, explained connection failures, fixed ampersands in titles and excerpts, and added recovery for drafts without a known result. Added pnpm wordpress:check and an owner guide. No migration.

### WordPress follow-up checks

Separated simulated WordPress from external staging when configuration overlaps. Added guidance when neither connection is available. Bounded local HTTP requests and removed credential-bearing command details from test failure output.

## 2026-12-26 - Authenticator onboarding

Added browser-generated QR, a manual fallback and concealed recovery codes. Verified users can create and use workspaces during their first 168 hours. The dashboard prompts unenrolled owners to complete setup when the window ends.

## QA audit · 2026-12-27

Improved invalid-response handling, workspace refresh and sign-out, planner extraction, calendar date selection, account layout stability, checkout line endings and public API metadata. See [QA fixes](qa/FIX-HISTORY.md).

## 2026-12-27 - Interface refresh

Added a shared workspace menu, a Home page with pending work, a Settings page, a Studio campaign list, an Insights chart, and styled error pages. Rebuilt Approvals, Calendar, Planner, Studio, Brand Hub, Insights, Billing, Automation, Client portal, sign-in and the overview on one style system. Added the pinned Figtree font package. Approval and access rules did not change.

## 2026-12-27 - Demo businesses and second interface check

Added `pnpm demo:data`. Checked every page with that data for an owner, an editor and a client. Home now lists items for another reviewer apart from the owner's own decisions. The Approval queue shows Published and other delivery results, names the reviewer and opens the first item the person can decide. Recorded times and the default Insights range follow the workspace time zone. The Studio list shows how many posts were sent for review. The simulated Facebook grant lasts 30 days instead of one hour, so a planned demo post can still go out.

## 2026-12-27 - One local address

The app runs only at http://127.0.0.1:3000 with its API on port 4000. The start command now stops with a clear message when another copy holds either port. The Approval queue and the Client portal read the same delivery and calendar status. On a phone the calendar skips days without posts. Each page has its own browser tab title, times name the city instead of the zone identifier, and the setup button says 2FA like the rest of the page.

## 2026-12-27 - Handbook gaps

Compared P00 to P13 and sections 4 to 8 of the handbook with the code and built the local parts that were missing. See the [gap plan](qa/GAP-PLAN.md).

- A bar on every workspace page with search and a command box (Ctrl K), credits, recent runs, notices and help.
- Home suggests one next step and shows leads, the last confirmed delivery and the state of each channel. Its figures open the filtered records.
- An Ideas board with tags, search, three stages and a direct path into the planner. SEO topics can be saved to it.
- Filters in Approvals and Content Studio, and a choice of posting days in the planner.
- Settings has the business profile, an activity log for the owner and a way for members to leave.
- Ownership of a website can be proved with a DNS record as well as a file.
- Public pages for pricing, help, status and terms. Security headers on web and API responses. A deletion request can be withdrawn.

Migration 0021_workspace_tools adds one table and two permissions.

## 2026-12-27 - Production server

- Added a compose file, one image, HTTPS through Caddy, hourly encrypted backups, restore into a new database, rollback and a settings check. See [the deployment guide](deployment.md) and [ADR 0022](adr/0022-production.md).
- Workspaces can connect their own verified WordPress website. The login is stored encrypted, and the calendar publishes articles by itself.
- Mail goes through any SMTP provider outside local mode. Sign-up is open to listed and invited addresses only, unless the owner opens it.
- Plans can be sold by invoice. An operator command records the payment and starts, renews or ends the plan.
- A workspace is erased seven days after the request. A person can delete the own account in Settings.
- The monitor checks every minute and reports by email or webhook, once when a problem starts and once when it ends.
- Scripts now need a nonce, HSTS is on outside local mode, and an unexpected error shows a code that support can find in the log.
- Public pages describe the live service on a server and the preview on a local computer. Terms and Privacy are drafts until a lawyer has read them.
- Migration 0022 adds the tables and functions for the above.

## 2026-12-29 · Campaign assistant

Added a source-checked campaign strategy and writing assistant, opt-in provider access, role checks, usage metadata, local preview and regression coverage. No database migration or new dependency.

## Campaign assistant follow-up

Added up to three draft edits, an approved memory view, campaign focus advice and editorial checks. Added heading comparison with saving to Ideas, keyword opportunities in Insights, three PNG crops in Studio and owner delivery guidance in the approval queue. No changes to the schema or live defaults.

## Publishing recovery and calendar review

Owner verification for saved WordPress posts and Facebook receipts, stricter dispatch checks, matching Studio revisions, better retry timing, selection before bulk scheduling, delivery details, direct review links and WordPress article previews. Applies [migration 0023](../packages/db/migrations/0023_linked_revision/migration.sql). Live flags remain off in QA.

## Workspace experience

Added a four-step start, workspace profile preview, date filtering, compact navigation, keyboard recovery, reduced motion and an owner-only weekly draft estimate. Full monthly caps stop the worker before it creates a follow-on plan.

## Conditional weekly drafts

Added opt-in weekly draft conditions for reviewer queue size, requested campaign changes and paused publishing. Owners can check proposed changes and edit conditions without resetting the schedule. The run history lists skip reasons.

## Local quote email follow-up

Added local confirmed quote email sequences with per-contact snapshots, scheduling, checks before delivery, pause, stop, opt-out, change history and contact stages. Supports up to three plain-text messages with a preview. Preserves the existing website event schema.

## Custom webhook and private reports

Added a signed outbound contact webhook, configuration restricted to the server, a test inbox, delivery history, manual sync of existing contacts, automatic retries and withdrawal propagation. Added a private weekly report schedule, preview, history and pause control.

## Inbox automation and launch preparation

Added a local conversation inbox with channel and tone filters, moderation holds, routing, reusable replies, per-thread drafts, simulated replies and signed test ingestion. Added a redacted launch planning command. The production deployment command is unchanged.

## Production rehearsal

Added a local pilot check, stricter deployment file checks, per-destination monitor retries, safer release promotion and isolated backup paths. Restore verification now covers every public table at one exported snapshot.

## Supervised client rehearsal

Added a private preparation checklist, hold and close actions, five outcome records, aggregate export, interview worksheet and direct cost checks. [Guide](qa/CLIENT-PILOT.md).

## Local release review

Added a separate owner automation archive, offline warning and save protection, distinct delivery and overdue guidance, typed input documentation and migration checks through 0029. [QA results](qa/LOCAL-AUDIT.md).

## B2B and B2C performance

Added the pilot:check command and an owner-only monthly performance view under Insights, with separate B2B and B2C funnels, spend controls, previous-month comparisons, revision protection and a saved snapshot download.

## Sales CRM

Added Sales CRM under Insights, account and customer reviews, stage history, reasons, returns, repeat purchases, USD receipt and refund history, optional campaign links, JSON import and export, and an explicit comparison with Marketing performance. Opt-out cancels matching workspace follow-ups.

## Workflow builder

Added five workflow templates over Sales CRM with a visual step editor, dry run, approval, quiet hours, a weekly limit for each customer and cancellation. Results are internal tasks. The feature no longer needs the local demo switch.

## CMO desk

Added recommendations with evidence, scorecards for B2B and B2C, goals over 30, 60 and 90 days, audience profiles with playbooks, content tests, a decision log with measured results, ratings, a weekly brief and tasks for owners and editors. An optional AI explanation stays closed until 20 good ratings.

## Ad costs, client reports and portfolio

Added ad cost import with a signed preview, three channel credit models, budget suggestions, ad previews with claims checks and four sign-offs, branded client reports with links that expire and can be turned off, and a portfolio of all owned workspaces. Sales CRM now shows how many new customers buy again within 90 days.

## Data and checks

Added a sales and strategy download, response contracts for more API operations (49 of 117 now show their answer), example data for all new screens in `pnpm demo:data`, isolation checks for 12 more tables and `pnpm release:scale`.

## Live connections, 2026-12-30

- Websites on Shopify, Webflow, Ghost and Wix can receive approved articles next to WordPress. The channel is now called Website.
- Real adapters for Instagram, LinkedIn Pages, Google Business Profile, Threads and Pinterest, each behind its own switch.
- Card payments through Polar behind `BILLING_LIVE`. Invoices still work without it.
- A form link counts leads from website builders and form tools without storing what the visitor wrote.
- A social post waits until its article opens for visitors.
- `pnpm launch:check` lists every connection, what is missing and which address to enter at the provider.
- Website scans read pages up to 2 MB.
- Planned work is listed as "Coming soon" on the landing page and under Channels.
- Pinned minimatch 11.0.25 because of GHSA-p9q2-3w37-w9wr. It is a development tool and not part of the product.

## Workflow and retention review

Added immediate workflow cancellation on opt-out and assignee access changes. Aligned retention filters with historical CRM purchase counts. Batched worker writes and extended API response contracts for workflows, inbox, CRM, follow-ups and the client portal.

## API for the phone app, 2026-12-31

- Every one of the 146 API operations documents its answer, and the browser tests compare real answers with these documents.
- Sign-in with a token, with an authenticator code or through the website, and a list of signed-in devices under Settings.
- Small answers for home, approvals, calendar, tasks and notices, and smaller pictures.
- One shape for all errors, with a code and a hint whether a repeat helps.
- Safe repeats after a lost connection with `Idempotency-Key`.
- Notifications through Expo behind `PUSH_LIVE`, with quiet hours and without private text.
- Provider sign-ins that return to the app, links that open the app, and the oldest accepted app version.
- A client for React Native in packages/mobile and [a guide](MOBILE.md). The app itself is not built.
- GitHub Actions runs the browser tests in three parts next to the other checks.

## Workflow branches and mobile reliability

Added optional value branches for internal B2B and B2C tasks, role-aware replay of mobile writes, Brand Hub edits with revision checks and typed mobile methods for monthly sales and workflows. Applied migration 0038 to local QA after a backup. The release review adds real response checks for the simulated payment webhook, media, file downloads and redirects. [Evidence](evidence/Release-Review/README.md).

## Transactional email, 2026-12-31

- `sendEmail` sends HTML and text through any SMTP provider. SendPulse is prepared as the default. The account emails, notices and alerts use the same function.
- Separate settings `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM`. `SMTP_URL` and `MAIL_FROM` still work.
- `POST /v1/emails` and `/api/send-email` for listed accounts, with a limit and safe repeats. Real email from a developer's computer needs `SMTP_LIVE=true`.
- A password is never sent over a connection without encryption. ESLint keeps mail and provider code out of the website. [Decision](adr/0044-transactional-email.md).

## Verification code, 2026-12-31

- A new account is confirmed with a six-digit code from the email. The link still works on a real server. The person is signed in right after the code.
- "Send a new code" on the page, and a new code for somebody who signs up again before the confirmation.
- The page says when no email can be sent. The sender shows the name GrowthPilot.
- No migration and no new package. [Decision](adr/0044-transactional-email.md), [evidence](evidence/Email/README.md#verification-code).

## Postman collection, 2026-12-31

- [postman/](../postman/README.md) has one file to import. It covers all 146 documented operations, the new email routes and the website sign-in, also with the verification code.
- The routes for the phone app have their own folder and a mark. Every request says whether an app uses it.
- The first folder creates its own test account and business. The last folder cleans up and stops for any other account.

## Pictures in Cloudflare R2, 2026-12-31

- Uploaded pictures can go to a private R2 bucket with `MEDIA_STORE=r2`. Off by default. Pictures in the database keep working, and `pnpm ops media-move` moves them in both directions.
- `pnpm ops media-check` tests the settings of the owner with a file of its own and compares the bucket with the database.
- Every picture is compared with its SHA-256 before it is shown or posted. A scheduled post waits while the storage is away.
- Files of erased workspaces and unfinished uploads are removed by the worker. The backup job copies pictures to the offsite bucket.
- Studio shows the reason of the server when an upload fails for another reason than the file.
- Migration 0039_picture_storage. No new package. Decision [0045](adr/0045-picture-storage.md), [evidence](evidence/Picture-Storage/README.md).

## Monthly plans with Stripe, 2026-12-31

- Solo for $49 and Agency for $149 a month through Stripe, off until `BILLING_LIVE=true`. Polar stays available with `BILLING_PROVIDER=polar`.
- The trial has 7 days, before it had 14. An owner can choose a plan during the trial and pays after it, or start and pay today.
- Every signed message leads to a fresh look at Stripe, so late, repeated and mixed messages end in the right plan. A second subscription for one workspace is refused.
- New credits come with the paid invoice. A failed payment leaves three days. Deleting a workspace stops the renewal first.
- `pnpm ops stripe-setup` makes the prices and the customer page, `stripe-check` finds missing settings and `stripe-sync` repairs plans after lost messages.
- Billing names the test mode, the day and amount of the first payment, a failed payment and a cancelled plan.
- Migration 0040_stripe. No new package. Decision [0046](adr/0046-stripe.md), [evidence](evidence/Stripe/README.md).

## Nine fixes after a check of the whole product, 2026-12-31

- Studio saves in the background while you write. The planner asks before it drops edits. Forms survive a short loss of the connection.
- A comment goes out with "Request changes" and "Reject", on the website and from the phone app. Approve waits until the box is empty.
- Large content packs and cost imports can be saved, up to 1 MB for one request.
- Read pages open without Redis. A verified website stays verified while it does not answer.
- Each account gets at most 3 verification emails a minute, 6 an hour and 15 a day, and at most 3 reset emails a minute and 6 an hour. The reset page says when no email can be sent.
- No migration, no new package and no new setting. [Defects](bugs.md#whole-product-check-2026-12-31), [evidence](evidence/Bug-Check/README.md).

## Landing page with a 3D harbor, 2027-01-01

- The home page opens with a harbor in 3D. Posts are paper planes on a pier and channels are islands. A visitor approves a sample post and the plane leaves.
- Four steps follow the real work: plan, approve, schedule, measure. In each of the middle two the visitor can try the rule, for example that a changed word removes the approval.
- New parts: versions and comments in one place, real screens with demo data, the limits of the product and a last call to start. Channels, prices, questions and planned work have a new design.
- Without 3D graphics, with data saving or with less motion the page stays complete.
- New packages `three` and `@fontsource-variable/archivo`. No migration and no new setting. Decision [0047](adr/0047-landing-page.md), [evidence](evidence/Landing/README.md).

## Customer needs plan, 2027-01-01

- New [plan](CUSTOMER-NEEDS-PLAN.md): what small business owners struggle with, what the product already covers, what is missing and in which order to build it. Documents only, no code.
- [Provider notes](providers.md#p04---openai-reviewed-2026-12-25) record that the OpenAI model in the code shuts down on 2027-01-14.

## Customers, not only posts, 2027-01-01

The owner authorized the whole [plan](CUSTOMER-NEEDS-PLAN.md) on 2027-01-01.

- **Quote requests.** Own form with photo, link and button for any website, alert at once and reminders after an hour, a day and three days. Decision [0048](adr/0048-quote-requests.md).
- **Where customers came from.** One page a month with sources, won jobs, job value, ad costs and at most three next steps. Calls and visits can be added by hand.
- **Google reviews.** Ask everybody with a finished job, read and answer reviews, check the profile and see its numbers. Decision [0049](adr/0049-google-reviews.md).
- **Photo to post.** One or two photos become drafts for the chosen channels. Decision [0052](adr/0052-photo-posts.md).
- **Agency.** Reminders for waiting approvals, a second person who takes over, and a weekly report by email with a stop link. Decision [0050](adr/0050-agency-care.md).
- **Customer emails.** Letters to past customers who agreed, with a stop in every email. Decision [0051](adr/0051-customer-emails.md).
- The website check looks for structured business details and for the name of the area. The optional AI uses `gpt-6-luna`, because OpenAI ends the old model on 2027-01-14.
- A test in tests/office.test.ts failed on the first day of each month. Its expected cost now follows the date.
- Migrations 0041 to 0045 and the settings `CUSTOMER_MAIL_LIVE`, which is off, and `CUSTOMER_MAIL_HOURLY`. The privacy text now says what is stored about customers of a business.

## Look and wording check, 2027-01-01

- All pages were checked with fresh demo data for three roles and four widths. About twenty small defects are fixed. [List](bugs.md#look-and-wording-check-2027-01-01).
- The menu keeps Billing, Settings and Sign out in sight and shows the open page.
- Dates, channel names and words are the same on every page.
- `pnpm demo:data` also fills Quote requests, Google reviews, Customer emails and Where customers came from. A second run adds them once. No email is sent.
- No migration, no new package and no new setting.

## Subscription, email and every function, 2027-01-01

- The owner hears in time that a trial ends, a payment failed or a plan is over: as a notice, by email and as a line on top of every page.
- A plan that renews stays open for one more hour, until the payment is confirmed.
- Codes, password links, invitations and notices have a clear layout with a button. Invitations name the sender, the workspace and the role.
- Nine smaller defects on other pages. [List](bugs.md#subscription-email-and-every-function-2027-01-01).
- Migration 0046. No new package and no new setting.

## One free trial for each account, 2027-01-01

- An account can use the 7-day trial once, with one workspace. With a paid plan it can add more workspaces, each with its own plan. Decision [0053](adr/0053-one-trial.md).
- "New workspace" says before the form what the account can do, and leads to Billing when a plan is needed first.
- A workspace without a trial shows "No plan yet" and is read-only until its owner chooses a plan.
- Prices, questions and the terms say the same. New question on the home page: "How many workspaces can I have?"
- Migration 0047 and GET /v1/account/allowance. Accounts that own a workspace count as having had the trial. No new package and no new setting.

## The home page leads to the free week, 2027-01-01

- Real logos of the seven channels and five website systems, on the home page, in the 3D scene and in the whole app.
- The first step plans a month of post titles for the business that a visitor types. After sign-up the same words fill in the form of the first workspace.
- New part "Somebody asks for a quote. Now it counts.": request, alert, won job, Google review and the next order.
- Eight new pictures of the product, for an own business and for clients. A list of every tool, clear prices, a slider for the value of one job and what happens after the 7 days.
- "Start free for 7 days" is the same button everywhere. The sign-up page repeats what is free. A shared link shows a picture of the harbor.
- System status and the demo workspace moved from the home page to the Status page.
- No migration, no new package and no new setting. Decision [0054](adr/0054-landing-funnel.md), [evidence](evidence/Landing-Funnel/README.md).
- Scripts that load after a page carry the same nonce as the page itself.

## 2027-01-02 · Screenshots leave Git

`.gitignore` now leaves out pictures and recordings under `docs`, database copies, release archives and the settings folders of editors. 1,082 screenshots are no longer tracked and stay on the owner's computer. The tracked files shrink from about 159 MB to 8 MB. Older commits still hold the pictures. No code, migration or setting changed.

## Follow-ups, CRM and weekly reports on a real server, 2027-01-01

- Weekly reports work without the demo mode. Follow-up emails and the CRM webhook work with `FOLLOWUP_LIVE=true` and `CRM_LIVE=true`.
- A website form can ask for follow-up emails with two fields. The person confirms by email first, and can leave with the button of the mail program.
- The owner sets a reply address and a postal address, searches and pages through all contacts, and removes an address for good.
- The owner connects an own CRM receiver, tests it, and shows or replaces its signing key.
- The website and the phone app hide the inbox and the client pilot where the server does not offer them.
- The privacy text has a paragraph about people who ask for follow-up emails.
- Migration 0048_live_followups. No new package. Decision [0055](adr/0055-live-follow-ups.md), [evidence](evidence/Live-Automation/README.md).

## One folder for the project, 2027-01-02

- The live follow-ups, the CRM webhook and the weekly reports are merged into phase/ui-refresh. Their migration is now 0048 and their decision 0055, because the old numbers were taken.
- All emails for a business go through one way to name its sender, its reply address and its stop address. Follow-up emails have the layout of our other emails, with the name of the business on top.
- `setup.sh` lists every switch of the server. Defects: [list](bugs.md#one-folder-2027-01-02).
- `docs/evidence` and the finished reports and raw results in `docs/qa` are no longer in Git. The guides stay. The files remain on the owner's computer.

## Full tester round, 2027-01-02

- Quote requests have a search by name, number, email or any word, and a list of all requests as a CSV file for the owner.
- The tab of the browser shows how many people and decisions wait.
- A link from an email opens its own page after the sign-in, also with Google. When a sign-in ends while somebody writes, the page and the text stay.
- The website has a robots file, a sitemap, app icons and its own error pages. Link previews use the real address of the server.
- Short animations when pages, menus, messages and charts appear. People who asked their device for less motion see none.
- Broken input gets a clear answer instead of a server error. Defects: [list](bugs.md#full-tester-round-2027-01-02).
- `GET /v1/workspaces/:wid/leads/export` is new, and `GET /leads` takes `find`. No migration, no new package and no new setting.
- [AUTOMATION-PLAN.md](AUTOMATION-PLAN.md) lists every outside service, where the owner gets it and in which order.

## Reliability round, 2027-01-02

- Pages of one business are read side by side instead of one after another. A server with two processors gets 20 database connections for the API and for the worker instead of five.
- When every connection is taken, people read that the server is busy. A change that may not be saved says so.
- The worker handles up to four businesses at once. A slow CRM or mail server of one business does not delay the others. Customer emails stay in one line because of the hourly limit.
- An update removes the images of older versions. The running one and two before it stay for a rollback.
- The monitor warns when less than 15% of the disk is free and when automatic work is more than 15 minutes late.
- When the sign-in ends while somebody writes, the page stays and a notice leads to the sign-in in a new tab.
- The load test also opens signed-in pages, and GitHub names a failed browser test next to the run.
- Migration [0049_automation_lag](database.md#migration-0049_automation_lag). No new package and no new setting. Defects: [list](bugs.md#reliability-round-2027-01-02).

## CMO round, 2027-01-02

- The CMO desk reads quote requests, Google reviews, customer emails and the budget. Fourteen new kinds of advice, for example people who wait for an answer, fewer requests that become jobs, and one source that brings most people.
- **Positioning** turns five answers into one sentence with approved proof. The writing assistant uses it and names a draft that leaves the difference out.
- **Budget** plans each month by the way people find the business and shows requests, won jobs and the cost of each.
- **Quarter** puts three months of numbers, goals, decisions and tests on one page to print, and keeps what the owner keeps, stops and starts.
- Goals can count quote requests and won requests. The scorecards show the sales for each dollar spent.
- New routes `/strategy/budget` and `/strategy/review`, a new action `position`, and new fields in the answer of `/strategy`. Migration [0050_marketing_plan](database.md#migration-0050_marketing_plan), decision [0056](adr/0056-marketing-plan.md), [comparison with the duties of a CMO](CMO-DUTIES.md). No new package and no new setting. Defects: [list](bugs.md#cmo-round-2027-01-02).
