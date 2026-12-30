# Ad costs and ad previews guide

Open Insights → Ad costs as the workspace owner.

1. In the ad platform export a daily report with Day, Campaign and Cost in USD. Impressions and Clicks are optional.
2. Choose the file, platform, market and campaign, then select Check file. Read the new, unchanged and corrected rows.
3. Confirm within five minutes. Importing the same file again adds nothing. To undo a day, import it again with a cost of 0.
4. Compare spend, leads and recorded sales. Sales count only in the market of the ad cost.
5. Under Compare with monthly spend look for a difference. Open monthly figures and choose Use imported spend to copy the amount. The two numbers are never added.
6. Open Ad previews. Choose a format, write the texts and set a daily budget. Red messages block saving. Notes point to text that may be cut off.
7. Approve after checking creative, targeting, claims and spend. Export the file and enter the ad in the ad platform yourself.

Example file:

```csv
Day,Campaign,Currency code,Cost,Impr.,Clicks
2026-12-01,Spring offices,USD,30.00,900,21
2026-12-02,Spring offices,USD,28.50,870,19
```

Rollback: keep the tables of `0034_economics`. An older build ignores them.
