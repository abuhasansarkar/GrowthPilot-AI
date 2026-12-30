# 0026 · Conditional weekly draft rules

## Decision

Owners may configure three independent skip conditions on weekly drafts. A rule skips one occurrence when **any** enabled condition matches. Prior rules have all three turned off. Monthly caps, approval, source checks and the existing schedule remain in effect.

- The reviewer threshold compares the number of pending reviews assigned to that membership across this workspace with an inclusive limit of 1–100. An empty limit disables it. This is a check before the run, not a cap on the number of drafts in a run.
- Requested changes count only in the rule’s current campaign. Another campaign cannot halt this one.
- The publishing pause follows the workspace delivery control. It does not change the rule’s active or paused state.

Preview, condition checks and execution use the same workspace-scoped evaluator. Neither browser counts nor preview decisions are accepted in a write. All changes require owner access. Edits require the current revision, retain the next occurrence and do not resume a paused rule. Revoked rules cannot be edited. History identifies the skipped occurrence, reports every matching reason, and records zero drafts. The worker rechecks manual requests as well as weekly ones under the workspace lock. It schedules the next weekly evaluation without creating content, consuming credits, rolling the campaign forward or triggering a new delivery.

## Migration and rollback

Apply [0024_rule_conditions](../../packages/db/migrations/0024_rule_conditions/migration.sql) and regenerate Prisma before starting the updated API and worker. This additive migration preserves workspace row security. The three columns are optional or default to false. To roll back safely, pause affected rules first. The previous worker ignores conditions. Restore matching web, API and worker versions and keep the columns and history. Only resume those rules once an owner confirms the desired behavior.

## Limits

The condition check is a snapshot. It does not guarantee credits, availability or future review state. Only a new rule preview estimates dates and counts. Rules never decide an approval or send marketing messages. Tracking consent alone is not a mailing opt-in.
