# Ad costs, ad previews, client reports and portfolio • local evidence

Date: 2026-12-30. Click path: Insights → Ad costs → Ad previews, then Client reports, then Portfolio. All data is fictional. Guides: [ad costs](../../qa/AD-COSTS.md), [client reports](../../qa/CLIENT-REPORTS.md). Decisions: [0036](../../adr/0036-economics.md), [0037](../../adr/0037-client-reports.md). Migrations `0034_economics` and `0035_client_reports`

| Scenario           | Expected and observed locally                                                                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Import             | Two rows added $15.50. The same file added nothing. A corrected day showed $10.50 → $12.00 before saving. Changed rows under an old signature were refused.                                              |
| No double counting | The page compared imported costs with the monthly figure and never added them. One lead with two clicks counted as one in all three credit models.                                                       |
| Market             | A B2B ad cost with a $9 B2B sale and a $5,000 B2C sale of the same campaign counted $9 and listed the $5,000 separately. Before the fix it advised a higher budget.                                      |
| Ad preview         | Limits, repeated headlines and claims without an approved fact blocked saving. Changing a brand fact ended the approval. The approved preview downloaded as ad-preview.json.                             |
| Report             | A draft was invisible to a reviewer. The published copy held no cost, margin, customer name or internal title. Demo data was labelled.                                                                   |
| Link               | The saved row held no token. A wrong token, another workspace, an expired link, a revoked link and a withdrawn report all returned the same "not found". Request 61 and 62 within a minute were refused. |
| Two agencies       | Each owner saw only the own workspaces in the portfolio. A rival owner could not read or revoke a link.                                                                                                  |
| Download           | sales-strategy.json contained the listed fields only, no link digest and no account id. Other roles were refused.                                                                                        |

Screens at 1440, 768 and 360 px, each with an accessibility and overflow check: [ad costs](ad-costs-1440.png), [phone](ad-costs-360.png) · [ad preview](ad-preview-1440.png) · [client reports](client-report-1440.png) · [shared report](shared-report-1440.png), [phone](shared-report-360.png) · [portfolio](portfolio-1440.png)

Regression results are in [the CMO desk record](../CMO/README.md#regression-and-hardening).

Not covered: a real export file from Google, Meta or LinkedIn, a live ad account, and a legal review of shared reports.
