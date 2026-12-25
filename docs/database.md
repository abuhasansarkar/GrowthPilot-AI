# PostgreSQL and Redis

Compose exposes PostgreSQL 17 on 55432 and Redis 7.4 on 56379, both on 127.0.0.1. Retain .env privately alongside local volumes. Changing a bootstrap password alone will not rotate an initialized cluster.

1. infra/init.sql creates gp_runtime with no superuser or bypass privilege. gp_admin is the local bootstrap and migration role.
2. `pnpm migrate` deploys 0001_foundation. workspaces has a UUID workspace_id, locale, timezone, optional profile fields, timestamps and revision. FORCE RLS compares the row key to a transaction-local setting. Runtime receives SELECT only. The server chooses fixture IDs from an allowlist. The setting alone does not authenticate a user.
3. `pnpm seed:demo` only inserts missing IDs on the local demo database. Harbor Wash has Tampa, Driveway cleaning and /quote. North Studio has London time and no inherited facts.
4. `pnpm restore:check` dumps the local DB into memory, restores into a random temporary database, compares full workspace rows and removes only that temporary database. This is a small local rehearsal.

Rollback by stopping app processes and preserving volumes with docker compose stop. P00 has no predecessor. Keep the schema in place and restore a reviewed backup to a separate database before any switch. Never drop a shared schema or delete volumes as a rollback.

## P01 migration 0002_identity

Better Auth uses user, account, session, verification and twoFactor tables. The migration adds organizations, memberships, invitations and access_events, plus a nullable organization_id on workspaces for compatibility with public P00 rows. The app role cannot access private profiles without an actor matching a membership. Protect DB backups as sensitive authentication data.

Deploy with pnpm migrate after backing up the database. Keep SESSION_SECRET stable and private. For rollback stop application processes, keep all database volumes and restore a reviewed pre-P01 snapshot into an isolated database for P00 commit 931150d. Do not drop identity tables or overwrite the only copy of account data.

Migration 0003_google_identity adds session.google_mfa_verified, false by default. A PostgreSQL trigger discards access, refresh and ID tokens and expiry fields on Google account inserts and updates. Use pnpm migrate, preserve existing sessions and leave additive changes in place if reverting the application. Disable Google access first before rolling back to code without the MFA gate.
