# P06 review and WordPress - 2026-12-25

Local Windows and Chrome on phase/p06 after P05 acceptance at 9419604. [Workspace](http://127.0.0.1:3000/workspace). Register an owner at [Account](http://127.0.0.1:3000/account), verify via [Mailpit](http://127.0.0.1:58025), enroll MFA and use the P02-P05 Harbor Wash fixture. [Owner checks](../../testing.md#p06-owner-check).

## Gates

WordPress is simulated. Live staging BLOCKED pending designated HTTPS origin, workspace binding, dedicated credentials and explicit write authorization. No external drafts, live publish, remote rollback, paid action or remote CI run. [Provider limits](../../providers.md#p06-wordpress-staging).

## Migration and rollback

Run pnpm migrate and pnpm generate before building. Disposable replay through 0009 tested reviewer visibility, access removal and previous tenant guards. 0008 adds reviews and 0009 adds invalidation triggers and scoped media reads. Stop services and reconcile sending states before rollback. Revert application and generated client to 9419604 with additive schema retained. For full schema rollback use a verified pre-migration backup restored separately and reconcile later content and review activity. Never delete remote posts or restore remote revisions automatically.

Changes cover apps/api/reviews.ts and module registration, web workspace and Studio entry points, review queue, contracts/review.ts, providers/wordpress.ts, Prisma schema and migrations, launcher, env template, migration/restore scripts, CI evidence and tests, README and documentation.

## Observations

The owner submitted the exact article, replied in a thread and resolved it before approval. A simulated draft opened with the intended heading. Export downloaded an HTML file. Duplicate draft request returned 409. Publish retained the draft ID. The second workspace had no reviews. Request changes, reject and revoke succeeded. New Studio save superseded the remaining unpublished approval while published history persisted. Chrome detected no axe violations or horizontal overflow at [360](review-360.png), [768](review-768.png) and [1440](review-1440.png) pixels.

Provider unit fixtures confirmed blocked slugs, paused credentials, remote changes, Elementor conflict, media/alt mapping, status-only publish, HTML escaping and one creation attempt on timeout. Tests exercised simulated responses. WordPress itself and the public permalink were not verified.

Local PASS. pnpm verify passed formatting, ESLint, TypeScript, 43 unit, 15 integration, production build, 14 browser tests, Redis recovery and isolated database restore including reviews. Dependency audit reported no known vulnerabilities.

Owner accepted P06 locally.
