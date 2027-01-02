# Defect log

- Setup during installation lacked Prisma CLI. Completed installation before generation and tested repeated migration and seed.
- Initial audit reported four dependency advisories. Changed BullMQ major and pinned patched tooling dependencies. Recheck with pnpm audit.
- Next's augmented ProcessEnv required NODE_ENV in test literals. Validation now accepts a string map and parses it with Zod. OpenAPI conversion targets 3.0.
- Browser keyboard test pressed Enter before Radix moved focus. Reproduced at 360 and 1440 px. Tests now assert both option focus transitions and trigger focus on return.
- Windows sandbox created Git metadata under a different user. Added only this repository as a Git safe directory for the owner account.

## P01

- Browser automation submitted an MFA password before hydration. Only a randomly generated test password was involved. Switched forms to POST, withheld forms until hydration, restarted the test server and replaced the local preview log.
- Mobile sign-in hid the only h1. Moved heading semantics to the visible form title. Added axe assertions for each viewport.
- Immediate reload following selection could reuse the old workspace. Store the preference synchronously, then confirm membership and fetch only the selected profile.
- Local SMTP greeting intermittently timed out. Switched delivery to the Mailpit Send API. Rate-limited test sign-ins honor Retry-After without disabling throttling.

- Opening a password reset fragment in the same tab did not remount the sign-in screen. Handle hashchange as well as page load and assert the reset heading before submitting.

## P02

- A patched Cheerio selector chain crashed on a basic heading. Replaced it with direct parse5 traversal. The extractor tests cover headings, visible text and CTA links.
- Navigation labels duplicated an offer. Removed label inference while retaining link traversal for navigation-only pages. A regression checks both the 20-page limit and depth two.
- A hardcoded city in upload help appeared in a second workspace. The private API returned no shared facts. Replaced sample-specific help and kept the cross-workspace browser assertion.
- The mobile refresh label wrapped inside the action button. Prevented the button from shrinking.

Google configuration diagnostics now distinguish missing and malformed settings without reporting secrets. Verified preview reload in an isolated launcher fixture. The project .env had two blank Google fields during inspection.

P03 fixed fixture ordering and linked H1 text extraction. Regression coverage in tests/crawl.test.ts. A timeout cannot confirm a repair.

P04 evaluation reproduced a missed Override policy instruction. Extended the static page filter and added five hostile page regressions. Approval and tenant filtering remain mandatory. Removed an unused ESLint directive for a plugin absent from this repository.

P05 browser test initially matched both the application alert and the Next route announcer. Scoped the assertion to the main editor. Crop processing now extracts before enlarging to bound intermediate image dimensions.

P06 fixed a Playwright selector for the Category and Tag dropdowns by using their accessible combobox names. Staging limitations remain documented in providers.md. A crash during sending requires manual reconciliation.

P07 limitations: first 100 managed Pages only, interactive reconnect at expiry, and manual reconciliation after unknown outcomes. Provider verification remains blocked. Simulated Page IDs and receipts never count as live evidence.

P07 fixed a delivery that stayed in sending after an interruption and blocked the review, Studio saves and Page changes. The owner can release it after five minutes, then record what the Page shows. Nothing is resent automatically. Covered in tests/unit.test.ts and tests/identity.spec.ts. The policy pages wrongly said no social tokens were stored. Corrected, with a check in tests/preview.spec.ts. WordPress uncertain outcomes still need manual inspection and have no closing action.

P08: after moving a delivery the reschedule form kept the earlier date, so saving would have moved it back. Found in a screenshot and covered in tests/identity.spec.ts. A Facebook connection failure before posting was treated as unknown. It is now a safe retry.

P09: a batch kept showing the planned time after an item was moved. Found in a screenshot and covered in tests/agency.spec.ts. The restore check failed once local data passed the default 1 MiB output buffer of Node. The limit is now 512 MiB and the comparison is unchanged.

P10: comparisons and the weekly summary showed zero leads for days before website events were connected. They now show missing data. Covered in tests/measure.test.ts. Labels on Insights broke inside words at 360 and 768 px. Both were found in screenshots. The labels are covered at 360 px in tests/insights.spec.ts.

## P11 regression

Two P09 automation tests exhausted the shared trial by generating independent eight-item packs. Reproduced together. Reset only the generated fixture workspace's ledger before each scenario. All six automation tests and four billing tests passed together with the original cap and continuation assertions.

## P12

A delivery queue message for a removed workspace could fail owner lookup. The worker now records an orphan outcome and discards that message without contacting a provider. Other database errors propagate. The old readiness check could report healthy when the billing schema was missing. Readiness now probes the entitlement function and sequence column. The recovery drill separately validates the migration manifest.

Release blockers remain in the [support runbook](runbook.md) and [privacy review](privacy-review.md). Hosted staging, provider eligibility, managed recovery and complete erasure are open.

## P13 verification

Vitest also discovered a temporary P12 scan copy under .local. Removed the generated scan copy and restricted Vitest to the tests directory. Count only the reruns of 76 unit and 46 integration tests. The standalone Instagram browser rerun initially raced preview startup on port 3000. After API readiness it passed with the additional quota assertions.

P13 LinkedIn: the Calendar hint named only Instagram as unavailable for scheduling, although LinkedIn is refused too. Fixed and covered in tests/linkedin.spec.ts.

P13 browser pass: pages a role cannot open showed a raw Forbidden, and some stayed marked as loading. The planner had no way back and billing had no heading. Home listed three of five channels, and Studio mislabelled the Google Business character count. The tab icon was missing. Fixed and covered in tests/access.spec.ts. The automation reason text was also corrected, without its own test. The access test first measured a button during its colour transition. It now waits for transitions to finish and still checks contrast. Open: all pages share one tab title, and the calendar does not move to a newly scheduled month.

P13 Threads: with three browser groups and the integration tests running together, one measure test passed its five-second limit and the billing test met the sign-in rate limit. Both full groups passed when rerun with one browser group beside the integration tests. No test or limit was changed.

WordPress staging: a real WordPress stores an ampersand in a title or excerpt as an entity, so the app rejected a correct draft and blocked the item. Reproduced with pnpm wordpress:check and fixed. A connection that failed before anything was sent was treated as an unknown outcome. It now pauses and can be retried. A WordPress item with an uncertain or conflict result could not be cleared. The owner can now do so after checking WordPress, if no post was recorded. Covered in tests/unit.test.ts and tests/wordpress.spec.ts.

## WordPress review follow-up - 2026-12-26

- Reproduced a mixed configuration where both staging flags remained active with DEMO_ENABLED=true. The API now hides the external origin in demo mode and denies draft and publish requests even if both flags are true. A regression test covers both operations.
- An unconfigured workspace incorrectly displayed a simulated connection with a disabled action. Reproduced using a mocked owner queue with both options unavailable. Show review and HTML export guidance and omit credentials and connection controls in that state.
- The disposable WordPress helper had an unbounded local HTTP request and could log command text on failure. Requests now time out after 15 seconds and diagnostics omit raw command, stack and stderr.

## Post-login onboarding

Verified accounts previously had no New workspace button without MFA. Account age now controls the initial seven-day window in the dashboard, API, background delivery and site scan. Existing MFA cannot be overwritten from a pending Google challenge.

## QA audit · 2026-12-27

See [BUG-001 through BUG-009](qa/BUG-REPORT.md) for reproduction, fixes and retests. The [response review](evidence/Release-Review/README.md) covers the full API inventory.

## Interface refresh

- Dates near New Year took the year from UTC instead of the workspace. Regression in tests/screens.test.ts.
- Reduced motion set a very short transition on every element, so the menu appeared in stages. Motion is now off in that mode.
- Planner and Billing showed errors in the success style. They now use an alert.
- Empty pages skipped a heading level, and channel icons added their letter to form labels. The axe and label checks cover both.
- The Redis outage test calls docker compose with the project name in compose.yaml. In a second copy of the repository it can reach the containers of the first one. Set COMPOSE_PROJECT_NAME there. During this work it replaced the stopped growthpilot-redis-1 container. The container never started, its data files were unchanged, and its definition was restored.

## Second interface check - 2026-12-27

Found with realistic demo data, not by the earlier tests.

- Home offered items assigned to a client as "Ready for your review", although the owner cannot decide them. Covered in tests/shell.spec.ts.
- A delivered post still read Approved in the queue. Covered in tests/insights.spec.ts and tests/screens.test.ts.
- Notices, history and Insights used the browser time zone while the rest of the page used the workspace. A lead could appear on a different day in the text and in the chart.
- The simulated Facebook grant expired after one hour, which blocked every demo post planned for a later day.
- Planner goals, Studio titles and the role menu in Settings were cut off. Several labels showed raw dates or internal words.
- Running two browser groups at once reached the sign-in rate limit in tests/layout.spec.ts. It passed alone and now runs apart from the groups. No limit was changed.

## Two copies at different addresses - 2026-12-27

- An older copy in another folder held port 3000 while the current design ran on port 3300 for testing. The older copy had lost its database, so the same login failed there. The start command now refuses a used port. Regression in tests/release.test.ts.
- A scheduled post read Approved in the Approval queue, and a published post read Approved in the Client portal, because each page used only one of the two status records. Covered in tests/screens.test.ts and tests/agency.spec.ts.

## Handbook gap round - 2026-12-27

- "Post on Monday" was refused because the parser read the day as a channel name. Covered in tests/brief.test.ts.
- A command that names no channel set every post count to zero. It now keeps the counts in the brief.
- The overview and the planner said one credit covers one post. A plan uses one credit, and its drafts use one for each post. The texts now follow the ledger.
- Closed panels of the new bar were visible on top of the page, because a layout class overrode the browser default. Seen in a screenshot before release and covered in tests/tools.spec.ts.
- Three browser groups at once reached the sign-in limit. Two groups pass. No limit was changed.

## Production round - 2026-12-27

- APP_ENV=production could not start at all. Mail, sign-in and publishing were tied to local mode.
- Behind a proxy every visitor had the same address, so one person's failed sign-ins could have locked out everyone. The API now reads the address that its own proxy adds. Covered in tests/server.test.ts and checked on the running server with a forged header.
- A deletion request was only recorded and nothing was ever deleted. Covered in tests/server.test.ts.
- A stored token could not be read after its key changed. Covered in tests/production.test.ts.
- A database restart could end the API process, because the connection pool had no error listener. Checked by restarting the database under the running server.
- An uninvited person who signed up was told to check the inbox, although no mail is sent. The form now says that sign-up needs an invitation, without telling which addresses are invited.
- The new Data deletion page left out Facebook data, which Meta requires. Found by tests/preview.spec.ts.
- After a deploy the operator commands looked for an image name that did not exist, and a rollback printed the wrong version. Both were found on the test server.

- The year-boundary calendar test sometimes read a request that the page had already cancelled. The page loads once. The test now waits for the month of the workspace.

## 2026-12-29 · Campaign assistant

The new assistant initially skipped a heading level in Studio, let sticky save controls cover part of long previews, and omitted supporting paragraphs from short local previews. Fixed and retested with the focused Chrome journey. The mail helper now validates the configured loopback origin instead of assuming port 3000.

## Follow-up regression checks

A two-paragraph preview could stay at 224 characters after a request to shorten it. A failing test reproduced the issue. The shortened preview now keeps the hook and trims supporting copy to the first sentence where possible. The creative preview is tied to the selected crop so a previous render cannot be attached while the new one loads. Browser image assertions explicitly use image elements. Rejected brand facts in QA are unlocked to match the database constraint.

## Publishing reliability

Reproduced three failures. WordPress access loss after write acceptance was classified as paused, an older Studio version could release a dependent link, and an early queue entry could dispatch before its due time. Added regression tests and fixed the read-back classification, matching revision in database and worker, and due-time recheck. Added negative tests for mismatched receipt identity and stale replies. Mobile review found a misleading workspace time label and a partially visible third post. The calendar now identifies campaign time and shows all three rows before scrolling longer selections.

## Workspace and weekly eligibility

Addressed clipped phone search text, empty tiles above the first action, drawer scroll lock across resize and a reproduced keyboard conflict where Ctrl+K opened Search over the phone menu. Added coverage for invalid time zones, invalid paths, unsaved input and an exhausted monthly cap at campaign rollover.

## Conditional weekly drafts

Weekly drafts previously had no optional hold for overloaded reviewers, unresolved changes or paused publishing. Conditions are evaluated under the workspace lock, including manual requests. Tests cover repeated claims, resumed drafting, no credit consumption during holds, and ignoring corrections on another campaign.

## Local quote email follow-up

A duplicate worker claim could mark an in-flight confirmation as uncertain. Reproduced with concurrent requests and fixed by consuming the lease before the mailbox call. The automated contrast scan also caught an unreadable pause button. Applied explicit text color and enabled focus on the selected phone preview.

An email preference link opened in the same tab could retain the previous action. The page now updates on fragment changes. The CRM stage control clipped longer labels on narrow screens. A 320px browser check now measures the available text width and checks horizontal overflow.

A delayed mailbox receipt reproduced an early second due time. The worker had counted the first send's processing time as part of the wait. A slow adapter test now requires the entire interval after acknowledgement. The Mailpit browser test checks message timestamps, duplicates and the original subject after a sequence edit.

## Custom webhook and private reports

The test receiver exercises a refused delivery followed by acceptance with the original event ID. Integration coverage checks that a superseded stage and duplicate claims do not replay an older update, and that a withdrawal still reaches the receiver during a contact sync pause. The weekly report test covers double claims, paused jobs and cross-workspace reads.

## Inbox automation and launch preparation

The first inbox build exposed two brand icons unavailable in the installed icon library. Replaced them with supported camera and conversation icons. The webhook replay fixture initially changed the channel name instead of the message. The corrected test isolates content changes and checks distinct responses for a bad signature and a conflicting replay.

## Production rehearsal

Fixed one-shot backup hangs, skipped backup on stopped existing volumes, early image promotion, missing erasure ledger fallback, missed notification retries and synthetic delivery alarms left by integration tests. [Rehearsal](evidence/Production/launch-rehearsal.md).

## Supervised client rehearsal

The pilot page initially failed the web build because the shared request import was missing. Restored it and passed rebuild and browser verification. A five-write race showed one accepted revision and four conflicts under the existing workspace lock.

## Local release review

The existing export omitted newer automation records. A new private owner archive returned 404 before implementation. The offline browser case initially had no connection notice. A full browser pass also reproduced duplicate in-progress guidance in Approvals. The active status now appears once and an overdue delivery has separate guidance. The migration rehearsal previously stopped at 0022 and now discovers later upgrades. [Test evidence](qa/LOCAL-AUDIT.md).

## B2B and B2C performance

The general launch checklist accepted open signup, so a separate pilot check now flags open registration. The first performance test omitted part of the deductions in its expected amount. Exact arithmetic confirms $1,950.25. The first accessibility scan also detected an invalid definition list. Moving detail text inside each definition fixed it at all three capture widths.

## Sales CRM

The initial performance comparison used its reload counter before declaration. Moved initialization before the effect and recompiled. Sales draft forms now remount when switching markets or discarding edits. Added a browser assertion that a discarded business name never appears as a consumer. Stage controls are tested by their accessible combobox names.

## CMO desk, economics and client reports

- Sales CRM showed campaign ids instead of names. `campaignTitle` now builds the name from the saved plan. Covered in tests/economics.test.ts and tests/office.test.ts.
- A budget suggestion for a B2C ad counted B2B sales of the same campaign and advised a higher budget. Sales now count only in the market of the ad cost, and the rest is shown separately. Covered in tests/office.test.ts.
- The first sales and strategy download contained the account id inside a stored ad approval. The export test found it before any release. The contract now removes it.
- The workflow builder had buttons whose spoken name did not contain the visible text, and the results table of a test could not be scrolled with the keyboard. Both were found by the accessibility scan and fixed.
- A saved form left its message on the next tab of the CMO desk. Changing the tab now clears it. The browser test also typed into the form of the previous tab and now waits for the new heading first.
- The Search Console flag test failed when the shell had APP_ENV=local, because it assumed no value. It now sets the value itself and also checks that a local copy stays closed. The code was correct. Covered in tests/production.test.ts.

## Live connections

- `pnpm audit` failed in GitHub Actions because of minimatch 11.0.23 (GHSA-p9q2-3w37-w9wr), a development dependency of the linter. An override pins 11.0.25 and the audit is clean.
- A failed sign-in at a network stored its reason, but the Channels view never showed it. The queue now carries the reason. Covered in tests/live.test.ts and tests/live.spec.ts.
- The LinkedIn card named content admins, but only pages of super admins are found. The text now says so.
- The client portal, the calendar filter, the plan and the insights filter knew only some channels or showed the internal name of the website channel. They now use the same list and names.
- New unit tests compared error texts with a pattern inside `toMatchObject`. That check passes for any text in the installed Vitest version. They now use `expect.stringMatching`. No older test had this mistake.
- After a plan ended the workspace became read-only, which also refused the payment that would reopen it and the removal of a channel. Both now stay open to the owner. Covered in tests/live.test.ts.
- A refund of an older invoice closed the month that the customer had already paid. Only a refund of the current month closes it now, and such a refund stays closed when an older one follows. Found by reading the code before any real payment. Covered in tests/polar.test.ts.
- `pnpm verify` failed in GitHub Actions at the type check. next-env.d.ts, which declares the style modules, exists only after a build, and a clean checkout has none. apps/web/types.d.ts now declares them. Reproduced in a clean copy with 11 errors, then none.

## Workflow and retention review

Reproduced four issues in workflow enrollment, paused customer suppression, membership changes and purchase history. Provider test cleanup now closes only the simulated Threads delivery created by the test, preventing spurious monitoring alerts. Regression tests and the 0037 transaction guards are documented in [the review](evidence/Workflow-Review/README.md).

## API for the phone app

- The document check found one wrong document in 3,398 real answers: the picture ID of a WordPress article is 0 without a picture, and the document asked for a positive number. Corrected in packages/contracts/publishing-responses.ts.
- The same check found incomplete rows in test fixtures, which the documents rightly refused. tests/helpers.ts now writes complete ones.
- After too many sign-ins the API always named 60 seconds, although the sign-in service knew the real time. It now passes that time on. Found when a browser test met the limit. Covered in tests/app-api.test.ts.

## Workflow branches and mobile reliability

- The phone transport used the latest token after a network interruption. Reproduced a retry across account changes and a late 401 clearing a newer session. Both now have regression tests.
- A repeated write could expose the prior response after a new sign-in or a role change. The encrypted response now records a scope, and a changed scope receives a refresh instruction. The action is not repeated.
- Fixed duplicate header declarations for CRM and Brand Hub. The phone can send the required quoted fact revision. Reusing a key for a new revision now returns a mismatch. Stale revisions return 412.
- A local follow-up test assumed the first dispatcher query always returned a job. The fixture now waits up to two seconds for the expected contact and keeps the immediate no-job assertions after opt-out and uncertain delivery.
- See the [local evidence](evidence/Release-Review/README.md).

## Transactional email

- Nodemailer looked up the mail server itself and failed when one DNS answer was lost. Reproduced with 6 failures in 32 lookups of smtp-pulse.com, and with 2 failures in 9 emails to a local server. The connection now uses the lookup of the system: 60 of 60 emails arrived. Covered in tests/smtp.test.ts.
- The first name of the unit test, mail.test.ts, also matched email.test.ts, because Vitest compares parts of a name. The unit suite then touched the database. The file is now smtp.test.ts.
- Tests that act like a live server took the mail login from `.env` and tried to connect with it. Reproduced with a false login that led nowhere, 2 of 13 tests failed. vitest.config.mts now empties the mail settings. Covered in tests/email.test.ts.
- The SendPulse API key fits by name into `EMAIL_API_USERS`, and was filled in there. The checks before a release now name such a value and a sender at a free mail service. Covered in tests/smtp.test.ts.

## Verification email

- The owner signed up and found no email. SendPulse had accepted it ("250 OK: message queued"), and the app had logged no error. What SendPulse or Gmail did afterwards is visible under SMTP > Sending history only. The defects below were found on the way and fixed. Covered in tests/verification.test.ts and tests/verification.spec.ts.
- The link in the email led to 127.0.0.1, so it could not be opened on a phone. The email now has a code, and no link when it leaves a local computer.
- A second sign-up with the same unconfirmed address sent nothing, while the page said "Check your inbox". It now sends a new code and says that the first password still counts.
- The page had no way to ask for another email. There is a button now, with a pause of 30 seconds.
- When the mail server refused the login or did not answer, the page still said "Check your inbox". It now says that no email can be sent.
- The log had no trace of an accepted email. It now has the time and the message ID, without the address and the code.

## Pictures in the bucket

- Studio blamed the file when the server had a problem: an upload during an outage said "Use a static PNG, JPEG or WebP". Reproduced by stopping a storage server during an upload. Studio now shows the reason of the server. Covered in tests/instagram.spec.ts.
- `media-check --clean` stopped when somebody had put a file with another name into the bucket. Reproduced with media/logo.png. Such a file is now reported and stays. Covered in tests/pictures.test.ts.

## Monthly plans

- The API document asked for a sign-in and offered an Idempotency-Key at the new address for Stripe messages. The list of public receivers knew only addresses that end in /webhook. Covered in tests/integration.test.ts.
- The first test for late answers passed although the protection was taken out. It held back the wrong one of two answers. It now fails without the protection.
- The test for erased workspaces gave one round of the cleanup a second and failed while three test groups ran together. It now waits up to 20 seconds for the same result.

## Whole product check, 2026-12-31

Nine defects, each reproduced first. Every new test failed on the old code. [Evidence](evidence/Bug-Check/README.md).

- Studio lost words while somebody kept writing. The autosave locked the form, so the text box lost its focus and the keys went nowhere. A save now runs in the background and never changes the text, the cursor or the place of the box. Covered in tests/unsaved.spec.ts.
- A comment typed before "Request changes" or "Reject" was dropped, in the client portal and in Approvals. The phone API stored such a text where no screen showed it. The text now goes out with the decision as a comment, and Approvals shows the comments of a closed item too. The delivery check no longer asks to resolve a comment on a closed item, where nobody can. Covered in tests/unsaved.spec.ts and tests/app-api.test.ts.
- A content pack above 100 KB could not be saved (413), although every text was within its own limit. The same happened to a cost import with 300 long campaign names. The API now takes 1 MB, and the refusal says what to do. Covered in tests/resilience.test.ts.
- Without Redis, Channels, Facebook, Search Console and in live mode Approvals answered 500. They only look for a passing notice there, so they now open without it. Writes are still refused. Covered in tests/resilience.test.ts.
- A half filled form disappeared when somebody came back to the tab and one background check failed. The shell and Brand Hub now keep the page on a fault that passes. A lost access still clears it. Covered in tests/unsaved.spec.ts.
- The planner dropped unsaved edits without a question: another campaign in the list, Duplicate, Undo, Cancel, and every way out of a new brief. It now asks once. Covered in tests/unsaved.spec.ts.
- A password reset said "check your inbox" when the mail server accepted nothing, and the log named no reason. It now works like the verification email. Covered in tests/verification.test.ts and tests/verification.spec.ts.
- One failed connection or one server error removed the verification of a website. Only a clear answer without a proof does that now. Covered in tests/crawl.test.ts and tests/resilience.test.ts.
- Three verification emails a minute without another limit made up to 180 an hour to one person. Now it is 3 a minute, 6 an hour and 15 a day. Reset emails count on their own, 3 a minute and 6 an hour. Covered in tests/verification.test.ts.

Two tests in tests/verification.spec.ts could meet the sign-in limit of 3 in 10 seconds, depending on the test before them. They now wait for their turn, and the limit is unchanged.

## Customers, not only posts, 2027-01-01

Found while the new parts were built and tested. None of them was ever on the preview.

- Stop links in emails were signed with `SESSION_SECRET`. The worker on the production server does not get this secret, so weekly client emails would have failed there. Each person now has a random value in the database. Covered in tests/care.test.ts and tests/news.test.ts.
- A letter to many people ran into the hourly limit of the mail service. Each person was tried three times within seconds and then counted as failed, and sign-in emails would have been refused too. There is now a limit for each hour and a growing wait. Covered in tests/news.test.ts.
- "harbor.example" as the address of a button ended in an error instead of a hint. Covered in tests/customer-mail.test.ts.
- "Take off" in Customer emails had a different name for screen readers. Covered by the accessibility check in tests/customer-mail.spec.ts.
- A hint under a field in Customer emails stayed after the field was corrected. Covered in tests/customer-mail.spec.ts.
- The list of reviews and the workspace export contained `reminded_at` and `escalated_at`, which the API document does not name. A client that checks answers against the document could refuse them. Covered in tests/care.test.ts.
- The monthly cost test in tests/office.test.ts failed on the first day of a month and stopped the checks on GitHub. The product was right, and the test now follows the date.

## Look and wording check, 2027-01-01

Every page was opened as owner, editor and client at 1440, 1024, 768 and 390 px, first on the preview and then with fresh demo data. Nothing crashed and no page scrolled sideways. These small defects were found and fixed.

- The new pages made the menu longer than the screen. Billing, Settings and Sign out were out of sight even at 1080 px, and the open page was sometimes not visible in the menu. The foot of the menu now stays in place, and the menu scrolls to the open page. Covered in tests/layout.spec.ts.
- The search offered the Inbox on servers where this page does not exist.
- The text of a dropdown ran over its arrow on every page, because a general rule won over the padding of `select`.
- The website preview in Content Studio had no space at its edge, and cards in the Inbox touched each other.
- Dates had three forms: `2026-12-29`, `29 Dec` and `Dec 29`. Sales, costs, tasks, reports, the CMO desk and Insights now write them alike. Time zones are written as places.
- The same thing had two names. The channel is "Website" everywhere now, and the card in Insights is "Website leads", because "Quote requests" is a page of its own. The planner understands "two website articles" and "publish to my website". Covered in tests/brief.test.ts.
- Settings listed every device that ever signed in. It now shows five, this device first. Covered in tests/identity.spec.ts. The activity log moved to the wide column.
- Empty halves in Automation and Client reports, a clipped contact field and an icon that was not centered.
- One line on the landing page was not readable on a phone. The Status page named internal parts.
- British words in a product for the US, and missing accents in the Spanish texts.
- Screen readers heard the week buttons on Home in another order than the eye sees them.
- `pnpm demo:data` had nothing for the newest pages. Harbor Wash now has quote requests, jobs, a review link and a draft letter.

## Subscription, email and every function, 2027-01-01

A new customer was played from the trial to the payment, the failed card, the end and the return, against a copy of Stripe on this computer. Then every button of the workspace was pressed, and the small functions of each page were used by hand. [Evidence](evidence/Subscription-Check/README.md).

**The plan**

- Nobody was told that a trial ends or that a payment failed, except on the Billing page. The owner now gets a notice and an email two days before the end, at a failed payment and at the end, each one once. Every page shows a line on top. Covered in tests/payments.test.ts and tests/billing.spec.ts.
- Stripe takes the first payment about an hour after a trial. In that hour the workspace was read-only for a customer who had chosen a plan. A plan that renews now stays open for one more hour. Covered in tests/stripe.test.ts.
- Workflows, weekly emails and customer emails stopped at the end of a plan with "Workspace is read-only" or without a word. They now say that the plan has ended and what to do. Covered in tests/office.test.ts.
- Billing named days in UTC, said nothing about a cancelled plan, did not say where the invoices for the bookkeeping are, and led customers to an internal page for questions. Covered in tests/live.spec.ts.

**Email**

- Codes, password links, invitations and notices were bare text. They now have a large code or a button, with the same words and the real address below it. An invitation names the person who sent it, the workspace and the role. A name with a web address in it is left out, because anybody can name a workspace. Covered in tests/system-mail.test.ts.
- Emails to customers showed the business name twice when it was also the first line of the address. Covered in tests/system-mail.test.ts.

**Other pages**

- Quote requests: "Undo" was refused after "Won" or "Not won" on a request that was still waiting. Covered in tests/quotes.test.ts and tests/quotes.spec.ts.
- Sales counted "0 paid opportunitys", and the monthly figures showed "-$0.00".
- The planner showed raw JSON under "Source and checks before launch".
- The workflow builder wrote "between 09:00 and 18:00" and the calendar "10:00", where the rest of the product uses 9:00 AM. Covered in tests/screens.test.ts.

## Home page, 2027-01-01

Found while the page was rebuilt for [decision 0054](adr/0054-landing-funnel.md).

- Channels showed a letter on a colored square instead of their logo, also inside the app. Covered in tests/home.test.ts and tests/landing.spec.ts.
- In the 3D scene the pole of a sign stood in front of the logo.
- The dark ground behind the headline ended with a hard edge while scrolling, and on phones of 320 px it ended above the last lines of text.
- The functions for winning customers stood in a single question at the end of the page.
- While the slider for the value of a job was built, its label named the result instead of the slider. Found by the new test before it was released.
- The scripts of the 3D scene load after the page, and their tags had no nonce. Every browser still ran them, because the page policy trusts what a trusted script adds, so visitors saw nothing wrong. tests/site.spec.ts noticed it only when it looked during that short moment: never on Windows, in 2 of 12 loads in a Linux browser, and in the GitHub run of commit 0c5e086. The same could have happened since the first 3D scene. apps/web/instrumentation-client.ts now gives webpack the nonce. The test notes every script tag at the moment it is added, and failed each time before the fix.

## Live follow-ups - 2027-01-01

- Follow-ups, CRM, weekly reports and the inbox answered 404 on a server without the demo mode, while the website and the phone app still linked to them. The first three now work there, and links to the rest are hidden. Covered in tests/live-automation.test.ts.
- Found during this work: the unsubscribe button was refused (400) when a mail program sent it as `multipart/form-data`, which RFC 8058 prefers. Both forms are accepted now. Covered in tests/live-automation.test.ts, which failed first.
- Found during this work: the second page of contacts could skip people who joined in the same millisecond. Pages now continue after a contact, not after a time.
- Found during this work: when the mail server took the confirmation email but its answer got lost, the person could not confirm (409), and the address stayed for good. The click now counts, because it proves that the email arrived. Covered in tests/live-automation.test.ts, which failed first.
- Found during this work: an address without a yes also stayed when the owner had stopped the emails or the switch was off, against the privacy review. The hourly cleanup now forgets every unconfirmed address after a day. Covered in tests/live-automation.test.ts, which failed first.
- Found during this work: the weekly report page told every customer "Counts include local test activity only". That was true while the page only worked in the demo. The sentence now only explains how the totals count. Covered in tests/reports.spec.ts.
- tests/office.test.ts "lists two agencies apart" failed on the first day of every month, because yesterday belongs to the month before. The expected amount now follows the date. The product was right.

## One folder, 2027-01-02

Found while the work of the second folder was merged and the product ran with `APP_ENV=production`.

- Email follow-up, CRM webhook and Weekly reports still answered 404 on a real server. Their pages asked for the local mode, and the earlier check had run in it. The pages now ask the API what the server offers. Covered in tests/offered.test.ts.
- The home page never named emails to past customers on a real server, because `CUSTOMER_MAIL_LIVE` did not reach the website. Covered in tests/offered.test.ts.
- A new settings file from `setup.sh` did not name `CUSTOMER_MAIL_LIVE`, `CUSTOMER_MAIL_HOURLY`, `FOLLOWUP_LIVE`, `CRM_LIVE`, `MARKETING_AI_LIVE` and `OUTBOUND_CANARY`. Covered in tests/offered.test.ts.
- The Workflow builder had no link on a real server, although the home page names it. Solved by the merge.
- Two tests in tests/payments.test.ts failed between 21:00 and 07:00 UTC, because emails wait for the end of the quiet hours. The product was right, and the tests now have no quiet hours.

## Full tester round, 2027-01-02

Found with 8,454 broken requests to the API, a press on every button and a walk through every page.

- Text with a zero character or half an emoji, as it comes from PDF files, gave a server error in the Brand Hub, ideas, strategy, inbox, search and workspace names. It is now cleaned and saved. Covered in tests/input.test.ts and tests/app-api.test.ts.
- Impossible dates in Economics and Insights, and revision numbers beyond the range of the database, gave a server error. They now answer 400 and name the field. Covered in both files.
- A request for a workspace that is gone gave a server error in the workflow builder. It is now 404. Covered in tests/app-api.test.ts.
- Content Studio did not open at all when a campaign held a start date that no calendar has. New campaigns no longer accept such a date. Covered in tests/input.test.ts.
- Nobody reached the page of an email link when they had to sign in first. They landed on the workspace list. Covered in tests/return.spec.ts and tests/google.test.ts.
- A sign-in that ended while somebody wrote a form led away from the page, and the text was lost. Covered in tests/return.spec.ts.
- robots.txt, sitemap.xml, the manifest and favicon.ico answered 404, and a shared link of the preview pointed to localhost for its picture. The website in compose.production.yaml did not know its own address either. Covered in tests/offered.test.ts, which failed first.

## Reliability round, 2027-01-02

Found with a load of 40 people who open eight requests each, on five database connections as on a server with two processors.

- 709 of 2,896 answers were server errors. Requests of one business waited for each other and held a database connection while they waited. The earlier load test only asked for the public demo, so it could not show this. Covered in tests/app-api.test.ts and infra/load.mjs.
- Billing failed when it was opened for the first time in two tabs at once, because both added the same row. Covered in tests/app-api.test.ts, which failed first.
- One business with a slow CRM or mail server held up the automatic work of every other business. Covered in tests/lanes.test.ts.
- A full disk and automatic work that stands still gave no alert. Covered in tests/lanes.test.ts and tests/app-api.test.ts.
- GitHub's check of commit 25f9c19 failed in tests/return.spec.ts. The test pressed "Sign in" more often than the limit allows and did not wait. The test now signs in like the others.
- The same test then found a defect that the last round had fixed only in part. The page reads by itself every minute and when somebody comes back to the tab. When the sign-in had ended, that read led to the sign-in page, and a half written text was lost. A page where somebody has typed now stays and says so. Covered in tests/return.spec.ts.

## CMO round, 2027-01-02

- The CMO desk did not know about quote requests, Google reviews or customer emails. Somebody could wait three days for an answer while the desk asked for more posts. Covered in tests/strategy.test.ts and tests/marketing-plan.test.ts.
- The advice "Start counting website leads" sent a business without a form to the signing key of its own website. It now leads to the quote form, which counts by itself. Covered in tests/strategy.test.ts.
- The new Quarter page took 4.1 seconds with 4,000 quote requests, close to the 5 seconds after which a transaction ends. It worked out the month of each request again and again. The database counts them now, and the page takes 0.8 seconds on the same computer. `pnpm release:scale` measures the budget and the quarter from now on.
- The new desk was twice as slow as the old one, because it read the two months one after the other with about ten queries each. It reads both at once now and is close to the old time.
- GitHub's check of commit 7596166 failed in tests/app-api.test.ts. The test sent a change and a read at the same moment and expected the read first. The database lets whoever waits longest go first, so the read stood behind the change there. The product is right, because a busy business could never save otherwise. The test now sends them in a fixed order. It failed on this computer too when the change was made to arrive first.
