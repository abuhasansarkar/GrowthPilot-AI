# P00 QA

Run `pnpm run setup`, then `pnpm verify` with local app ports free. The latter runs Prettier, ESLint, strict tsc, Vitest, Supertest, server and Next production builds, Playwright with Chrome or Chromium, axe, smoke and restore verification. The Playwright server runs the compiled output. Run `pnpm test`, `pnpm test:integration` or `pnpm test:e2e` separately for diagnosis. Rebuild before a standalone E2E run.

The suite verifies fail-closed feature flags, strict contracts, both fixtures, denied cross-workspace reads, runtime privileges, Redis jobs, an independent worker, browser/API communication, keyboard focus, overflow and accessibility at 360, 768 and 1440 px. The outage test stops only Compose Redis and brings it back in a finally block. To recover manually use `docker compose up -d --wait` and check /ready. Inspect `docker compose ps` and `pnpm exec prisma migrate status --schema packages/db/schema.prisma` on failure.

For a manual check open the home page, switch to North Studio with Enter, End, Enter and verify Europe/London and empty business fields. Return to Harbor Wash. Use Refresh status. Open the privacy, disconnect and deletion pages. No provider authorization is expected. Screenshots are in docs/evidence/P00.

## P01 manual recipe

The identity browser test ages only its own fixture to seven days, checks the owner block, decodes the QR in memory at mobile width and verifies access after enrollment. Never save screenshots of enrollment data.

1. Open http://127.0.0.1:3000/account and create a fictional test account. Use the local test inbox at http://127.0.0.1:58025 to verify. Use the same browser session for the account flow.
2. Sign in and create Harbor Wash without MFA. Choose Set up 2FA. Scan the QR or enter the manual key, save recovery codes privately and confirm the current code. Create North Studio. Select Harbor Wash and refresh.
3. Invite an editor only to Harbor Wash. In a separate browser profile register that email and verify it. Open the invite link there and accept. Confirm North Studio is missing. If verification opened another tab, reopen the invitation after login.
4. Change the role and remove access as owner. Refresh the editor's page. For transfer, the recipient must enable MFA first. The former owner becomes an editor. Use Account security to revoke other sessions.
5. Sign out, request a password reset, use the local reset link and sign in with the new password.

Tests create randomly named local accounts and fixtures. No owner login or default password is seeded. Browser tests use the same TOTP library with per-test secrets. Never save recovery codes, QR keys or real secrets as evidence.

Run node infra/migration-check.mjs against local Compose to replay P00 with an existing brand in a disposable database, apply P01, and verify the last owner cannot be deleted directly. The script drops only its random test database.

## Google OAuth

Use pnpm test:integration for the local provider boundary tests. The Google code exchange and profile are simulated in Vitest. Browser tests intercept the provider redirect for cancellation. No live credentials are needed for these tests. After configuring a test OAuth client, open /account > Continue with Google. Verify a new Google account reaches /workspace, enroll MFA, sign out, repeat sign-in and confirm a code is required. Check cancel returns to the email form and an existing password identity cannot be auto-linked. Keep secrets and callback URLs containing codes out of evidence.

## P02 website and review

Use the private workspace screen after signing in. Registration, test mail and MFA steps are above. Use an owner account for scanning and an editor account for manual suggestions.

1. Select a workspace and **Open Brand Hub**. Choose **Use local demo site**, **Add site**, **Verify ownership**, check the consent box and select **Scan website**. The approval control is disabled before consent. Source history polls the job and shows the per-URL outcomes.
2. Expect seven pending facts. Confirm Driveway cleaning. Confirm Tampa, then Lock. Edit Brand voice and reject Audience. Rescan and refresh. Expect the manual edits, approvals, rejection and lock to persist. The scan remains partial because the fixture deliberately includes four failure cases.
3. Choose a second workspace. Use **Add manual source** without registering a site. Save a fact with a reference or upload UTF-8 text with lines such as "Location: London" and "Tone: Calm". Check no facts from the first workspace appear.
4. An unverified site returns 403 on scan, omitted consent returns 400, stale revisions return 412, and editing a locked fact returns 409. For network diagnostics inspect the site verification error and source history. Provide static HTML or plain text when robots, redirects or unsupported media prevent collection.

Run pnpm test, pnpm test:integration, pnpm build and pnpm test:e2e, or pnpm verify. The latter stops and restarts project Redis for the outage test. Stop the preview first. Run node infra/migration-check.mjs to check the previous schema, role-scoped reads and a rejected cross-workspace foreign key in a temporary database. No live website is requested by the suite.

## P03 owner check

Follow P02 step 1. Open SEO audit. Expect four findings including Noindex on /quote. Choose Ignore there, save a competitor URL and verify that Brand facts still shows seven records. Choose Rescan on a card to focus consent. Check the box and choose Repair demo & rescan. Expect a resolved 404 and duplicate title, one ignored issue and one open missing alt. A regular demo scan uses the original broken fixture again. No external write occurs.

## P04 owner check

1. At http://127.0.0.1:3000/account use a local account, Mailpit at http://127.0.0.1:58025 and MFA. Create Harbor Wash and follow P02 step 1. Confirm Offer and Call to action /quote.
2. Return to Workspace, select Harbor Wash and open Campaign planner. Use sample, Extract fields, enter Homeowners and start 2030-01-07. Check timezone and /quote. Save brief. Try a budget of four, expect a correction. Set five and Compile plan.
3. Expect four weekly goals with one WordPress article, two Facebook posts and two Instagram captions represented as draft slots. Move the week two Facebook date to 2030-01-16, lock it, Save edits and Regenerate week 2. Reload to verify the date remains locked. Undo, duplicate and cancel the copy. Switch workspace and confirm no campaign transfer.
4. Run pnpm verify with preview stopped. Run node infra/migration-check.mjs for tenant policies. Never enable paid extraction during local tests.

## P05 owner check

1. Follow the P04 owner check through compilation. Use the verified Harbor Wash demo source. Choose Open Content Studio and Generate drafts.
2. Inspect the article outline, title, slug, description, excerpt and source. Check all five items. Demo source and CTA open local text previews. Try an invented discount, then replace it with a question. Wait for Saved version before reloading.
3. Compare the prior version. Restore entire version creates a new pack revision. Regenerate selected shows a proposal, which you can discard. Test Shorten, Tone, Spanish template, tags, folder and ideas. Use Export Markdown for the selected saved item.
4. Under Graphics & image rights, confirm rights for images you control. Upload a static PNG, JPEG or WebP under 5 MB and 16 MP. Enter alt text. Adjust crop, focal position, logo and color. Switch Wide and Square. Download PNG or Attach graphic. Reopen the panel after saving.
5. Run pnpm verify with preview stopped. The browser test uses a synthetic color swatch. No live publishing, storage service or paid model is required.

## P06 owner check

1. Follow P05 through a saved WordPress article. Open Send for review. Use Local simulation, Check connection, choose Guides and Services, then select the article and assign yourself. Select Submit selected. For an unsupported CMS skip the connection and use Export HTML.
2. Add a comment and reply. Confirm approval is disabled until Resolve. Approve selected. Simulate Create staging draft. Open simulated staging post and inspect headings and links. If a graphic is attached, inspect the image and alt. Simulate Publish on staging and verify the post ID stays unchanged. This is a local preview only.
3. Try request changes, reject and revoke on separate items. Edit an approved unpublished version in Studio and wait for autosave. Refresh queue. Superseded reviews cannot send. Check activity history.
4. Stop preview before pnpm verify. Run node infra/migration-check.mjs for reviewer isolation. Follow [staging instructions](providers.md#p06-wordpress-staging) only after live authorization.

## P07 owner check

Follow P05 through a saved Facebook variant and optionally attach a rights-confirmed graphic. Select Send for review. In the Facebook Page panel choose Connect simulated Page, then Harbor Wash. Check Page health, confirm the Page shown for the item, Submit selected and Approve selected. Reconnect to North Studio and confirm the wrong account warning. Reconnect Harbor Wash, then Simulate Facebook send. Confirm one labeled receipt, export its JSON and use Export caption. Try Disconnect Page, reconnect and test revocation only with the simulation. Stop preview before pnpm verify. See [Meta setup and live limitations](providers.md#p07-facebook-pages).

The stuck delivery path needs an interrupted send, so it is covered by the browser suite. Compare the reconcile screenshots in docs/evidence/P07.

## P08 owner check

Stop any preview before running the integration suite, because its worker would take the test deliveries.

1. Follow P07 to connect the simulated Harbor Wash Page. In Approval queue, approve one WordPress article and choose Simulate Create staging draft. Approve two Facebook posts. For one, tick Link to the WordPress article before submitting.
2. Open Calendar. Schedule the items with Use planned time, Find next free slot or an exact time. Local time and UTC are both shown. The linked post reads Waiting for article.
3. Drag an item to another day in Month or Week, or open it and use One day later. In List, select one item and cancel it.
4. Set the other two a few minutes ahead, the article first. Restart the preview and wait. Each should be confirmed once. The cancelled one stays cancelled.
5. Try Pause all, let a time pass, then Resume deliveries. For clock changes use a workspace in America/New_York: 2030-03-10 02:30 does not exist and 2030-11-03 01:30 happens twice.

## P09 owner check

Use three browser profiles. Stop any preview before running the integration suite.

1. As owner, invite an editor and a reviewer from Workspace. Open the messages in the [local inbox](http://127.0.0.1:58025) and accept each in its own profile. Opening the reviewer link in the editor profile must be refused.
2. Owner: connect the simulated Page in Approval queue. In Automation set Editors send items to the reviewer.
3. Editor: open a compiled campaign in Content Studio, generate drafts, choose Send for review and submit a Facebook item.
4. Client: open Client portal. Only that client and item appear. Add a comment and choose Request changes.
5. Editor: read the notice, change the text and submit the new version. Client: check Changes since version 1, but wait before approving.
6. Owner: in Automation authorize the item as a batch. Client: Approve. The batch then shows Scheduled.
7. Owner: Pause batch, move the item a few minutes ahead in Calendar and let the client Confirm new time. It must stay Scheduled after the time passes. Resume batch and it is confirmed once.
8. Create a weekly rule with a small cap and choose Create drafts now. New items appear for review only. Revoke the rule and check that the drafts remain.
9. Remove the reviewer. Their portal must stop working.

## P10 owner check

Stop any preview before running the integration suite. The demo website and Google data are simulated.

1. Follow P07 to connect the simulated Page. Send a Facebook item for review. The approval preview shows the address with utm_source, utm_medium, utm_campaign and utm_content. Approve it and use the simulated send.
2. Open Insights from [Workspace](http://127.0.0.1:3000/workspace). Under Tracked links choose Open in demo website, then Allow.
3. Fill in the form and choose Send quote request, then Send the same event again. The page says Still one lead. Insights shows one lead with a tracked source.
4. Open the demo link again and choose Decline, then send a request. Use Open demo website without a link, choose Allow and send another. Both appear under Unattributed with a reason.
5. In Data sources choose Connect simulated search and select the property. After the import, choose a range of five days that ends on the final data date. It shows 100 impressions, 5 clicks and 5.0% CTR, compared with the five days before.
6. Choose Disconnect search. The numbers stay and are marked Stale. Download CSV and compare the totals.

If numbers look wrong, check that the website keeps the UTM parameters after redirects, then the workspace time zone, the event ID, the selected property and Last sync. Search dates use Pacific time. Use Import older days for a range of up to 90 days.

## P11 owner check

1. Sign in at http://127.0.0.1:3000/account using a local test account. For registration verify via http://127.0.0.1:58025 and enroll MFA. Create a disposable workspace and open Billing.
2. Preview Solo. Refresh and verify trial access remains. Delay the event and confirm checkout. Reconcile to activate Solo. Replay the event and verify one invoice.
3. Preview Agency and check the prorated difference. Confirm, downgrade next cycle and simulate renewal. Expect Solo and a reset meter.
4. Run pnpm exec vitest run tests/billing.test.ts against the local test database to exercise the final credit race and rollback. Expect one successful reservation.
5. Cancel at term end and verify continued access. Advance to term end. Check that generation is denied and Export workspace downloads JSON. Open diagnostics and confirm shortened identifiers. Request deletion only on a disposable workspace. No data is erased.
6. On a separate sandbox subscription simulate a failed renewal, verify grace, renew and refund. Expect read-only access after refund.

## P12 owner check

1. Open [Workspace](http://127.0.0.1:3000/workspace), sign in and expand Getting started. Check the selected workspace.
2. Use a fictional demo campaign, approve a draft and check the destination and time zone before using the simulated Calendar. Avoid any real provider.
3. Pause the workspace and check the queue. Review delivery evidence before resuming. Never resend an uncertain delivery without checking the destination.
4. Check [readiness](http://127.0.0.1:4000/ready) and run pnpm ops:check. Review [recovery instructions](runbook.md) and [evidence](evidence/P12/report.md).

Stop preview workers before pnpm verify. The suite stops and restarts local Redis. Use pnpm release:load after build for 20 virtual clients with one second between completed reads. For a short check use node infra/load.mjs --quick. A second part opens the pages of one business for 40 signed-in people, or 10 in the short check, and accepts no answer other than 200. It needs Mailpit. The separate database dispatcher fixture invokes the delivery handler twice per job. It excludes third-party latency.

## P13 owner check

1. Sign in at http://127.0.0.1:3000/account and open a disposable owner workspace. In Campaign planner include Instagram and compile using an approved service fact.
2. Generate drafts in Studio. Choose an Instagram item. In Graphics & image rights confirm rights for a test photo, upload it, add alt text, choose Square and Attach graphic. Wait for the saved version.
3. Send for review. Choose Connect @studio_demo and select Simulate @studio_demo in Instagram destination. Submit selected and have the assigned reviewer approve.
4. Switch to @harbor_demo. The original approval cannot be sent to it. Reconnect @studio_demo and select Simulate Instagram post, then Verify Instagram receipt.
5. Revoke Instagram demo and confirm verification is unavailable until reconnect. Check the capability panel and meter. The receipt is local and there is no public permalink.

## P13 LinkedIn owner check

1. Sign in at http://127.0.0.1:3000/account as a workspace owner. Use a disposable workspace with an approved service and CTA.
2. Open Campaign planner. Set LinkedIn to two and all other counts to zero. Choose a start date and audience, confirm the credit budget, then compile and generate drafts in Studio.
3. Open a LinkedIn draft. Optionally attach one rights-cleared Studio graphic with alt text. Choose Send for review, Connect @harbor_company and select Simulate @harbor_company in LinkedIn destination. Submit and approve as the assigned reviewer.
4. Switch to @alex_demo. Check that the company post cannot be sent as this member. Reconnect the company, select Simulate LinkedIn post and Verify LinkedIn receipt.
5. Revoke LinkedIn demo, reconnect and verify the same receipt. Use the second draft for the member account. Compare usage. The simulation does not create public posts.

## P13 Google Business owner check

1. Sign in at http://127.0.0.1:3000/account as a workspace owner. Use a disposable workspace with an approved service and CTA.
2. Open Campaign planner. Set Google Business to two and all other counts to zero, then compile and generate drafts in Studio.
3. Choose Send for review, Connect @harbor_tampa and select Simulate @harbor_tampa in Google Business destination. Submit and approve. The review shows the address that the Learn more button opens.
4. Choose Connect @harbor_orlando. The approved post cannot be sent from this location. Reconnect @harbor_tampa, then Simulate Google Business post and Verify Google Business receipt.
5. Choose Revoke Google Business demo, reconnect and verify the same receipt.
6. Open Insights and choose Google Business under Channel. Open the tracked link in the demo website, allow measurement and send one request. One lead appears for this channel.

## P13 Threads owner check

1. Sign in at http://127.0.0.1:3000/account as a workspace owner. Use a disposable workspace with an approved service and CTA.
2. Open Campaign planner. Set Threads to two and all other counts to zero, then compile and generate drafts in Studio. The count under the text ends with "500 characters including tracked link".
3. Choose Send for review, Connect @harbor_threads and select Simulate @harbor_threads in Threads destination. Submit and approve.
4. Choose Connect @studio_threads. The approved post cannot be sent from this profile. Reconnect @harbor_threads, then Simulate Threads post and Verify Threads receipt.
5. Choose Revoke Threads demo, reconnect and verify the same receipt.
6. Open Insights and choose Threads under Channel. Open the tracked link in the demo website, allow measurement and send one request. One lead appears for this channel.

## P13 Pinterest owner check

1. Sign in at http://127.0.0.1:3000/account as a workspace owner. Use a disposable workspace with an approved service and CTA.
2. Open Campaign planner. Set Pinterest to two and all other counts to zero, then compile and generate drafts in Studio.
3. Open Graphics & image rights. Confirm the rights, upload a photo and add alt text. Tall is already selected. Choose Attach graphic.
4. Choose Send for review, Connect @driveway_ideas and select Simulate @driveway_ideas in Pinterest destination. Submit and approve. The review shows the address that the Pin opens. An item without a tall image cannot be submitted to a board.
5. Choose Connect @home_care_tips. The approved Pin cannot be sent to this board. Reconnect @driveway_ideas, then Simulate Pinterest post and Verify Pinterest receipt.
6. Choose Revoke Pinterest demo, reconnect and verify the same receipt.
7. Open Insights and choose Pinterest under Channel. Open the tracked link in the demo website, allow measurement and send one request. One lead appears for this channel.

## WordPress staging owner check

Follow [Send a live draft to WordPress staging](wordpress-staging.md). Expect one private draft with the approved title, text, links and photo, and no publish button in the app.

### WordPress isolation and recovery

Run pnpm wordpress:check for the disposable loopback test. The script creates and removes its own WordPress and MariaDB containers, including a local-only publication test. No owner credentials or external site are needed. Test mixed flags in tests/unit.test.ts, unavailable connection UI in tests/wordpress-mode.spec.ts and draft recovery in tests/wordpress.spec.ts. The unavailable connection case mocks the review API and never needs a real site.

## QA audit · 2026-12-27

See [regression commands and evidence](qa/REGRESSION-REPORT.md) and [manual walkthrough](qa/MANUAL-TESTING-GUIDE.md). Use a disposable local database for the scale fixture.

## Interface refresh check

Follow the click path in [the report](evidence/UI-Refresh/report.md). tests/shell.spec.ts covers the menu, the phone menu, Home counts, the unsaved-change question and wrong addresses. tests/layout.spec.ts and tests/access.spec.ts now include Settings and the Studio list.

In a second copy of the repository, set COMPOSE_PROJECT_NAME to a different name before pnpm test:e2e, pnpm restore:check or any docker compose command.

GitHub runs the browser tests in Linux. A failure that never shows on Windows can be looked for with a Linux browser against the local app:

```sh
docker run -d --name linux-browser --shm-size 1g -p 127.0.0.1:3999:3999 node:26.13.0-bookworm-slim \
  sh -c "npx -y playwright@1.66.1 install --with-deps --only-shell chromium && npx -y playwright@1.66.1 run-server --port 3999 --host 0.0.0.0"
PW_TEST_CONNECT_WS_ENDPOINT=ws://127.0.0.1:3999/ PW_TEST_CONNECT_EXPOSE_NETWORK='<loopback>' pnpm exec playwright test
docker rm -f linux-browser
```

Use the Playwright version of package.json. On Windows, first take `channel` out of the configuration in a private copy, because this container has no Chrome. Three tests read a downloaded file and cannot do so with a browser elsewhere: client-pilot, insights and outcomes. Run them with the local browser. Delete `apps/web/.next` before a build that adds a file Next.js looks for by name, such as instrumentation-client.ts. The old cache does not notice it.

## Demo data check

Run `pnpm demo:data` with the app running. Sign in with the owner from .local/demo-accounts.json. Harbor Wash shows two scheduled items, two in review, one returned, two simulated receipts, six leads and simulated search data. Quote requests shows two people who wait, Google reviews two people to ask, and Customer emails one draft. North Studio has two items for the owner to decide. Green Leaf Gardens starts empty.

## Production server check

tests/production.test.ts covers settings, keys, alerts, the public texts and the page policy. tests/server.test.ts covers deletion, invited sign-up, SMTP mail, the operator commands and the stored WordPress login with a real database. tests/site.spec.ts covers the connection screen, account deletion and script nonces in the browser, also of parts that load later. The first test of a real server follows step 5 of [the deployment guide](deployment.md).

## 2026-12-29 · Campaign assistant

[Assistant tests](qa/ENGINE.md) include 7 new unit cases, 3 service integration cases and one focused Chrome journey. Mailpit verification links must match the configured local origin, including the port.

## Sales, strategy and agency features

Owner click path: CMO desk → accept a recommendation with a task → Tasks → mark it as done → Decisions → record the result. Then Insights → Ad costs → import a file → Ad previews → approve and export. Then Client reports → create, publish and create a link → open the link in a private window → turn the link off and reload.

- tests/strategy.test.ts, tests/economics.test.ts, tests/sales.test.ts and tests/journeys.test.ts cover the rules without a database.
- CMO desk → Positioning → answer five questions → save → Budget → enter a cost → save → next month → start from last month’s plan → Quarter → answer one question → print. tests/marketing.test.ts, tests/marketing-plan.test.ts and tests/marketing.spec.ts cover this path.
- tests/office.test.ts covers roles, tenants, signed imports, approvals, links, the weekly brief, the model gate and the download with a real database.
- tests/cmo.spec.ts, tests/growth.spec.ts, tests/journeys.spec.ts and tests/sales.spec.ts cover the browser paths at 360, 768 and 1440 px with accessibility scans.
- `pnpm release:scale` measures a large workspace and proves its deletion. Run it on a disposable local database.

## Live connections

These tests use recorded answers. No request leaves the computer.

- tests/cms.test.ts drives a small copy of Shopify, Webflow, Ghost and Wix through draft, comparison, publication and refusal.
- tests/channels.test.ts covers sign-in, posting, renewal and failure of the five networks, the image address, the form digest and the connection report.
- tests/stripe.test.ts covers the keys, signatures, forms, page addresses, unusual orders of events and the three operator commands without a database.
- tests/payments.test.ts runs the real API and database against tests/stripe-server.ts, a small copy of Stripe on this computer: trial, first payment, renewal, refused card, change, refund, cancellation, deletion, forged, repeated and late messages.
- tests/polar.test.ts covers signatures, a subscription from first payment to refund, and late messages.
- tests/live.test.ts runs the API and the worker with live settings and a real database: isolation, sign-in, approval, sending, a lost answer, renewal, a paid plan and the form link.
- tests/live.spec.ts checks the Channels and Billing screens of a live server in the browser with an accessibility scan and at 320 px.

A first test with real accounts follows part চ of [the owner list](OWNER-CHECKLIST.md).

## Phone app and API documents

- tests/app-api.test.ts covers the token, the second step, devices, the sign-in through the website, roles and tenants, error codes, repeats, small answers, picture sizes and provider sign-ins with a real database and Redis.
- tests/push.test.ts covers quiet hours, retries, removed phones and the text of a message with recorded answers of Expo.
- tests/mobile.test.ts covers the client without a server: lost connections, repeated keys, unknown states, limits and its imports.
- tests/mobile.spec.ts runs the client against the running server and signs the phone out from the website.

**Documents against real answers.** Start a local server with `CONTRACT_LOG` set to a file. It compares every answer with the documented shape and writes names of fields, never values. Run the browser tests, then `pnpm api:export` and `node infra/contract-report.mjs <file>`. The report fails on a difference and lists routes that no test called. tests/office.test.ts and tests/live.test.ts add their own answers when the variable is set.

GitHub Actions runs the checks in two parts next to each other: `verify` without a browser, and `browser` in three shares with the document check. `pnpm verify` still runs everything on one computer.

Owner click path: sign in → Settings → Devices. Every browser and phone is listed and can be signed out.

## Workflow branches and mobile reliability

The local [release review](evidence/Release-Review/README.md) covers value branches, device retries, mobile edits and the QA migration. Use `pnpm api:export` after rebuilding the API. The index also identifies bearer authentication and optional replay. The comparison log only counts JSON contracts. Media formats and redirects are checked by tests/app-api.test.ts and tests/live.test.ts.

## Transactional email

- tests/smtp.test.ts covers the settings, the checks before a start, refused messages, the kinds of failure, the switch for real email, the website route and the rule that keeps mail code out of the website. It needs no server.
- tests/email.test.ts covers the endpoint with a real database and Mailpit: rights, missing fields, repeats, the limit, a server that is down and a server without encryption.
- tests/email.spec.ts sends through `/api/send-email` of the running website.
- tests/verification.test.ts covers the code for a new account: one use, wrong guesses, a second sign-up, a new code, the limit, an email that leaves without a local link, a mail server that is down and the closed routes. It also covers the reset email and the limits for an hour and a day. tests/verification.spec.ts goes the same way in a browser.

First test with SendPulse, after part ক of [the owner list](OWNER-CHECKLIST.md): sign in at the local website with an account from `EMAIL_API_USERS`, send to your own address and expect `"live": true`. Check sender, SPF and DKIM in the header of the received email.

## Pictures in the bucket

- tests/storage.test.ts covers the signature with examples from Amazon, the settings, retries, a changed file and messages without a login. tests/bucket.ts is a small copy of the storage on this computer.
- tests/pictures.test.ts covers tenants, unfinished uploads, an erased workspace, moving pictures both ways and the check of the owner, with a real database.
- tests/app-api.test.ts uploads as a phone, and tests/live.test.ts holds a scheduled post while the storage is away.
- tests/deploy-check.sh covers the copy of the pictures in the backup job.

To run the whole app with a bucket on this computer, start any S3 server at `http://127.0.0.1:PORT` with the region auto, make a bucket and set the five names in `.env`. Only local mode accepts such an address.

First test with R2, after part ক of [the owner list](OWNER-CHECKLIST.md): run `pnpm ops media-check`, upload a picture in Studio, send it for review and open it there. The file appears in the bucket under `media/`.

## Monthly plans

First test with a Stripe test key, after part খ of [the owner list](OWNER-CHECKLIST.md): open Billing in the first workspace of a new account, choose Solo and pay with card 4242 4242 4242 4242. Expect a trial with "Solo starts then for $49.00 each month". Press "Pay $49.00 and start solo today", then cancel under "Manage subscription". Refund the payment in the Dashboard of Stripe and expect "Read only".

One trial for each account: tests/trial.spec.ts walks from the first workspace to the refusal, the plan and a second workspace. tests/payments.test.ts checks a deleted workspace, a plan that was only chosen and two requests at the same moment. The helper `create` in tests/helpers.ts buys a sandbox plan whenever a browser test needs a second workspace.

Notices about the plan: tests/payments.test.ts moves the end of a trial and expects each notice once. tests/billing.spec.ts looks for the line on top of other pages, also for an editor. At Stripe, a [test clock](https://docs.stripe.com/billing/testing/test-clocks) moves a subscription through a month in minutes, and card 4000 0000 0000 0341 can be saved but fails at the payment.

## Unsaved text and short outages

- tests/unsaved.spec.ts types like a person: words during a save in Studio, a save that fails, planner edits before a change of campaign, a form during failed background checks, and a comment that goes out with a decision.
- tests/resilience.test.ts covers the largest content pack, the largest cost import, every read page without Redis in demo and live mode, and a verified website that does not answer. Names are answered by the test, so it needs no network.

## Landing page

- tests/landing.spec.ts approves the sample posts with the keyboard, changes an approved text, pauses the sample schedule, switches the eight screens, looks for cut-off parts at five widths, and opens the page with motion, with less motion and without 3D graphics.
- The same file types a business on the page and expects it in the form of the first workspace, moves the slider for the value of a job, compares every logo with the real one, and opens the picture for shared links.
- tests/home.test.ts checks the sentences made from the typed words, what the tab keeps and forgets, and that each channel has a logo.
- tests/preview.spec.ts checks the page and the Status page for accessibility at 360, 768 and 1440 px. tests/live.spec.ts checks the list of planned work.

By hand: open the home page, press Approve and watch the plane leave. Press "Ask for changes" on the next post. Scroll slowly through the four steps and change a word in the second one. Then repeat on a phone. Type a service and a city in the first step, follow "Start free for 7 days" and create an account with the local test inbox. The form of the first workspace is open and filled in.

New pictures of the first scene: open the page with "reduce motion", take a picture of the harbor without text at 1600 × 1000 and at 430 × 932, and save them as `harbor-wide.webp` and `harbor-tall.webp` in `apps/web/public`. `share.jpg` is the same scene at 1200 × 630 with the logo and the headline.

New pictures of the product: fill a private copy with `pnpm demo:data`, open each page at 1440 × 900 and at 390 × 560 with 1.5 pixels per point, and save them in `apps/web/public/screens` as `name.webp` and `name-phone.webp`. Show no real person, address or account.

## Quote requests, reviews and customer emails

| Part                  | Unit                                        | With a database              | Browser                      |
| --------------------- | ------------------------------------------- | ---------------------------- | ---------------------------- |
| Quote form and alerts | tests/leads.test.ts                         | tests/quotes.test.ts         | tests/quotes.spec.ts         |
| Monthly sources       | tests/customer-sources.test.ts              | tests/sources.test.ts        | tests/quotes.spec.ts         |
| Review requests       | tests/reputation.test.ts                    | tests/quotes.test.ts         | tests/quotes.spec.ts         |
| Photo to post         | tests/photo-post.test.ts                    | tests/photos.test.ts         | tests/photos.spec.ts         |
| Agency                | tests/waiting.test.ts                       | tests/care.test.ts           | tests/care.spec.ts           |
| Google profile        | tests/google-profile.test.ts, crawl.test.ts | tests/google-reviews.test.ts | tests/google-profile.spec.ts |
| Customer emails       | tests/customer-mail.test.ts                 | tests/news.test.ts           | tests/customer-mail.spec.ts  |

By hand, with the demo data and the local test inbox:

1. Open Quote requests, turn the form on and open its link in a private window. Send a request with a photo. Expect an alert and the request in the list.
2. Answer it, mark it as won with a value, then open Insights > Where customers came from.
3. Open Google reviews, save the link of a profile and ask the customer. Connect Google Business under Channels, then answer a sample review.
4. Open Photo to post, add two photos and choose two channels. Expect two drafts in Content Studio.
5. Under Automation, set the reminder and the second person. Under Client reports, add an address for the weekly email and press the stop link in the test inbox.
6. Open Customer emails, save the sender, mark one person, send a test and then the letter. Press "Stop these emails" in the test inbox and expect that person under "Stopped your emails".

## Records stay out of Git

Since 2027-01-02 `.gitignore` leaves out `docs/evidence`, the finished reports and raw results in `docs/qa`, and every picture under `docs`. Checks still write their records there, so links to them open only on the computer that made them. Keep a backup of that computer, because new records have no copy on GitHub. Do not add them with `git add -f`.

Older records are in the Git history. Switching to a branch from before that date and back removes the local copies. Get them back with `git restore --source=3983d84 --worktree -- docs/evidence docs/qa` and the pictures with `git restore --source=c91c939 --worktree -- 'docs/*.png' 'docs/*.webp'`. The first command also resets the guides in `docs/qa`.

## Follow-ups, CRM and weekly reports without the demo

- tests/live-automation.test.ts runs the whole way with a real database and a caught mailbox: form, confirmation, emails, the button of a mail program, removal, limits, attempts, and a receiver with its key.
- tests/webhook.test.ts covers private addresses, redirects, slow receivers and the one lookup of a name.
- tests/live.test.ts and tests/launch.test.ts cover the switches and what a server offers.

First test with real email, after parts ক and ঙ২ of [the owner list](OWNER-CHECKLIST.md): set up the sequence with your own addresses, send your own form and confirm. Then open the source of the second email. `DKIM=PASS` has to be there, and the list `h=` of the signature has to name `list-unsubscribe` and `list-unsubscribe-post`. Press "Unsubscribe" in Gmail and expect "Unsubscribed" in the contact list.
