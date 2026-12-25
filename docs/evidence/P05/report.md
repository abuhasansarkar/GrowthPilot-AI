# P05 Content Studio and graphics - 2026-12-25

Local Windows checkout on phase/p05 following accepted P04 at 1044669. Open [Workspace](http://127.0.0.1:3000/workspace) using an owner account created at [Account](http://127.0.0.1:3000/account), verify through [Mailpit](http://127.0.0.1:58025) and enroll MFA. [Manual walkthrough](../../testing.md#p05-owner-check).

## Scope

Local template generation, simulated Harbor Wash website, real PostgreSQL, Redis and Chrome. No paid model calls, live domain, publishing, third-party storage or remote CI. English/Spanish transformation is template-based, with human review required. The lexical validator blocks tested false claims but cannot guarantee truth. The graphic test uses an artificial color swatch.

## Files and recovery

API module and studio controller, workspace plan and studio routes, studio contracts, graphics provider, Prisma schema and 0007_studio, package manifests, migration and restore scripts, CI evidence paths, unit/browser suites, README and guides. Run pnpm install --frozen-lockfile, pnpm migrate and pnpm generate before building. Disposable migration replay passed. Stop services before reverting to 1044669 with its own client. Retain the additive tables and campaign key. For a full schema reversal use a verified pre-migration backup in a separate database and reconcile newer drafts and media before cutover.

## Observed owner flow

One WordPress article with outline and four distinct social captions shared the approved CTA. Both demo preview routes returned HTTP 200. The editor flagged a fictional discount, saved a correction as version 2 and retained it after reload. Stale revision returned 409 and another workspace returned 404. The regeneration preview preserved manual text. Compare and restore recovered the original as version 3. Missing rights returned 400. Wide and square PNG previews measured 1200 and 1080 pixels across. Attachment created version 4. Sharp rejected SVG in the unit suite. Logo and focal crop produced a 1080 by 1080 PNG. No detected axe violations or horizontal overflow at [360](studio-360.png), [768](studio-768.png) or [1440](studio-1440.png) pixels.

Local PASS. pnpm verify passed formatting, lint, strict type checking, 38 unit, 15 integration, production builds, 14 browser tests, Redis outage recovery and database restore including revision rows and image checksums. Dependency audit reported no known vulnerabilities.

Owner accepted P05 locally.
