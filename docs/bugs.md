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
