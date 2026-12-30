# 0034 • Workflow builder and internal tasks

A workflow has five fixed steps: trigger, condition, wait, assignment and approval. Triggers read Sales CRM only. B2B offers lead routing and proposal reminders. B2C offers onboarding, repeat purchase and reactivation. A workflow never sends a message. Its result is a task for an owner or editor, so it needs no marketing consent and no provider.

`candidates()` decides eligibility from stages, payments, refunds, the buyer filter and the do-not-contact flag. The dry run and the worker use the same function. The worker checks again when it releases a task, and the API checks again when somebody approves or completes it. A returned order, an opt-out or a removed profile therefore cancels an open task.

Consumer tasks respect quiet hours from 18:00 to 09:00 in the workspace timezone and leave seven days between two tasks for one customer. One sale enters a workflow once, enforced by a unique key. An enrolled workflow cannot be edited. Duplicate it instead. A workspace holds up to 50 workflows. A changed owner or a missing assignee pauses the workflow and cancels its open tasks.

**Changed on 2026-12-30.** The local-demo gate is gone, because nothing in this feature leaves the workspace. The plan still limits writes. `packages/contracts/journeys.ts` holds the response contracts and the API documents them.

Migration `0032_journeys` adds two owner-only tables. An editor receives the instruction, due date and trigger of assigned tasks through `GET /journeys/mine`, never the customer record.
