# Sales CRM owner guide

Open [local sign-in](http://127.0.0.1:3100/account), select an owned workspace and choose Insights → Sales CRM. Use example data only.

1. Select B2B. Enter a company name, decision makers and optional review date. Create an opportunity with an opaque reference, amount, opening date and optional source campaign. Move through Qualified and Proposal to Won, or mark Lost. Select a reason for the final decision.
2. Select B2C. Create a profile and order. Confirm it as Ordered before recording payments. Mark Fulfilled and then Returned when applicable. Record refunds separately. Refund the remaining balance before cancellation. A repeat buyer has payments on at least two distinct orders, including orders subsequently refunded.
3. Record positive USD payments and refunds using unique transaction codes. Use dates from confirmation through today. Entries are permanent. A second submission with the same details adds nothing. Check the activity list and export both markets as JSON for review. Keep exports private.
4. For batch entry choose Import. Use a JSON array of 1–100 rows up to 64 KB. Amounts are integer cents. Choose payment or refund. Review the workspace-wide preview and confirm within five minutes. Example for an existing order A1

```json
[
  {
    "sale": "A1",
    "ref": "P1",
    "kind": "payment",
    "day": "2026-01-10",
    "amount": 2500,
    "currency": "USD"
  }
]
```

5. The month controls transaction totals and campaign breakdown. Lifetime figures, pipeline and reviews cover all dates. Select Marketing performance and the same market and month. Compare, use recorded totals and save to replace gross sales, refunds and new customers. Review affected months again after backdated changes. Spending and funnel data stay manual.
6. An address is optional. Saving one never grants permission to send. Do not contact clears internal reminders and withdraws matching follow-ups in the workspace. Remove details clears CRM identity and sale titles. Separate subscriptions and external copies are outside this action.

No payment processor, live sync or outbound delivery is required. Only USD is accepted. Plan capacity tests before using large workspaces because the current owner view loads all sales activity.

## Do new customers come back?

Open this section above the profile list. It groups customers by the month of their first payment and shows how many paid for a second order within 90 days, their net sales so far and the average for each customer. Several payments for one order count once. While the 90 days are still running for somebody, the row says "so far" and shows no percentage.
