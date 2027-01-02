# GrowthPilot status · 2026-12-26

**P00 local PASS, owner accepted 2026-12-25.** Local commit `931150d` on phase/p00. See [P00 evidence](evidence/P00/report.md).

## P01 · Identity and workspace

**Local PASS** on phase/p01, commit `6ed4aeb`. Owner accepted local P01 on 2026-12-25 and authorized P02.

- [P01 evidence](evidence/P01/report.md) includes 6 unit, 14 integration and 13 browser tests. Production build, outage recovery, format, lint, typecheck, dependency audit, migration and restore checks passed.

- [Account](http://127.0.0.1:3000/account), [private workspace](http://127.0.0.1:3000/workspace), [local inbox](http://127.0.0.1:58025) and [readiness](http://127.0.0.1:4000/ready).
- Better Auth, verified email, MFA, password recovery, session revocation, organizations, workspace roles, invitation lifecycle and owner transfer implemented.
- GitHub-hosted workflow and Linux run have not been exercised. Owner-controlled staging access and provider review remain open. See [evidence](evidence/P00/report.md) and [provider checklist](providers.md).
- Local approval grants no deployment permission.

## Google sign-in

33 local tests passed including four Google integration tests and one browser redirect test. Google code exchange, profile and browser consent are simulated. Live sign-in is blocked until server credentials and an authorized callback are configured. [Setup](https://console.cloud.google.com/auth/clients) and [simulated login screenshot](/docs/evidence/P01/google-button-simulated.png).

## P02 - Website and Brand Hub

**Local PASS** on phase/p02. 50 tests passed (21 unit, 15 integration, 14 browser). Migration checks, production build, outage recovery, audit and isolated restore passed. [Evidence](evidence/P02/report.md) and [manual steps](testing.md). Private workspace entry at http://127.0.0.1:3000/workspace. Use the owner role for website verification. The demo fixture has simulated responses. A live domain has not been tested. Owner accepted P02 locally.

## P03 - SEO audit and opportunities

Local PASS on phase/p03. 53 tests (24 unit, 15 integration, 14 browser). Owner accepted P03 locally. Live domain check blocked. [Evidence](evidence/P03/report.md).

## P04 - AI command and campaign planner

Local PASS on phase/p04 after P03 acceptance 6894607. 65 tests passed. Paid extraction and human quality evaluation remain unverified. [Evidence](evidence/P04/report.md). Owner accepted P04 locally.

## P05 - Content Studio and graphics

Local PASS on phase/p05 after P04 acceptance 1044669. 67 tests. [Evidence](evidence/P05/report.md). English/Spanish template rewrites only, no free-form translation or live claim verification. Owner accepted P05 locally.

## P06 - Review and WordPress

Local PASS on phase/p06 after accepted P05 at 9419604. 72 automated tests passed. [Evidence](evidence/P06/report.md). Live WordPress staging BLOCKED. Owner accepted P06 locally.

## P07 - Facebook Page connection and delivery

Local PASS on phase/p07 after P06 acceptance 0488072. 77 automated tests passed (48 unit, 15 integration, 14 browser). [Evidence](evidence/P07/report.md) and [owner check](testing.md#p07-owner-check). Live Facebook BLOCKED: no Meta app, test Page or authorized send. Instagram is export-only. Owner accepted P07 locally.

## P08 - Calendar and reliable automation

Local PASS on phase/p08 after P07 acceptance 558284c. 89 automated tests passed (54 unit, 21 integration, 14 browser). [Evidence](evidence/P08/report.md) and [owner check](testing.md#p08-owner-check). Live delivery BLOCKED. Scheduled WordPress publishing is simulation only. Owner accepted P08 locally.

## P09 - Agency, notifications and approval rules

Local PASS on phase/p09 after P08 acceptance b45ea08. 100 automated tests passed (58 unit, 27 integration, 15 browser). [Evidence](evidence/P09/report.md) and [owner check](testing.md#p09-owner-check). Live delivery and live email BLOCKED. Owner accepted P09 locally.

## P10 - Insights and attribution

Local PASS on phase/p10 after P09 acceptance 954a72b. 123 automated tests passed (69 unit, 38 integration, 16 browser). [Evidence](evidence/P10/report.md) and [owner check](testing.md#p10-owner-check). Live Search Console and live website events BLOCKED. Owner accepted P10 locally.

## P11 - Billing and customer lifecycle

Local PASS on phase/p11 after P10 acceptance 7670d86. 129 distinct tests passed across runs (69 unit, 42 integration, 18 browser). [Evidence](evidence/P11/report.md) and [owner check](testing.md#p11-owner-check). Local simulator only. External merchant sandbox and live billing BLOCKED pending provider selection and onboarding. Owner accepted local P11 and authorized P12 on 2026-12-25.

## P12 - Release and recovery

Local rehearsal PASS on phase/p12 after P11 acceptance 3f4de1f. Final pnpm verify passed 136 tests (72 unit, 46 integration, 18 browser). [Evidence](evidence/P12/report.md), [owner check](testing.md#p12-owner-check) and [runbook](runbook.md). Hosted staging and production BLOCKED. No production window or external authorization. Owner accepted local P12 on 2026-12-25 and requested P13.

## P13 - Channels, Instagram local simulator

P12 accepted at 577fbaf. The owner confirmed paid validation is pending and authorized local-only P13. Instagram simulator PASS on phase/p13 with 141 distinct tests across runs (76 unit, 46 integration, 19 browser). [Evidence](evidence/P13/report.md) and [owner check](testing.md#p13-owner-check). Owner accepted Instagram locally on 2026-12-25 and requested LinkedIn local. Live access remains pending. No P14 work.

## P13 - LinkedIn local simulator

Local PASS on phase/p13-linkedin after Instagram acceptance 13ee755. 147 tests passed (80 unit, 46 integration, 21 browser). [Evidence](evidence/P13-LinkedIn/report.md) and [owner check](testing.md#p13-linkedin-owner-check). Live LinkedIn BLOCKED. Owner accepted LinkedIn locally on 2026-12-25 and requested Google Business Profile local.

## P13 - Google Business Profile local simulator

Local PASS on phase/p13-google-business after LinkedIn acceptance c055645. 153 tests passed (84 unit, 46 integration, 23 browser). A browser pass over every page followed, and its defects are fixed. [Evidence](evidence/P13-Google/report.md) and [owner check](testing.md#p13-google-business-owner-check). Live Google Business Profile BLOCKED. Owner accepted Google Business Profile locally on 2026-12-25 and requested Threads local.

## P13 - Threads local simulator

Local PASS on phase/p13-threads after Google Business Profile acceptance 0b5308e. 158 tests passed across runs (88 unit, 46 integration, 24 browser). [Evidence](evidence/P13-Threads/report.md) and [owner check](testing.md#p13-threads-owner-check). Live Threads BLOCKED. Owner accepted Threads locally on 2026-12-25 and requested Pinterest local.

## P13 - Pinterest local simulator

Local PASS on phase/p13-pinterest after Threads acceptance da5bd26. 165 tests passed (94 unit, 46 integration, 25 browser). [Evidence](evidence/P13-Pinterest/report.md) and [owner check](testing.md#p13-pinterest-owner-check). Live Pinterest BLOCKED. Owner accepted Pinterest locally on 2026-12-26 and requested a live draft on a WordPress staging site.

## WordPress draft flow - local verification

Local PASS on phase/wordpress-staging after Pinterest acceptance 93b15b8. 172 distinct tests passed across runs (99 unit, 46 integration, 27 browser), and 7 checks passed against a real WordPress 7.2 in temporary containers. [Evidence](evidence/WordPress-Staging/report.md) and [owner guide](wordpress-staging.md). The owner limited this check to local-only. No external draft or live publication was attempted.

## Authenticator onboarding - local PASS

Browser QR enrollment and a seven-day owner grace period are implemented. 173 distinct tests passed across runs (100 unit, 46 integration, 27 browser), including mobile QR decoding, owner access before and after the cutoff, Google challenge enforcement with a simulated provider, and local WordPress draft recovery. Formatting, lint, type checks, production build, Redis recovery and database restore passed. No live user enrollment or external publication.

## QA audit · 2026-12-27

Local QA on 93b15b8 plus the current working edits passed 184 distinct automated cases, 12 additional browser executions and seven disposable WordPress checks. External release is blocked. See [QA report](qa/FINAL-QA-REPORT.md).

## Interface refresh

Local PASS on phase/ui-refresh, 2026-12-27. Owner acceptance is pending and nothing is committed. The first rounds passed 110 unit, 47 integration and 34 browser tests. The app has one address, http://127.0.0.1:3000. `pnpm demo:data` adds three demo businesses to the local database. [Evidence](evidence/UI-Refresh/report.md) and [ADR 0020](adr/0020-interface.md).

## Handbook gaps

Local PASS on phase/ui-refresh, 2026-12-27. Owner acceptance is pending and nothing is committed. 114 unit, 51 integration and 36 browser tests passed on the final code, along with the build, migration and restore checks. Every page was checked at 1440 and 390 px with demo data. Migration 0021 is applied to the local database. Live providers, hosting and P14 onwards remain open. [Gap plan](qa/GAP-PLAN.md) and [ADR 0021](adr/0021-workspace-tools.md).

## Production server

Local PASS on phase/ui-refresh, 2026-12-27. Owner acceptance is pending and nothing is committed. 122 unit, 59 integration and 39 browser tests passed on the final code, along with the build, migration and restore checks and seven checks against a real WordPress. The production files were deployed, updated, restored and rolled back on the development computer, then removed. [Evidence](evidence/Production/report.md), [ADR 0022](adr/0022-production.md) and [deployment guide](deployment.md).

Live gates remain BLOCKED: domain and server, mail provider, a customer's public WordPress, Meta and Google approval, off-site backup storage, legal review and a card payment provider. Nothing was deployed outside this computer.

## 2026-12-29 · Campaign assistant

First marketing assistant slice implemented locally. Saved campaign strategy and per-channel copy now have reviewable proposals. Provider calls remain disabled by default. See [evidence and guide](qa/ENGINE.md) and [roadmap](ENGINE-PLAN.md).

## Campaign assistant follow-up and delivery checks

Local campaign edits, approved memory, manual heading comparisons, Search Console opportunities, comparative guidance, writing checks and three-size artwork are implemented. The owner queue now explains delivery state and duplicate risks. See the [usage guide and evidence](qa/ENGINE.md). Live model quality, licensed research, authorized external publishing and later launch gates remain open.

## Publishing recovery and calendar review

Read-only WordPress recovery, Facebook receipt checking, final dispatch checks and a selectable schedule preview are available locally. Migration 0023 is applied only to the isolated QA database. The next design work has started with the calendar, workspace overview and WordPress editor. See [publishing QA](qa/PUBLISHING.md). No live approval or production deployment.

## Workspace and workflow preview

Dashboard, onboarding, responsive sidebar, phone keyboard behavior and a first weekly eligibility preview are available in the isolated local build. See [workspace QA](qa/WORKSPACE.md). Owner acceptance and live gates remain open.

## Conditional weekly drafts

Owner-defined review, campaign correction and publishing pause conditions are implemented for weekly drafts. Migration 0024 is applied to local QA only. [Guide](qa/CONDITIONAL-RULES.md). Owner acceptance and live deployment remain open.

## Local quote email follow-up

Local-only quote follow-up and CRM handoff are implemented. [Usage guide](qa/EMAIL-FOLLOWUP.md). Migration 0025 was applied to the isolated QA database. External marketing delivery and CRM synchronization remain disabled.

## Custom webhook and private reports

The [custom CRM webhook and weekly reporting](qa/CRM-REPORTS.md) are available to owners in the isolated demo. Migrations 0026 and 0027 were applied to local QA. No external destination was contacted. Live approval and real CRM validation are pending.

## Inbox automation and launch preparation

[Local inbox](qa/INBOX.md) and [offline launch preparation](LAUNCH-CHECK.md) are implemented. Migration 0028 was applied to the isolated QA database. Owner acceptance, external provider tests and release approvals remain pending.

## Production rehearsal

The [local pilot rehearsal](evidence/Production/launch-rehearsal.md) passed. Live configuration and owner-approved external verification remain pending.

## Supervised client rehearsal

Owner-only rehearsal and offline worksheet tested with fictional data. See [evidence](evidence/Client-Pilot/README.md). Owner acceptance, staging access and human validation remain open.

## Local release review

[Local regression and release review](qa/LOCAL-AUDIT.md) covers data portability, offline recovery, migrations, delivery feedback and API contracts. Owner acceptance and external tests remain pending.

## B2B and B2C performance

[New release sequence](B2B-B2C-PLAN.md) starts with an offline private pilot gate and the owner-entered [performance view](qa/BUSINESS-PERFORMANCE.md). Migration 0030 is applied locally. No owner acceptance or live sign-off has been recorded.

## Sales CRM

Owner-only B2B opportunity and B2C order tracking, USD receipts, batch review, opt-out and monthly reconciliation are implemented locally. Migration 0031_sales is applied in QA. See [owner guide](qa/SALES.md) and [test record](evidence/Sales/README.md). Live providers, owner acceptance and production rollout remain pending.

## Workflow builder, CMO desk and agency features

Steps 4 to 6 of [the plan](B2B-B2C-PLAN.md) and most of step 7 are implemented and checked locally on 2026-12-30. Migrations 0033 to 0035 are applied to the QA database `growthpilot`, after a backup in `.local/backups`. Results are in [CMO desk evidence](evidence/CMO/README.md) and [agency evidence](evidence/Growth/README.md).

- Guides: [workflows](qa/JOURNEYS.md), [CMO desk](qa/CMO-DESK.md), [ad costs](qa/AD-COSTS.md), [client reports](qa/CLIENT-REPORTS.md).
- Local gate: passed. Owner acceptance: open.
- Live gate: BLOCKED. It needs hosting, a domain, mail, secrets, legal copy, provider approvals, a billing provider, backups and invited users from the owner. No message, post, ad or payment left this computer.

## Live connections

Local PASS on phase/ui-refresh. The code for Shopify, Webflow, Ghost, Wix, Instagram, LinkedIn, Google Business Profile, Threads, Pinterest and Polar payments is ready and closed by its switches. 231 unit, 102 integration and 62 browser tests passed, together with the production build, migration check, restore, scale check, dependency audit and secret scan. [Evidence](evidence/Live-Connections/README.md).

Migration 0036 is applied to the QA database `growthpilot`, after a backup in `.local/backups` that was restored and compared. The preview at http://127.0.0.1:3100 runs this build in demo mode, so Channels shows the local simulators there and not the new sign-in cards.

**Live gate BLOCKED:** no provider account has been connected, so nothing was sent, charged or published. Next steps for the owner are in [the owner list](OWNER-CHECKLIST.md). [Interview messages and questions](INTERVIEWS.md) are ready to send.

## Workflow and retention review

Local QA now includes migration 0037_journey_guards, a worker scale scenario, retention after a returned order and immediate cancellation on lost access or suppression. [Audit and evidence](evidence/Workflow-Review/README.md). No owner acceptance or live verification recorded.

## API for the phone app

Local PASS on phase/ui-refresh, 2026-12-31. Every API operation documents its answer, and real answers were compared with the documents. The API accepts a phone app with a token, safe repeats, short answers, small pictures, notifications and provider sign-ins. A client for React Native is in packages/mobile. [Evidence](evidence/Mobile-API/README.md), [guide for the app](MOBILE.md) and [decision](adr/0042-phone-app.md).

- The app itself is not built. Sign in with Apple, a payment screen and offline changes are not built either.
- After a local backup, migration 0038 was applied to the `growthpilot` QA database. An isolated restore matched all 84 tables. Local web preview uses http://127.0.0.1:3100 and the API uses http://127.0.0.1:4106.
- **Live gate BLOCKED:** notifications need an Expo account, an Apple developer account and a Firebase project. The [owner list](OWNER-CHECKLIST.md) names each setting. Owner acceptance is open.

## Workflow branches and mobile reliability

The [latest review](evidence/Release-Review/README.md) includes the local 0038 upgrade, API verification, session and role changes, value branches and brand fact edits from a phone client. See the [operation index](evidence/Release-Review/api-index.md).

## Transactional email

Local PASS on phase/ui-refresh, 2026-12-31. `sendEmail` and `/api/send-email` send HTML or text through SMTP, prepared for SendPulse. [Evidence](evidence/Email/README.md), [decision](adr/0044-transactional-email.md) and [API guide](api.md#single-emails). No migration.

- **Verification code, local PASS, 2026-12-31:** a new account is confirmed with a six-digit code, with a button for a new one. [Evidence](evidence/Email/README.md#verification-code).
- **Live gate BLOCKED:** the sender now has an own domain, and its SPF, DKIM and DMARC records are public. SendPulse accepted a real verification email and a plain test email. The owner did not find the first one. The arrival of the second and the state under SMTP > Sending history are not confirmed. The steps are in part ক of [the owner list](OWNER-CHECKLIST.md). Owner acceptance is open.

## Pictures in Cloudflare R2

Local PASS on phase/ui-refresh, 2026-12-31. Uploaded pictures can go to a private R2 bucket with `MEDIA_STORE=r2`. The default stays the database. [Evidence](evidence/Picture-Storage/README.md), [decision](adr/0045-picture-storage.md) and [server steps](deployment.md). After a local backup, migration 0039_picture_storage was applied to the `growthpilot` QA database. A rehearsal on a restored copy came first, and the row counts of 83 tables and all 34 pictures were the same before and after. The local preview runs this build with `MEDIA_STORE=r2`.

- **Real bucket PASS, 2026-12-31:** the owner connected a private R2 bucket to the local preview. Upload, drawing and removal work there. The 34 older pictures stay in the database.
- **Live gate OPEN:** no server uses the bucket yet, and the second bucket for backups is missing. The steps are in part ক of [the owner list](OWNER-CHECKLIST.md). Owner acceptance is open.

## Monthly plans with Stripe

Local PASS on phase/ui-refresh, 2026-12-31. Solo and Agency can be sold by the month through Stripe after a 7-day trial. Off until `BILLING_LIVE=true`. [Evidence](evidence/Stripe/README.md), [decision](adr/0046-stripe.md) and [owner steps](OWNER-CHECKLIST.md) in part খ.

- After a local backup, migration 0040_stripe was applied to the `growthpilot` QA database. The rows of every table and all 123 plans were the same before and after. The local preview runs this build with `BILLING_LIVE=false`, so Billing shows the sandbox there.
- **Live gate BLOCKED:** no Stripe account is connected, and Bangladesh is not in Stripe's list of countries. The owner decides between a company in a listed country and Polar. Owner acceptance is open.

## Nine fixes after a check of the whole product

**Local PASS** on phase/ui-refresh, 2026-12-31. The whole backend and website were tested, and nine defects were found and fixed, most of them about lost text and short outages. [Evidence](evidence/Bug-Check/README.md), [defects](bugs.md#whole-product-check-2026-12-31). No migration and no new setting.

- 273 unit, 181 integration and 68 browser tests, and the preview with a Redis outage. Every new test failed on the old code first.
- **Live gate:** unchanged. No live service was called. Owner acceptance is open.

## Landing page with a 3D harbor

**Local PASS** on phase/ui-refresh, 2027-01-01. The home page has a new design with 2D and 3D animation, made after a look at twelve other home pages. [Evidence](evidence/Landing/README.md), [decision](adr/0047-landing-page.md). New packages `three` and `@fontsource-variable/archivo`. No migration and no new setting.

- The page names no customers, ratings or results, because there are none yet. Sample content is marked.
- After a local backup the preview on port 3100 runs this build. The 11 landing page tests passed there.
- **Open:** a look on a real phone, and the owner's acceptance. Nothing was published.

## Customers, not only posts

**Local PASS** on phase/ui-refresh, 2027-01-01. The owner authorized all parts of the [customer needs plan](CUSTOMER-NEEDS-PLAN.md). Quote requests with alerts, the monthly page about sources, review requests, answers to Google reviews, photo to post, reminders for waiting approvals, weekly client emails and emails to past customers are built. [Evidence](evidence/Customer-Needs/README.md). Migrations 0041 to 0045, new settings `CUSTOMER_MAIL_LIVE` and `CUSTOMER_MAIL_HOURLY`.

- 428 unit, 253 integration and 89 browser tests. Migration, restore, scale and load checks passed. The upgrade was rehearsed on a copy of the preview database.
- After a local backup, migrations 0041 to 0045 were applied to the `growthpilot` QA database. The rows of all 85 older tables were the same before and after, apart from the migration list and 97 new reminder jobs. The preview on port 3100 runs this build, and 17 workspace pages opened there without an error. Customer emails stay local on it. Nothing was published.
- **Live gate BLOCKED:** real emails need SMTP on a server, and customer emails also need `CUSTOMER_MAIL_LIVE=true`. Reviews and profile numbers need Google's Basic API Access. The steps are in the [owner list](OWNER-CHECKLIST.md). The privacy text needs legal review. Owner acceptance is open.

## Look and wording check

**Local PASS** on phase/ui-refresh, 2027-01-01. The owner asked for a check of the whole product, the newest features and the demo data. Every page was opened in three roles and at up to four widths. Nothing crashed. About twenty small defects in look, wording and dates were found and fixed. [Evidence](evidence/Look-Check/README.md), [list](bugs.md#look-and-wording-check-2027-01-01). No migration, no new package and no new setting.

- 428 unit, 253 integration and 89 browser tests.
- `pnpm demo:data` now fills the newest pages too. The preview database holds many leftovers of automated tests, so a real server starts with a new and empty database.
- **Open:** a real phone, Safari and Firefox were not used. Owner acceptance is open. The steps to a live server are in the [owner list](OWNER-CHECKLIST.md).

## Subscription, email and every function

**Local PASS** on phase/ui-refresh, 2027-01-01. The owner asked whether the Stripe subscription works after the trial, whether SendPulse works, and for a check of every function in a browser. [Evidence](evidence/Subscription-Check/README.md), [defects](bugs.md#subscription-email-and-every-function-2027-01-01). Migration 0046, no new package and no new setting.

- 435 unit, 256 integration and 89 browser tests. A customer was played from the trial to the payment, the failed card, the end and the return, against a copy of Stripe.
- New: notices, emails and a line on every page when a trial ends or a payment fails. A plan that renews stays open until the first payment is confirmed. Our own emails have a clear layout.
- **Live gate BLOCKED:** no Stripe account, so no payment was made there, not even with a test card. SendPulse accepts the login, but the arrival of emails at Gmail or Outlook is not confirmed.
- **Open decision:** the country for Stripe, or Polar. Owner acceptance is open.

## One free trial for each account

**Local PASS** on phase/ui-refresh, 2027-01-01. The owner decided: an account uses the 7-day trial once, with one workspace, and can have more workspaces with a subscription. Each further workspace needs its own plan. [Decision](adr/0053-one-trial.md), [evidence](evidence/One-Trial/README.md). Migration 0047, no new package and no new setting.

- 438 unit, 259 integration and 90 browser tests. Migration, restore and scale checks passed.
- The owner asked for it on the preview. After a rehearsal on a copy and a local backup, migrations 0046 and 0047 were applied to the `growthpilot` QA database. The rows of 96 tables were the same before and after. New are one plan job for each of 875 running plans and 744 owners who count as having had the trial. The preview on port 3100 runs commit c85f501 after 17 seconds of downtime. Its demo business has the new demo data, and 73 pages opened there in three roles without an error. No plan ended within two days, so the change sent no email about a plan.
- **Open:** owner acceptance. Nothing was deployed.

## The home page leads to the free week

**Local PASS** on phase/ui-refresh, 2027-01-01. The owner asked for real channel icons, the newest features and a page that turns visitors into customers. [Decision](adr/0054-landing-funnel.md), [evidence](evidence/Landing-Funnel/README.md). No migration, no new package and no new setting.

- 444 unit, 259 integration and 97 browser tests. 73 pages opened in three roles without an error.
- The owner asked for it on the preview. Port 3100 runs commit 34c747b after 17 seconds of downtime. No migration was needed, the rows of all 99 tables were the same before and after, and the same 73 pages opened there without an error.
- GitHub's check of commit 0c5e086 failed in one browser part. Scripts that load after the page had no nonce, which visitors could not notice. Fixed on 2027-01-02, see [the defect log](bugs.md). All five checks passed for commit 082913f. At the owner's request port 3100 has run that commit since then, after 14 seconds of downtime. The rows of all 99 tables were the same before and after, and 73 pages opened there without an error.
- **Open:** owner acceptance, real customer quotes or results, a decision about counting visits, and a look at the brand rules before a public launch. Nothing was deployed.

## Follow-ups, CRM and weekly reports on a real server

**Local PASS** on phase/live-automation, 2027-01-01. These parts answered 404 without the demo mode. Weekly reports now work on every server. Follow-up emails and the CRM webhook have a switch each, `FOLLOWUP_LIVE` and `CRM_LIVE`, and both are off. [Evidence](evidence/Live-Automation/README.md), [decision](adr/0055-live-follow-ups.md) and [owner steps](OWNER-CHECKLIST.md) in part ঙ২.

- On 2027-01-02 this work was merged into phase/ui-refresh, see the next part.
- `GET /v1/app` says which parts a server offers, so the phone app and the website hide the others.
- **Live gate BLOCKED:** a mail provider with a verified domain, the owner's look at the first real email and at its bounces, and one real CRM receiver. The inbox stays a demo until Meta approves the reading of messages. Owner acceptance is open.

## One folder for the project

**Local PASS** on phase/ui-refresh, 2027-01-02. The owner wants to work in `GrowthPilot-AI` only. The work of `GrowthPilot-Live` is merged here. `GrowthPilot-QA` held an older state: each of its 187 test names and 53 API routes is in this folder already. Both folders are removed. Their states stay in Git as the local branches phase/live-automation and phase/qa-audit, which are not on GitHub. Their settings, logs and pictures are in `.local/backups` on the owner's computer.

- The merge showed three defects that customers of a real server would have met. They are fixed, see [the defect log](bugs.md#one-folder-2027-01-02).
- The compiled product also ran with `APP_ENV=production` and without the demo. Every page opened with the switches off and on, and the parts that a server does not offer answered 404.
- 452 unit and 287 integration tests passed, with the production build, the replay of all migrations and the deployment script. All 98 browser tests passed, and a restored backup matched all 99 tables.
- **Live gate BLOCKED:** unchanged. Nothing was deployed and no live service was called. Owner acceptance is open.

## Full tester round

**Local PASS** on phase/ui-refresh, 2027-01-02. The owner asked for a full test, fixes, small additions, light animations and a plan for the outside services. [Changes](changelog.md#full-tester-round-2027-01-02), [defects](bugs.md#full-tester-round-2027-01-02), [plan](AUTOMATION-PLAN.md).

- 458 unit, 289 integration and 100 browser tests passed, with format, lint, typecheck and the production build. Three groups of tests ran side by side. The layout test failed once because the groups shared the sign-up limit, and passed alone.
- 7,490 broken requests gave no server error. Before the fixes, 8,454 such requests gave 40. Every button of the workspace was pressed once. The accessibility check found nothing at two widths, apart from one contrast remark on Photo to post that three repeats did not show.
- No migration, so the migration replay, the backup restore and the load test were not repeated.
- Port 3100 runs the new build with the same database.
- **Live gate BLOCKED:** unchanged. Nothing was deployed. Owner acceptance is open.

## Reliability round

**Local PASS** on phase/ui-refresh, 2027-01-02. The owner asked what can still be improved, where the problems are and for their solution. [Changes](changelog.md#reliability-round-2027-01-02), [defects](bugs.md#reliability-round-2027-01-02), [locks and connections](database.md#locks-and-connections).

- With 40 people who open eight requests each and the five database connections of a server with two processors, 709 of 2,896 answers were server errors. With the changes and 20 connections there was none, and 95% of the answers took less than 2 seconds. This was measured on the development computer. A rented server is slower, so the same test has to run there.
- 462 unit, 278 integration and 100 browser tests passed, with format, lint, typecheck, the production build, the replay of all migrations and the deployment script. The long group of integration tests failed four times while other checks ran next to it, and passed alone. One of the four was a limit in a new test that was too strict, which is corrected.
- Correction: the last two rounds name 287 and 289 integration tests. That is 14 too many, the number of tests in tests/live-automation.test.ts, which was counted twice. The commands ran the right tests.
- All reading routes ran once in read-only transactions, by themselves and through the browser tests. Only Brand Hub, Billing and the downloads write something. Billing was not safe for two tabs and is fixed.
- The backup restore was not repeated. The migration adds one function and no table.
- GitHub's check of commit 25f9c19 is red because of one test. The correction is in this round.
- **Open:** the product does not learn when an email to a customer could not be delivered or was reported as spam. This needs the webhook of the mail service and a public address. It should exist before customer emails go to many people.
- **Live gate BLOCKED:** unchanged. Nothing was deployed. Owner acceptance is open.

## CMO round

**Local PASS** on phase/ui-refresh, 2027-01-02. The owner asked what a CMO normally looks after, what the product lacks and to close the gaps. [Comparison with sources](CMO-DUTIES.md), [changes](changelog.md#cmo-round-2027-01-02), [defects](bugs.md#cmo-round-2027-01-02), [decision](adr/0056-marketing-plan.md). Migration 0050, no new package and no new setting.

- New: positioning, budget by source, quarter review, and a desk that reads quote requests, Google reviews and customer emails.
- 474 unit, 283 integration and 100 browser tests passed, with format, lint, typecheck, the production build and the dependency audit. The migration replay checked 45 tenant tables. A restored dump of a test database matched in all 102 tables and 113 access rules.
- With 4,000 quote requests and 5,000 sales the desk takes 0.75 seconds, the budget 0.02 and the quarter 0.54.
- The long group of integration tests failed twice, with 10 and 30 failures, nearly all because a test took more than five seconds. Another project was running on the same computer. With four files at a time and a fresh database all passed, without a change to a test or a limit. The comparison showed that the new desk was twice as slow as the old one. It reads less often now and is close to the old time.
- GitHub's check of commit 7596166 is red because of one test. The correction is in this round.
- The deployment script, the short load test with 20 people and the demo data passed. Not repeated: the browser test that stops Redis, because the preview of the owner uses the same one, and the long load test with 40 people.
- The owner asked for the commit, the push and the preview on port 3100. That database needs migration 0050, after a backup.
- **Open:** owner acceptance.
- **Live gate BLOCKED:** unchanged. Nothing was deployed and no live service was called.
