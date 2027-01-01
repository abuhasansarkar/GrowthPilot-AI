# 0040 • Card payments

Since [decision 0046](0046-stripe.md) Stripe is the default and Polar is chosen with `BILLING_PROVIDER=polar`.

Polar is the payment service. It acts as merchant of record, pays out to Bangladesh and has a documented interface. Lemon Squeezy takes no new stores and closes on 2027-03-31. Paddle does not accept automated social media marketing. Both facts and their sources are in [the provider notes](../providers.md#card-payments).

The choice is not certain. Polar lists marketing and AI content tools as restricted and reviews them. If it declines, plans stay on invoices with the operator command, which still works, and only `packages/providers/polar.ts` would be replaced.

**The plan changes only through a signed message.** The browser opens the checkout page of Polar and returns to a page that waits. The webhook checks the signature, the time and the workspace. A message id counts once. An older message never overwrites a newer state.

**Rules.** A paid order starts a period with new credits. A change of plan inside a period keeps the used credits. A cancellation keeps access until the end of the period. A failed renewal gives three days of grace. A full refund ends access until the next payment. A deleted workspace stops the renewal first, and the deletion fails if that does not work, so nobody pays for a workspace that is gone.

**Safety.** The three address targets are fixed and only a `polar.sh` page can open. No card data reaches this server. `POLAR_SANDBOX=true` uses the test system and is refused on a production server. The local simulator stays closed there.

**Not done.** No tax settings, discounts or seats. No real or sandbox payment was made.
