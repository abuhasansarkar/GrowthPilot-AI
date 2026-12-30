# Workflow builder guide

Open Automation → Workflow builder as the workspace owner. Use fictional customers.

1. Choose a template. B2B: lead routing, proposal reminder. B2C: onboarding, repeat purchase, reactivation.
2. Select each step to edit the minimum value, buyer filter, wait, assignee, approval and instruction. Consumer templates always need approval.
3. Select Dry run. The list shows who is eligible, who waits and why somebody is left out. Nothing is saved.
4. Save, then activate. The worker checks existing and new CRM records. Run checks now repeats the check.
5. Approve a task under Activity. The assignee finds it under Tasks → My workflow tasks.
6. Pause to hold open tasks. To change an enrolled workflow, duplicate it.

Expected safeguards: an order that is refunded in full cancels its open task. Do not contact removes the customer from every workflow. A second consumer task waits seven days. A task never opens between 18:00 and 09:00 workspace time.

Rollback: pause all workflows before returning to an older build. Keep the tables of `0032_journeys`.
