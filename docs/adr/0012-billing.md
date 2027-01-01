# 0012 - Local subscription and usage model

P11 assumes one subscription per workspace. Prices are provisional USD simulation values. A 14-day trial (7 days since [decision 0046](0046-stripe.md), once for each account since [decision 0053](0053-one-trial.md)) includes 12 credits. Solo costs $49 for 24 credits and Agency costs $149 for 72 per 30-day cycle. Planning costs one unit and a generated pack costs one per item. Estimated cost is $0.25 per credit. Alert at 80% usage or estimated cost of 10% of paid price.

Checkout quotes expire after ten minutes. Upgrade keeps usage and prorates the difference. Downgrade applies on renewal. Failed renewal advances the virtual clock to three days of grace. Cancellation lasts through term. A simulated refund reverses the latest paid invoice and ends access. Export remains available. Deletion records a request only.

Compare provider state, processed event sequence and usage by cycle. Reconcile missing events without editing totals. Support has no impersonation path. Keep merchant activation and real provider testing as separate release gates.
