# Live connections • local evidence

Date: 2026-12-30. Click path: sign in → workspace → Approvals → Channels. Payments: workspace → Billing. All businesses are fictional. [Owner list](../../OWNER-CHECKLIST.md) · Decisions [0038](../../adr/0038-website-platforms.md), [0039](../../adr/0039-live-channels.md), [0040](../../adr/0040-payments.md) · Migration `0036_live_channels`

**Nothing here reached a real provider.** Outside services were replaced by recorded answers in the tests. The live gate stays closed until the owner has accounts.

## What was checked

| Scenario         | Expected and observed locally                                                                                                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full path        | With live settings, a Shopify article and a Threads post went from the Studio through approval and the calendar to a receipt. The post waited for the article, then for its page, and linked to it with its code |
| Website platform | Shopify, Webflow, Ghost and Wix: draft, comparison, publication of the same draft, refusal of a used address, a changed draft and a refused login                                                                |
| Networks         | Sign-in, choice of an account, posting, renewal and removal for five networks. A missing receipt or a lost answer became uncertain and was not sent again                                                        |
| Approval         | Another account, a text over the limit, a closed switch and a wrong network were stopped before any request                                                                                                      |
| Isolation        | An editor and another customer saw no connection. A copied secret could not be opened in another workspace or for another network                                                                                |
| Payments         | A signed message started a plan once. A wrong signature, an old message and a repeat changed nothing. A refund of the current month closed access, one of an older month did not                                 |
| Ended plan       | The owner could still pay and disconnect, but not connect or send. The first version refused the payment. A failing test came first, then the fix                                                                |
| Form link        | Real HTTP requests as JSON and as form data counted once each. The stored rows did not contain the name from the form. A replaced key closed the old link                                                        |
| Settings         | `pnpm launch:check` named each missing key and the address for each provider, without printing a value. A switch without its keys failed the check                                                               |
| Screens          | [Channels](live-channels.png) and [Billing](live-billing.png) of a live server, with an accessibility scan. Channels had no sideways scrolling at 320 px                                                         |

## Results on the final code

| Check                            | Result                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------ |
| Lint, format, strict TypeScript  | PASS                                                                                             |
| Unit tests                       | PASS, 231 in 24 files                                                                            |
| Integration tests                | PASS, 102                                                                                        |
| Browser tests                    | PASS, 62 in 38 files                                                                             |
| Production build                 | PASS                                                                                             |
| Migration replay through 0036    | PASS, 29 tenant tables checked for isolation                                                     |
| Backup and restore               | PASS, 83 tables matched in a test database with channel rows                                     |
| Large workspace and its deletion | PASS, slowest owner screen 0.58 s with 2,000 customers and 5,000 sales, no row left in 76 tables |
| Dependency audit and secret scan | PASS, no known vulnerability and no leak in the changed files                                    |
| Production compose file          | Valid with placeholder settings. No container was started                                        |

The refund rule was corrected after the full browser run. The build, all unit and integration tests, and the browser tests of payments, connections and recovery then ran again. The other browser tests did not.

## Rollback

See [the database guide](../../database.md#migration-0036_live_channels). The migration only adds a table and a function. An older build was not started on the new schema.

## Not checked

- Any real account of Shopify, Webflow, Ghost, Wix, Meta, LinkedIn, Google, Threads, Pinterest or Polar.
- Whether a provider changes text or images in a way that the comparison does not expect.
- Provider limits under load, and the time a provider needs for a review.
- GitHub Actions had not run on this version when this page was written.
