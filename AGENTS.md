# GrowthPilot engineering workflow

Read AI-Marketing-SaaS.md completely before changing the project. Inspect Git, preserve unrelated work and use a phase branch. Follow the handbook as the master specification. Speak Bangla with English technical terms to the owner.

- RUN Pnn implements only the authorized phase after the prior phase passed and was accepted. Start at P00. Pin dependencies and use strict TypeScript. Complete functional slices across web, API, authorization, persistence, worker, error handling, telemetry and tests where applicable. No inactive buttons or invented evidence.
- TEST Pnn boots local infrastructure, migrates and seeds two businesses, runs regression, browser, failure and accessibility checks. Record counts, URLs, click path, screenshots, migration, rollback, expected and actual results in docs/evidence/Pnn. Report local and live gates separately.
- FIX Pnn reproduces, adds a failing test, fixes the cause and repeats relevant and full suites. Try up to three distinct remedies before reporting blockers. Never weaken tests. Continue independent work.
- Keep docs/status.md, docs/providers.md, docs/adr, bugs, changelog and related guides current after each task. Verify provider documentation, date, scopes, pricing and limitations before adapters. Use deterministic local fixtures only behind explicit flags. Production rejects fakes.
- Never request secrets in chat, spend money, delete user data, publish, deploy or change live systems without specific owner authorization. Use secret stores. ACCEPT Pnn records owner approval only after required checks pass. Local approval never authorizes live release. Stop at each phase boundary.
