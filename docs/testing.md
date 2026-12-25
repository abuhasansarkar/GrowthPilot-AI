# P00 QA

Run `pnpm run setup`, then `pnpm verify` with local app ports free. The latter runs Prettier, ESLint, strict tsc, Vitest, Supertest, server and Next production builds, Playwright with Chrome or Chromium, axe, smoke and restore verification. The Playwright server runs the compiled output. Run `pnpm test`, `pnpm test:integration` or `pnpm test:e2e` separately for diagnosis. Rebuild before a standalone E2E run.

The suite verifies fail-closed feature flags, strict contracts, both fixtures, denied cross-workspace reads, runtime privileges, Redis jobs, an independent worker, browser/API communication, keyboard focus, overflow and accessibility at 360, 768 and 1440 px. The outage test stops only Compose Redis and brings it back in a finally block. To recover manually use `docker compose up -d --wait` and check /ready. Inspect `docker compose ps` and `pnpm exec prisma migrate status --schema packages/db/schema.prisma` on failure.

For a manual check open the home page, switch to North Studio with Enter, End, Enter and verify Europe/London and empty business fields. Return to Harbor Wash. Use Refresh status. Open the privacy, disconnect and deletion pages. No provider authorization is expected. Screenshots are in docs/evidence/P00.

## P01 manual recipe

1. Open http://127.0.0.1:3000/account and create a fictional test account. Use the local test inbox at http://127.0.0.1:58025 to verify. Use the same browser session for the account flow.
2. Sign in, set up a time-based authenticator and save recovery codes privately. Enter the current code. Create Harbor Wash and North Studio. Select Harbor Wash and refresh.
3. Invite an editor only to Harbor Wash. In a separate browser profile register that email and verify it. Open the invite link there and accept. Confirm North Studio is missing. If verification opened another tab, reopen the invitation after login.
4. Change the role and remove access as owner. Refresh the editor's page. For transfer, the recipient must enable MFA first. The former owner becomes an editor. Use Account security to revoke other sessions.
5. Sign out, request a password reset, use the local reset link and sign in with the new password.

Tests create randomly named local accounts and fixtures. No owner login or default password is seeded. Browser tests use the same TOTP library with per-test secrets. Never save recovery codes, QR keys or real secrets as evidence.

Run node infra/migration-check.mjs against local Compose to replay P00 with an existing brand in a disposable database, apply P01, and verify the last owner cannot be deleted directly. The script drops only its random test database.

## Google OAuth

Use pnpm test:integration for the local provider boundary tests. The Google code exchange and profile are simulated in Vitest. Browser tests intercept the provider redirect for cancellation. No live credentials are needed for these tests. After configuring a test OAuth client, open /account > Continue with Google. Verify a new Google account reaches /workspace, enroll MFA, sign out, repeat sign-in and confirm a code is required. Check cancel returns to the email form and an existing password identity cannot be auto-linked. Keep secrets and callback URLs containing codes out of evidence.
