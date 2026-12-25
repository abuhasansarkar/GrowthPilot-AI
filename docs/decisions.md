# Decisions

- [0001 Local stack and isolation](adr/0001-local.md)
- Node 26.13.0, pnpm 10.34.10, Prisma 6 on PostgreSQL 17 and Redis 7.4. Lockfile is authoritative. BullMQ 6 removes an affected cron-parser dependency. Prisma tooling uses patched overrides for effect, deepmerge-ts and semver. Reassess at upgrade.
- P00 builds a candidate archive on manual GitHub Actions dispatch. Deployment stays disabled pending a staging account, reviewed image and owner authorization.
