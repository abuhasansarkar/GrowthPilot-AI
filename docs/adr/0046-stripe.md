# 0046 • Monthly plans with Stripe

The owner asked for monthly subscriptions through Stripe with a 7-day trial. Stripe is now the default payment service. [Polar](0040-payments.md) stays available with `BILLING_PROVIDER=polar`, because of the open question below.

**Open question: the country.** Bangladesh is not in [Stripe's list of countries](https://stripe.com/global). The owner needs a company in a listed country, or uses Polar, which pays out to Bangladesh but reviews marketing tools. Facts and prices are in [the provider notes](../providers.md#monthly-plans-with-stripe).

**The trial.** Every new workspace gets 7 days and 12 credits without a card. An owner who chooses a plan in that time leaves the card at Stripe, keeps the remaining days free and pays the first month after them. "Pay and start today" and "Skip the trial" are there for people who need the credits now. There is one trial for each workspace. This replaces the 14 days of [decision 0012](0012-billing.md).

**A message only says where to look.** Stripe may send messages twice, late or in the wrong order. The API checks the signature, then reads the subscription from Stripe and works out the plan from that answer. If the plan changed while Stripe answered, it reads again. So every order of messages ends in the same plan. The browser never changes a plan by coming back from a page.

**No second subscription.** A workspace has one customer at Stripe. Open payment pages are closed before a new one opens, and Stripe is asked for a running subscription first.

**Credits follow the money.** A new period starts at Stripe up to an hour before the payment. The new credits come with the paid invoice, not before. A failed payment leaves the old credits for three days. A full refund ends access until the next payment. Deleting a workspace stops the renewal first, and the deletion fails if that does not work.

**Keys.** A test key works only on a computer or a staging server, a live key only in production. The start and the deployment check refuse the other way round, so nobody opens a real plan with a test card. Only the API receives the key. The server opens pages of `stripe.com` only, so a custom domain for the payment page is not supported.

**No package.** The app uses eleven operations of the Stripe API with a fixed version, and every answer is checked with Zod. Most of the adapter is our own rules for plans, which the official SDK would not replace.

**Not done.** Tax through Stripe Tax, yearly plans, coupons, seats and a payment screen in the phone app. Stripe is not the seller, so taxes are the duty of the owner.
