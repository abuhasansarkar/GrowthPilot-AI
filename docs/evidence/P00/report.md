# P00 evidence · 2026-12-25

Local Windows checkout on phase/p00, foundation snapshot. Node 26.13.0, pnpm 10.34.10, Docker Desktop engine 29.9.3, Compose 5.7.0, Chrome. No external service spend.

| Check                     | Observed result                                                                                     | Gate       |
| ------------------------- | --------------------------------------------------------------------------------------------------- | ---------- |
| Bootstrap and repeat seed | 0001_foundation applied, repeat inserted zero. Both names still present after Compose restart.      | PASS       |
| pnpm verify               | Prettier, ESLint, tsc, server compilation, Next build and restore comparison completed with exit 0. | PASS       |
| Vitest                    | 6 unit and 7 integration passed including RLS, denied flags, Nest and actual Redis.                 | PASS       |
| Playwright                | 6 passed including separate worker, 3 browser sizes with axe, smoke and outage recovery.            | PASS       |
| Redis outage              | Two degraded rows, Tampa still visible after reload, four healthy rows on recovery.                 | PASS       |
| Development smoke         | Home 200, both profiles and API alive, database, Redis and worker healthy.                          | PASS       |
| pnpm audit                | No known vulnerabilities reported.                                                                  | PASS       |
| Live WordPress and Meta   | No staging account, test Page or app authorization. No writes attempted.                            | BLOCKED    |
| GitHub Actions            | Workflow prepared, no remote run or release.                                                        | UNVERIFIED |

Open http://127.0.0.1:3000 without signing in. Inspect Tampa and /quote. Select North Studio from the top right. Check Europe/London with no Tampa or CTA. Return to Harbor Wash and refresh status. All publishing destinations should say preview only.

[Mobile](360.png) · [Tablet](768.png) · [Desktop](1440.png) · [Redis stopped](degraded.png)

Changed areas include root workspace and toolchain configs, apps/{api,web,worker}, packages/{contracts,db,providers,ui,evals}, infra, tests, .github/workflows and docs. Original handbook retained. See [migration and rollback](../../database.md), [fixes](../../bugs.md) and [live dependencies](../../providers.md). Owner accepted local P00 on 2026-12-25.
