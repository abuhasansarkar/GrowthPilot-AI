# Workflow builder guide

Open Automation → Workflow builder as the workspace owner. Use fictional customers.

1. Choose a template. B2B: lead routing, proposal reminder. B2C: onboarding, repeat purchase, reactivation.
2. Select each step to edit the minimum value, buyer filter, wait, assignee, approval and instruction. Consumer templates always need approval.
3. In Condition, optionally choose Add branch. Enter up to three increasing thresholds above the minimum with distinct instructions. For a $500 minimum and branches at $850 and $1,500, a $900 deal gets the $850 task. The same rule uses net order value after refunds for B2C. A change to another branch cancels the old pending task. Review cancelled tasks before creating a replacement.
4. Select Dry run. The list shows who is eligible, who waits and why somebody is left out. Nothing is saved.
5. Save, then activate. The worker checks existing and new CRM records. Run checks now repeats the check.
6. Approve a task under Activity. The assignee finds it under Tasks → My workflow tasks.
7. Pause to hold open tasks. To change an enrolled workflow, duplicate it.

A full refund makes an order ineligible. Do not contact and profile removal cancel unfinished tasks even during a pause. Consumer reviews open between 09:00 and 18:00 workspace time with at least seven days between them. An earlier paid order counts toward repeat purchases even after it was returned.

When an editor loses access, affected workflows pause and pending assignments are cancelled. Completed items stay in the activity history. Choose a current teammate on a duplicate before enabling a replacement. Only put generic instructions in the assignment.

These workflows create internal tasks. No action grants permission to email a customer. See the [review and screenshots](../evidence/Workflow-Review/README.md).

Rollback: pause all workflows before returning to an older build. Keep the tables of `0032_journeys`.
