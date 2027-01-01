# GrowthPilot AI

P01 adds private workspaces to the local foundation. [Sign in or register](http://127.0.0.1:3000/account) with a fictional address and a unique test password of at least 12 characters. Use [Mailpit](http://127.0.0.1:58025) for verification, reset and invite links. This inbox is shared by local users. Never use live credentials. Stay on 127.0.0.1 for all account pages.

After verification, sign in and choose New workspace or open a matching invitation. For the first seven days after registration you can create and use your workspace without MFA. Before the week ends, choose Account security, Set up MFA. Scan the QR with your authenticator, save recovery codes privately and confirm the six-digit code to keep owner access. The public home page still shows P00 samples without login. Do not expose these services to the internet.

## Windows PowerShell and Linux

Use Node 26.13.0 and Docker with Compose v2 or newer. Start Docker Desktop on Windows or the Docker daemon on Linux. From this directory run the following in either shell. Use pnpm.cmd on Windows if PowerShell blocks the shim.

```sh
npm install --global pnpm@10.34.10
pnpm install --frozen-lockfile
pnpm run setup
pnpm verify
pnpm dev
```

Use **pnpm run setup** because bare pnpm setup invokes pnpm's own environment installer. Setup generates a private .env once, starts containers, applies migrations and inserts missing fixtures. Do not copy blank examples over it. On Windows the browser suite uses installed Chrome. On Linux run `pnpm exec playwright install --with-deps chromium` before verification. Stop any existing preview before rebuilding. Verification deliberately stops and recovers this project's Redis.

Open [workspace](http://127.0.0.1:3000), [liveness](http://127.0.0.1:4000/health), [readiness](http://127.0.0.1:4000/ready) and [Swagger](http://127.0.0.1:4000/docs). Run `pnpm smoke` in another terminal. For a compiled preview use `node infra/start.mjs --preview` after build. Run one copy at a time: the start command stops when port 3000 or 4000 is already in use. Stop the foreground processes with Ctrl+C. `docker compose stop` keeps both volumes. Restart with `docker compose up -d --wait`.

See [status](docs/status.md), [testing](docs/testing.md), [provider limits](docs/providers.md), [architecture](docs/architecture.md), [database](docs/database.md), [API](docs/api.md) and [phone app](docs/MOBILE.md).

## Production

[docs/deployment.md](docs/deployment.md) explains in Bangla how to put GrowthPilot on a server. `infra/production/setup.sh` creates the settings, `pnpm prod:check` names what is missing and `infra/production/deploy.sh` builds, backs up, migrates and starts. Use compose.yaml for local work only and compose.production.yaml on a server only.

## Demo businesses

With the app running, `pnpm demo:data` in another terminal adds three fictional businesses through the app's own API: one with work in every stage, one with new drafts and one that is empty. It creates an owner, an editor and a client reviewer with random passwords and saves them in .local/demo-accounts.json, which Git ignores. While that file exists, a second run only fills an empty Ideas board and an empty CMO desk. It refuses to run outside APP_ENV=local with DEMO_ENABLED=true. Demo owners need 2FA after seven days, like every owner.

## Google sign-in

In [Google Auth Platform](https://console.cloud.google.com/auth/clients) create a Web application. Configure Branding and Audience, adding your test address for external testing where required. Register this exact authorized redirect URI: `http://127.0.0.1:3000/api/auth/callback/google`. Use a dedicated test project and account. Keep both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the private root .env. The local compiled preview restarts its API automatically after saving Google credentials. Refresh the account page. Restart pnpm dev manually if using development mode. See [the provider guide](docs/providers.md).

## Website and Brand Hub

Open http://127.0.0.1:3000/workspace as an owner. Select a brand and click **Open Brand Hub**. Choose **Use local demo site**, then **Add site** and **Verify ownership**. Grant crawl consent and select **Scan website**. The local fixture deliberately returns four unsafe or unavailable pages. A partial result is expected. Confirm the driveway service, confirm and lock Tampa, edit the brand voice and rescan. Use **Add manual source** for a workspace with no website.

The local fixture is simulated and does not fetch a real site. For a domain you control, enter the final HTTPS URL, serve the exact displayed token as text/plain at /.well-known/growthpilot.txt, verify, then consent to the scan. Do not use a third party's domain without authorization. See [P02 evidence](docs/evidence/P02/report.md).

## P03 SEO audit

Run pnpm migrate and pnpm generate before building. Open [Workspace](http://127.0.0.1:3000/workspace), choose Open Brand Hub, verify and scan a site, then select SEO audit. Existing P02 sites require a new scan. See [manual checks](docs/testing.md) and [evidence](docs/evidence/P03/report.md).

## P04 campaign planner

Apply pnpm migrate and pnpm generate. In [Workspace](http://127.0.0.1:3000/workspace) confirm an offer and CTA in Brand Hub, then choose Campaign planner. See [walkthrough](docs/testing.md#p04-owner-check) and [verification](docs/evidence/P04/report.md). Local parsing is deterministic. Paid model extraction defaults off.

## P05 Content Studio

Install locked dependencies, run pnpm migrate and pnpm generate, then start the app. In [Workspace](http://127.0.0.1:3000/workspace) open Campaign planner and choose an active plan with a verified website offer. Select Open Content Studio. See [manual checks](docs/testing.md#p05-owner-check) and [report](docs/evidence/P05/report.md).

## P06 Approval queue and WordPress

Run pnpm migrate and pnpm generate before building. Open [Workspace](http://127.0.0.1:3000/workspace), select a saved Studio item and Send for review. Check the local simulation before submitting a WordPress article. See [manual tests](docs/testing.md#p06-owner-check), [staging configuration](docs/providers.md#p06-wordpress-staging) and [evidence](docs/evidence/P06/report.md).

## P07 Facebook Page

Run pnpm migrate and pnpm generate. In [Workspace](http://127.0.0.1:3000/workspace), open Approval queue for connection management. To submit an item, open a saved Facebook variant in Studio and choose Send for review. Follow [local steps](docs/testing.md#p07-owner-check) and [provider setup](docs/providers.md#p07-facebook-pages). [Evidence](docs/evidence/P07/report.md). Instagram and LinkedIn now have optional local simulators under P13.

## P08 Calendar

Run pnpm migrate and pnpm generate before building. In [Workspace](http://127.0.0.1:3000/workspace) open Calendar to schedule approved items. See [owner check](docs/testing.md#p08-owner-check) and [evidence](docs/evidence/P08/report.md). Live delivery stays disabled.

## P09 Client portal and automation

Run pnpm migrate and pnpm generate before building. In [Workspace](http://127.0.0.1:3000/workspace) invite a reviewer, then open Automation for batches and weekly draft rules. Reviewers use Client portal. See [owner check](docs/testing.md#p09-owner-check) and [evidence](docs/evidence/P09/report.md). Email goes only to the local inbox.

## P10 Insights

Run pnpm migrate and pnpm generate before building. In [Workspace](http://127.0.0.1:3000/workspace) open Insights for tracked links, quote requests, search data, weekly summaries and CSV. The demo website and search data are simulated. See [owner check](docs/testing.md#p10-owner-check), [Search Console setup](docs/providers.md#p10-search-console) and [evidence](docs/evidence/P10/report.md).

## P11 billing sandbox

Open [Workspaces](http://127.0.0.1:3000/workspace) as a workspace owner and choose Billing. With DEMO_ENABLED enabled locally you can exercise checkout, renewals, refunds and expiry without payment details. The 7-day trial starts with the first workspace of an account, and each account gets one. Another workspace needs a paid plan in the first one and then a plan of its own. Older workspaces can export or use sandbox checkout. See the [owner check](docs/testing.md#p11-owner-check).

## P12 private release rehearsal

Use Getting started in [My workspaces](http://127.0.0.1:3000/workspace). Run pnpm ops:check while the preview runs. After building, use pnpm release:load for a ten-minute local demo read test. Review the [support runbook](docs/runbook.md) before pnpm release:drill, which also requires the compiled previous API. These commands do not deploy or grant live access. See [P12 evidence](docs/evidence/P12/report.md).

## P13 local Instagram rehearsal

See the [Instagram walkthrough](docs/testing.md#p13-owner-check). Use fictional images you have permission to use. Account names and posts are local fixtures behind DEMO_ENABLED. No Instagram login, token, payment or public posting is needed.

## P13 local LinkedIn rehearsal

Follow the [LinkedIn owner check](docs/testing.md#p13-linkedin-owner-check). Use a fictional member or organization and test content only. No LinkedIn credentials or external posting are needed.

## P13 local Google Business Profile rehearsal

Run pnpm migrate and pnpm generate before building. Follow the [Google Business owner check](docs/testing.md#p13-google-business-owner-check). Locations are fictional. No Google credentials or public posts are needed.

## P13 local Threads rehearsal

Run pnpm migrate and pnpm generate before building. Follow the [Threads owner check](docs/testing.md#p13-threads-owner-check). Profiles are fictional. No Meta credentials or public posts are needed.

## P13 local Pinterest rehearsal

Run pnpm migrate and pnpm generate before building. Follow the [Pinterest owner check](docs/testing.md#p13-pinterest-owner-check). Boards are fictional. No Pinterest credentials or public Pins are needed.

## WordPress staging draft

Follow [Send a live draft to WordPress staging](docs/wordpress-staging.md). Run pnpm wordpress:check to test the adapter against a real WordPress in temporary Docker containers. It downloads the official WordPress and MariaDB images the first time and contacts no other site.

## CMO desk, sales, ad costs and client reports

Run pnpm migrate and pnpm generate before building. `pnpm demo:data` fills Harbor Wash with fictional customers, sales, ad costs, goals, a report, quote requests and a review link. On a workspace that already has demo data, a second run adds them once.

- [CMO desk and tasks](docs/qa/CMO-DESK.md): risks, recommendations with evidence, goals, tests, decisions and a weekly brief
- [Sales CRM](docs/qa/SALES.md) and [workflow builder](docs/qa/JOURNEYS.md)
- [Ad costs and ad previews](docs/qa/AD-COSTS.md)
- [Client reports, links and portfolio](docs/qa/CLIENT-REPORTS.md)

Nothing in these screens sends a message, publishes an ad or spends money. See [the plan](docs/B2B-B2C-PLAN.md) for what a live launch still needs.
