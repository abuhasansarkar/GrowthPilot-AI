# 0025 · Workspace navigation and weekly eligibility

## Decision

The existing workspace shell owns navigation, route authorization and the unsaved-edit prompt. The browser keeps the compact sidebar setting per user. A narrow viewport always uses the phone menu. While it is open, the main area is inert. Escape restores focus to the toggle, and a desktop resize releases the scroll lock. Decorative motion follows the device preference.

The overview uses existing role-scoped responses. It derives setup, urgent actions and upcoming deliveries from those responses. Calendar dates in the seven-day selector are in the workspace time zone. A link to a particular item uses its saved local date, which is how Calendar groups items.

## Rule preview

An owner sends the existing weekly fields with `action: "rule_preview"` to the workspace automation endpoint. Validation, ownership, reviewer membership, active campaign checks, duplicate prevention and the next weekly instant are shared with rule creation. Preview returns before any rule creation or queue activity. The shared draft window excludes the run date, includes the next seven days, ignores reviewed slots and respects the remaining monthly cap. When there is no capacity the worker skips new packs and campaign rollover.

This is a current-plan estimate. It cannot promise future credits, source validity, access or a particular extension of the campaign. The worker checks those at execution. The preview cannot approve, schedule, send or persist a rule. Creating a rule requires its own action. No change to the database schema, permissions or provider configuration.

## Rollback

Restore the previous web, contracts, API and worker versions together. The sidebar preference can remain unused. Existing rule history and created workspaces remain intact. No data migration is necessary.
