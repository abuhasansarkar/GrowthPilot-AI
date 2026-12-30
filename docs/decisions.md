# Decisions

- [0001 Local stack and isolation](adr/0001-local.md)
- Node 26.13.0, pnpm 10.34.10, Prisma 6 on PostgreSQL 17 and Redis 7.4. Lockfile is authoritative. BullMQ 6 removes an affected cron-parser dependency. Prisma tooling uses patched overrides for effect, deepmerge-ts and semver. Reassess at upgrade.
- P00 builds a candidate archive on manual GitHub Actions dispatch. Deployment stays disabled pending a staging account, reviewed image and owner authorization.

- [0002 Identity, RLS, MFA and billing boundaries](adr/0002-identity.md)

- Google is an optional sign-in method only. Automatic linking by matching email is disabled. Existing password users keep their original login. Google-only users enroll MFA without a password and use an authenticator code for ownership transfer. A per-session gate protects Google users with MFA before workspace access.

- [0003 Website control and fact review](adr/0003-brand-hub.md) records the verification method, parser choice and review policy.

P03 uses a per-site versioned audit snapshot. See [ADR 0004](adr/0004-seo.md).

P04 separates optional model extraction from authoritative compilation. See [ADR 0005](adr/0005-planner.md).

P05 uses immutable campaign versions and local rendering. See [ADR 0006](adr/0006-studio.md).

P06 binds approval to a single version and destination. See [ADR 0007](adr/0007-reviews.md).

P07 permits a single Facebook Page connection per workspace. See [ADR 0008](adr/0008-social.md).

P08 uses a PostgreSQL outbox with leases and never resends an unknown result. See [ADR 0009](adr/0009-calendar.md).

P09 rules create drafts only, and a batch never replaces the reviewer. See [ADR 0010](adr/0010-agency.md).

P10 puts UTM inside the approved snapshot and never guesses a source. See [ADR 0011](adr/0011-insights.md).

## P11

[ADR 0012](adr/0012-billing.md) records local plan assumptions, signed reconciliation, cost alerts and the merchant verification gate.

## P12

[ADR 0013](adr/0013-release.md) keeps the hosted release gated. Local API rollback and fixture performance are separate from a hosted canary or managed database recovery.

## P13

[ADR 0014](adr/0014-instagram.md) records the owner's local-only constraint, the first channel and the simulator quota.

## P13 LinkedIn

[ADR 0015](adr/0015-linkedin.md) records the local-only scope, per-author limits, legacy campaign handling and separation of the two simulator stores.

## P13 Google Business Profile

[ADR 0016](adr/0016-google-business.md) records the location binding, the button link, the simulator limits and what a live adapter still needs.

## P13 Threads

[ADR 0017](adr/0017-threads.md) records the link in the text, the character count, the simulator limits and what a live adapter still needs.

## P13 Pinterest

[ADR 0018](adr/0018-pinterest.md) records the board binding, the tall image, the separate link, the simulator limits and what a live adapter still needs.

## WordPress staging

[ADR 0019](adr/0019-wordpress-staging.md) records separate permission for drafts and publishing, the check against a real WordPress and what stays manual.

### WordPress mode isolation

Demo mode takes priority over a staging origin or retained write flags. In a workspace without either mode, review and HTML export are available. External connectivity is outside the local test scope.

## Owner onboarding update

The seven-day grace period supersedes the creation rule in ADR 0002. Use the persisted registration time for the API, scans and owner jobs. Existing MFA challenges, verification, tenant permissions, plan limits and ownership transfer checks remain in place. Render the enrollment URI locally with qrcode.react.
