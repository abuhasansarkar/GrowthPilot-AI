# P00 QA

Run `pnpm run setup`, then `pnpm verify` with local app ports free. The latter runs Prettier, ESLint, strict tsc, Vitest, Supertest, server and Next production builds, Playwright with Chrome or Chromium, axe, smoke and restore verification. The Playwright server runs the compiled output. Run `pnpm test`, `pnpm test:integration` or `pnpm test:e2e` separately for diagnosis. Rebuild before a standalone E2E run.

The suite verifies fail-closed feature flags, strict contracts, both fixtures, denied cross-workspace reads, runtime privileges, Redis jobs, an independent worker, browser/API communication, keyboard focus, overflow and accessibility at 360, 768 and 1440 px. The outage test stops only Compose Redis and brings it back in a finally block. To recover manually use `docker compose up -d --wait` and check /ready. Inspect `docker compose ps` and `pnpm exec prisma migrate status --schema packages/db/schema.prisma` on failure.

For a manual check open the home page, switch to North Studio with Enter, End, Enter and verify Europe/London and empty business fields. Return to Harbor Wash. Use Refresh status. Open the privacy, disconnect and deletion pages. No provider authorization is expected. Screenshots are in docs/evidence/P00.
