# Defect log

- Setup during installation lacked Prisma CLI. Completed installation before generation and tested repeated migration and seed.
- Initial audit reported four dependency advisories. Changed BullMQ major and pinned patched tooling dependencies. Recheck with pnpm audit.
- Next's augmented ProcessEnv required NODE_ENV in test literals. Validation now accepts a string map and parses it with Zod. OpenAPI conversion targets 3.0.
- Browser keyboard test pressed Enter before Radix moved focus. Reproduced at 360 and 1440 px. Tests now assert both option focus transitions and trigger focus on return.
- Windows sandbox created Git metadata under a different user. Added only this repository as a Git safe directory for the owner account.
