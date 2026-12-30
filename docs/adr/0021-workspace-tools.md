# 0021 - Command bar, ideas and activity log

The owner asked on 2026-12-27 for a full check of the plan and for every missing part to be built, similar in use to GetMarketing.team and Buffer. Both stay references for structure only. No code, text or image was copied.

## Decision

- One bar holds search, commands, credits and notices. A command opens the planner with the text filled in. It never compiles, sends or spends a credit by itself.
- Counts for the bar and Home come from one read route. It returns only what the role may read, and row policies apply underneath.
- Ideas is a table of its own. The notes inside a Studio version stay where they are, because they belong to that version.
- Posting days belong to the campaign brief. Older briefs keep Tuesday and Thursday, so no saved plan changes.
- The DNS record is checked only when the ownership file fails. Either proof has to stay in place, because each scan checks again.
- The activity log is readable only by the owner. Runtime still cannot change or delete an entry.
- The Content-Security-Policy covers framing, forms, plugins and the base address. It does not limit scripts yet, because Next.js needs a nonce for each request.

## Differences from the handbook

- Cursor pagination is used for the activity log only. Other lists have fixed limits and filter in the browser.
- Only the public pages use text keys.
- A revision and unique keys prevent a repeated change. There is no Idempotency-Key header.
