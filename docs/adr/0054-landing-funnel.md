# 0054 • The home page leads to the free week

The owner asked on 2027-01-01 for real channel icons, the newest features and a page that turns visitors into customers. The harbor of [decision 0047](0047-landing-page.md) stays. This decision changes what the page says, in which order, and where it leads.

**One goal.** Everything on the page leads to one step: start the free week. The button has the same words everywhere, "Start free for 7 days", in every part where somebody may be ready. Next to it stands the answer to the usual worry: no card needed, nothing to cancel.

**The order follows the questions of a visitor.**

| Question                 | Part of the page                                               |
| ------------------------ | -------------------------------------------------------------- |
| What is it?              | Promise, a sample post to approve, the logos of seven channels |
| What does it do for me?  | Four steps. The first one plans a month for the own business   |
| Why should I change?     | Stop hunting for the yes                                       |
| Does it bring customers? | From the quote request to the Google review and the next order |
| Is it real?              | Eight screens, for an own business or for clients              |
| Does it fit?             | Channels and website systems                                   |
| Can I trust it?          | What GrowthPilot will not do                                   |
| What do I get?           | Every tool in every plan                                       |
| What does it cost?       | Two plans, what one job is worth, what happens after 7 days    |
| What is still open?      | Questions. Planned work is closed until somebody opens it      |
| How do I start?          | Last call, with the visitor's own business in the headline     |

**Customers before approval.** The [research](../CUSTOMER-NEEDS-PLAN.md) says that owners want more customers and fear losing a request. Approval wins agencies. So the quote request and the review now have their own part, before the screens.

**The visitor's own business.** Who types a service and a city sees eight post titles made from these words. They are patterns on the page, without AI and without a request to the server, and the page says so. The two words stay in the browser tab. After sign-up they fill in the form of the first workspace, and then they are deleted. Nobody types them twice.

**Real logos.** Each channel and website system shows its own logo, in the 3D scene, on the page and in the whole app. The shapes come from simple-icons and are kept in `packages/ui/lib/brands.ts`, so nothing is loaded from another company. They only name the channel. The [rules of each company](../providers.md#logos-of-channels-and-website-systems) are linked.

**Still only what is true.** There are no invented customers, quotes, ratings or results. The slider for the value of a job divides the visitor's own number by our price, and says that nobody can promise the job. One number comes from a survey, with its source. Prices, credits and the channel list come from the same code as the product.

**A live server says what it can do.** Without emails to past customers (`CUSTOMER_MAIL_LIVE`), the page does not offer them. With invited sign-up the button is "Request access" and nothing is kept for later.

**System status has moved.** The demo workspace and the health of the services told a buyer nothing. They are on the Status page, and only in the local preview.

## Consequences

- No migration, no new package, no new setting. `public/share.jpg` is the picture for shared links.
- Real customer quotes and results are the biggest gap. They get a place after the customers part as soon as a customer allows it.
- The page does not count visits or clicks. Nobody knows yet where visitors leave. Counting needs a decision about consent first.
