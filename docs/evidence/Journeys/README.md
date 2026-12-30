# Workflow builder • local checks

Click path: sign in → owned workspace → Automation → Workflow builder. [Guide](../../qa/JOURNEYS.md) · [Decision and rules](../../adr/0034-journeys.md) · Migration `0032_journeys`

| Scenario         | Expected and observed locally                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B2B task         | The dry run listed the matching opportunity and saved nothing. After activation the worker created one task. The owner approved and completed it.              |
| B2C purchase     | Only paid orders with a positive balance entered. A second task for the same customer waited seven days. A task outside 09:00–18:00 moved to the next morning. |
| Stop conditions  | A full refund, Do not contact and a removed profile cancelled open tasks. A changed owner paused the workflow.                                                 |
| Roles            | An editor saw and finished the assigned task without any customer data. Reviewer and viewer were refused, and another owner got "not found".                   |
| Without the demo | The code no longer asks for the local demo switch, because it creates internal tasks only. The checks themselves ran with the switch on.                       |
| Accessibility    | The first scan found step buttons whose spoken name missed the visible text. After the fix no violation at 360, 768 and 1440 px.                               |

[Desktop](journeys-builder-1440.png) · [Tablet](journeys-builder-768.png) · [Phone](journeys-builder-360.png)

Tests: tests/journeys.test.ts, tests/office.test.ts and tests/journeys.spec.ts. No message was sent and no provider was contacted.
