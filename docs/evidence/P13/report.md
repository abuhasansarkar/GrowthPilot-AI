# P13 Instagram simulator - 2026-12-25

P12 owner acceptance at 577fbaf. Branch phase/p13 on Windows. The owner confirmed local-only scope while paid validation is pending. One adapter at a time. No live publication, OAuth consent, external delivery, secret changes or spend.

## Local PASS

Open [Workspaces](http://127.0.0.1:3000/workspace). In Studio attach a rights-cleared square test graphic, send for review, connect @studio_demo, select that destination and submit. After approval simulate a post and verify the receipt. See [walkthrough](../../testing.md#p13-owner-check) and [capability matrix](../../providers.md).

- The wrong connected handle returned 409. Reconnecting the approved handle allowed one tracked 1080 square JPEG with a persisted receipt. Replaying the request left a single post.
- Verification in another workspace returned 404. Revocation blocked verification until reconnect. The last quota slot race returned one 201 and one 409 with three posts stored in total.
- RLS migration replay checked owner, reviewer, nonmember and foreign workspace visibility on both tables. Invalid layout, caption, alt text, account and media integrity tests passed.
- [Mobile](instagram-360.png), [tablet](instagram-768.png) and [desktop](instagram-1440.png) passed automated axe and horizontal overflow checks.
- 76 unit and 46 integration tests in scoped reruns plus 19 Playwright tests. The Instagram browser case passed again with additional concurrency assertions. The initial duplicated Vitest counts are excluded. Production build, lint, strict TypeScript, dependency audit, smoke, Redis recovery and isolated restore passed. Local PostgreSQL, Redis and worker were healthy.
- Migration 0016 was applied locally. See [database rollback](../../database.md#p13-migration-0016_instagram_demo) and [ADR 0014](../../adr/0014-instagram.md).

## Remaining gate

Owner accepted Instagram locally on 2026-12-25. Meta publishing and account verification are BLOCKED. The two handles, rolling three-post limit and receipts belong to a private simulator. No provider quota or cost was inferred. There is no live permalink, scheduled Instagram send, reminder, remote deletion or analytics. Other P13 destinations remain queued. Hosted deployment and release gates from P12 remain closed.
