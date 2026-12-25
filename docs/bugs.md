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
