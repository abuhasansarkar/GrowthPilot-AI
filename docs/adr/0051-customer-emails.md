# 0051 • Emails to past customers, with consent

A reminder before the season brings work from people who already trust the business. The [CAN-SPAM guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) of the FTC was read on 2027-01-01.

**Consent is stricter than the law in the US.** A purchase is no consent. The owner writes down when and how each person agreed, or the person ticks an empty box in the quote form.

**Every email carries the same foot.** The name of the business, its postal address, the words "This is advertising from", the reason and a link that stops the emails on one page. The sender cannot remove them.

**A stop outlives the customer.** We keep a fingerprint of the address (SHA-256 with the workspace). If the customer is erased and added again, no email goes out. Nobody can take a stop back in the product, not even the owner.

**Few and slow.** A person gets at most one letter in 14 days, and a letter goes to at most 500 people, ten at a time. The owner sends a test to the own address first. If the mail server refuses the login, sending pauses and nobody is marked as done by mistake.

**Sign-in emails come first.** All emails leave through one mail account, and mail services limit it by the hour and the day. So at most `CUSTOMER_MAIL_HOURLY` customer emails leave in an hour, 40 unless it is changed, counted over all workspaces. When the service still says "later", the whole letter waits for 10 minutes, then an hour, six hours and a day. The others on the list go before the one that was refused.

**A switch of its own.** Real letters need `CUSTOMER_MAIL_LIVE=true` besides SMTP. A wrong setting for sign-in emails can therefore never reach customers of a business.

## Consequences

- Migration 0045, the queue job `news` and the page "Customer emails".
- Answers go to the address of the business, because the sender address belongs to GrowthPilot.
- Opens and clicks are not measured. Bounces are not read yet, so the owner looks at them in the mail service.
