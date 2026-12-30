# GrowthPilot QA · 26 December 2026

Baseline 93b15b8 with local WordPress and owner onboarding edits. Run in phase/qa-audit with a fresh Compose project, synthetic Harbor Wash and North Studio, generated test identities and Mailpit. No external writes, provider sign-in, real payment or production data.

QA-00 inventories pages, controls, API handlers, workers and database. QA-01 verifies pinned tooling, schema, build and boot. QA-02–16 use the shipped Vitest and browser fixtures for identity, workspace, content, approvals, automation, billing and analytics. QA-17–22 cover layout, accessibility, API contracts, isolation, measurements and recovery. QA-23–25 compare complete scenarios, reproduce defects and repeat affected suites. QA-26–27 evaluate live gates independently and publish sanitized evidence.

Statuses follow the audit brief. A source match only proves discovery. Require assertions on rendered, persisted or provider state before PASS. A simulated receipt never clears a live gate. Preserve existing tests, stop on any nonlocal configuration and keep all private logs outside reports.
