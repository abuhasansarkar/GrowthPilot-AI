# WordPress local draft verification - 2026-12-26

Pinterest local acceptance at 93b15b8. Branch phase/wordpress-staging on Windows. The owner requested local-only verification and fixes. Draft and publication checks used isolated fixtures. No external site, credential changes or spend.

See the [local checks](../../testing.md#wordpress-isolation-and-recovery) and [ADR 0019](../../adr/0019-wordpress-staging.md).

## Real WordPress in temporary containers

pnpm wordpress:check, WordPress 7.2, an Author account with an Application Password.

| Expected                             | Actual                                          | Gate |
| ------------------------------------ | ----------------------------------------------- | ---- |
| Private draft with the approved text | Saved as a draft. A signed-out visitor got 401  | PASS |
| No second draft with the same slug   | Refused                                         | PASS |
| Photo with alternative text          | Uploaded and attached                           | PASS |
| Edit made in WordPress               | Detected and not overwritten                    | PASS |
| Publishing the reviewed draft        | Same post ID. Tested only in the temporary site | PASS |
| Administrator or reader account      | Refused                                         | PASS |
| Revoked password                     | Refused before writing                          | PASS |

The first run failed on an ampersand in the title and excerpt. The adapter was corrected and the check repeated.

## Staging mode without a site

The app ran once with DEMO_ENABLED=false, drafts allowed and a staging address that does not exist.

| Expected                 | Actual                                        | Gate |
| ------------------------ | --------------------------------------------- | ---- |
| Clear connection message | The staging domain has no public IPv4 address | PASS |
| No draft before approval | 403                                           | PASS |
| Failure before sending   | Paused and can be retried                     | PASS |
| Publishing off           | 403, with a note to publish in WordPress      | PASS |
| Password not kept        | Not found in the review data or the app log   | PASS |

Screens: [draft only](wordpress-draft-only-1440.png) and [recovery](wordpress-recovery-1440.png), also at 768 and 360 px, with no detected axe violations or horizontal overflow.

## Tests

Local PASS. The full pnpm verify run passed 99 unit, 46 integration and 26 browser tests. After fixing the unconfigured workspace UI, a fresh production build passed both WordPress browser tests, including one new case. Total across runs is 172 distinct tests. The separate 7 WordPress container checks passed again after hardening diagnostics. Production build, strict TypeScript, lint, formatting, migration replay 0001 to 0020, Redis recovery and isolated restore passed. pnpm audit reported no known vulnerabilities.

### Reproductions and fixes

With demo mode and staging flags both enabled, stagingBlock initially returned no warning. It now refuses external operations and the owner queue omits the external site. A browser fixture with both connection options disabled originally displayed an incorrect simulator message. It now shows HTML export guidance without credential fields. The final targeted run checked [360 px](wordpress-unconfigured-360.png), [768 px](wordpress-unconfigured-768.png) and [1440 px](wordpress-unconfigured-1440.png) for overflow and axe findings. The local recovery drill also confirmed failed boot rejection, stale migration detection and unchanged queue and approval checksums after rollback.

## Gates

- Local: PASS.
- External staging is outside the approved local-only scope. No live draft was attempted.
- Live publishing: not authorized.

## Limits

- The container check does not cover HTTPS, public DNS, security plugins, page builders or a real host.
- Verifying and scanning a real public website has not been tried yet.

## Rollback

No migration. Return to 93b15b8. That version allows publishing whenever WP_STAGING_WRITES is true, so set it to false first.
