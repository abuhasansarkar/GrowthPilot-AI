# P03 SEO audit - 2026-12-25

Branch phase/p03 after P02 acceptance e9f9365. Local Windows, Chrome, PostgreSQL, Redis, BullMQ. [Workspace](http://127.0.0.1:3000/workspace) requires an owner account. Register at [Account](http://127.0.0.1:3000/account), verify using [Mailpit](http://127.0.0.1:58025), enroll MFA and create a workspace. Follow the [demo steps](../../testing.md#p03-owner-check).

## Expected fixture and diagnostics

- Root / and /driveways share Harbor Wash. Root includes /wash.jpg without alt and /line.png with empty alt. /rates returns 404. /quote has intentional noindex. Sitemap found. Expect exactly four findings.
- A failed request should appear as unknown. Check Page status & sitemap for HTTP results or failure reasons. Compare packages/providers/website.ts fixture markup with normalized paths in packages/providers/crawl.ts and rules in packages/providers/seo.ts. The demo repair applies only to that scan.
- Simulated demo only. Live verification blocked pending a controlled HTTPS domain with ownership file. No deployment or production changes.

## Change and rollback

Changes cover API hub, worker scan, web brand screen/styles/SEO, shared contracts, crawler, website reader, rules, DB source persistence and Prisma schema, migration checker, CI evidence paths, crawl and browser tests and guides. Apply 0005_seo with pnpm migrate and pnpm generate before build. To revert, stop services, run the previous application from e9f9365 with its generated client and retain the additive columns. For a full database reversal use a verified pre-migration backup in a separate database and reconcile subsequent writes first.

## Observed

Exact four findings matched. Ignore survived repair. History shows two resolved, one open image and one ignored noindex. Timeout regression retained unknown status. A labeled competitor reference persisted without changing seven brand facts. Cross-workspace dismissal returned 404 and stale version returned 412. Mobile, tablet and desktop had no horizontal overflow or detected axe violations. [360](seo-360.png) / [768](seo-768.png) / [1440](seo-1440.png).

Initial test failures were fixture traversal order and an ambiguous competitor text locator. The referring link now follows existing navigation. The browser checks the saved reference separately from its input. Both corrected scenarios passed.

Local PASS. 24 unit, 15 integration and 14 browser tests passed across verification runs. Lint, strict type checking, production build, migration replay, audit, Redis recovery, backup restore and preview smoke passed. Remote CI was not run.

Owner accepted P03 locally.
