# 0032 • Separate operating figures from subscription billing

The owner records one snapshot per workspace, calendar month and business model. The default month follows the workspace time zone. Calendar receipts can include refunds from earlier periods. The cohort funnel tracks distinct leads or sessions entering in the selected month. Do not treat these counts as a reconciliation with realized revenue. Marketing spend per new customer excludes sales overhead. Contribution subtracts direct costs and marketing spend from net sales. No ROI or attribution is inferred.

Migration 0030_monthly_outcomes uses an owner-only row policy and a composite primary key. The API also checks membership and the existing entitlement policy. A scoped transaction, unique insert and conditional revision update reject racing edits. Changes write an audit event without financial totals. Workspace erasure cascades. An owner export contains the saved snapshot and stage names, in USD cents. Historical edits replace the previous version for that month. A revision number is not a financial audit ledger.

Rollback to the prior application build and keep this additive table intact. Verify the isolated backup before any future schema removal. Applying the matching build again restores the view. No provider activation or live migration was performed.
