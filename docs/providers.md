# Provider feasibility · 2026-12-25

All three demo destinations are deterministic local metadata. No OAuth, uploads, publication, API charges or live receipts. No scopes requested. External accounts, app review, exact fees and token lifetime for actual accounts are unverified. Do not promise commercial eligibility.

| Path                                                                                                                                                                           | Access and media                                                                                                                                                                                                                                                                                             | Expiry, review and cost                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [WordPress authentication](https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/) and [posts](https://developer.wordpress.org/rest-api/reference/posts/) | Staging HTTPS only. Dedicated restricted author, check edit_posts, upload_files and separately publish_posts. Draft first, verify same ID. Only approved image and alt text.                                                                                                                                 | Application Password is revocable. Check host policies and rotation. No provider review planned. Hosting cost unknown.                                                  |
| [Meta Pages](https://developers.facebook.com/docs/pages-api/posts/)                                                                                                            | Managed test Page first. Page token and verified Page tasks. Evaluate pages_manage_posts and pages_read_engagement for text/link and a single owned photo. Verify any Page discovery permissions and endpoint requirements before requesting. Do not request engagement management for unsupported features. | Inspect token expiry, data access and revocation at connection. Confirm advanced access, business verification, review and fees in owner dashboard before external use. |
| [Instagram](https://developers.facebook.com/docs/instagram-platform/)                                                                                                          | Professional Business or Creator only. Single approved image after checking current format, dimensions, hosting and login-specific scope requirements. Personal account excluded.                                                                                                                            | No token. Check refresh window, review and fees after choosing login flow. Export only until proven.                                                                    |

## Owner prerequisites for live evaluation

- Staging WordPress Dashboard → Users → Profile → Application Passwords. Prepare a dedicated staging user, HTTPS origin and an approved sample photo. Use a secret manager when connection work is authorized.
- [Meta My Apps](https://developers.facebook.com/apps/) → Create App. Owner must select business and test Page, provide reviewed public privacy and data deletion URLs and choose authorized callback domain. Prepare review instructions and test recording before submission. No application submitted. Local policy pages are drafts.
- AI, Google, billing and live mail integrations are outside this phase. Do not paste keys into chat.

## Identity and mail, reviewed 2026-12-25

The local adapter submits messages via the [Mailpit HTTP Send API](https://mailpit.axllent.org/docs/api-v1/) on port 58025. Checked the running v1.27.11 schema. No relay configured.

Better Auth 1.7.32 uses local PostgreSQL. Reviewed [email/password](https://www.better-auth.com/docs/authentication/email-password), [sessions](https://www.better-auth.com/docs/concepts/session-management), [Express mounting](https://www.better-auth.com/docs/integrations/express) and installed TOTP plugin source. Local Mailpit listens on 127.0.0.1 ports 51025 (SMTP) and 58025 (inbox). No external delivery, commercial verification or paid account. Before staging require a verified sender, HTTPS origin, private inbox and deployment-specific secrets.

## Google OAuth sign-in ? 2026-12-25

Reviewed [Better Auth Google](https://better-auth.com/docs/authentication/google), [Google web-server flow](https://developers.google.com/identity/protocols/oauth2/web-server) and [OpenID Connect](https://developers.google.com/identity/protocols/oauth2/openid-connect). Better Auth 1.7.32 manages state, PKCE, callback exchange and database sessions. Only openid, email and profile are requested. The app requires a verified email. No offline grant, Google Drive, Gmail, Search Console, publishing or API tokens are required. OAuth tokens are discarded by the database trigger. Identity persists through the local session, independent of Google access token expiry.

Owner setup: Google Auth Platform > Branding and Audience > Clients > Create client > Web application. Use a test account allowed by your Audience. Set the authorized redirect URI to http://127.0.0.1:3000/api/auth/callback/google and put GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env. Use the exact same 127.0.0.1 host in the browser. Restart the API. For public use, confirm domain, privacy policy, review and fees separately. No live Google console actions, paid account or external delivery during local tests.

## P02 public website reader ? 2026-12-25

No OAuth, provider account or paid API. The user must control the HTTPS origin. Verify the file, keep it available, and authorize each scan. Reviewed [robots rules](https://www.rfc-editor.org/rfc/rfc9309.html) and [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

Public IPv4 DNS only. The transport pins a validated IP and keeps the original host for TLS. IP literals, private and reserved answers, non-default ports, credentials, query URLs and redirects are rejected. Same-origin HTML only. Maximum 20 unique page attempts, depth two, 256 KiB per response, 4.5 seconds per network request and a 30-second scan budget. robots.txt must be plain text or missing with HTTP 404. Redirected, compressed, JS-only and unsupported sites may require a manual source. The demo hostname never makes external requests. Live domain verification needs a consenting owner and has not been exercised.

## P03

No external keyword or competitor service. Topic ideas use indexable page headings and have no volume estimates. Competitor references are labeled user input, never fetched. The verified crawler checks the first declared sitemap or /sitemap.xml under the same robots, origin, delay, size and timeout rules. It looks for a sitemap root marker, without schema or URL coverage validation.

## P04 - OpenAI, reviewed 2026-12-25

[Quickstart](https://developers.openai.com/api/docs/quickstart), [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [GPT-4.1 mini](https://developers.openai.com/api/docs/models/gpt-4.1-mini). Optional server-only Responses POST with a project API key permitted to create responses. No OAuth scopes, publishing tools or account credentials sent in input. PLANNER_LIVE defaults false. Only enable with separate spend authorization and secret storage for OPENAI_API_KEY. Owner click sends the command to OpenAI. Do not include personal data or secrets. Pattern checks are limited.

GPT-4.1 mini text estimate USD 0.40 input / 1.60 output per million tokens before caching discounts. One schema retry, output capped at 400 tokens per call, 15-second timeout per request. Five uncached extraction attempts per workspace per UTC day including failed attempts. Redis caches parsed results for one hour. store=false. Local rule parsing costs zero. Live compatibility, provider billing and model quality remain unverified.

**Reviewed 2027-01-01:** OpenAI [shuts down](https://developers.openai.com/api/docs/deprecations) `gpt-4.1-mini` and `gpt-4.1-mini-2025-04-14` on 2027-01-14 and recommends [`gpt-6-luna`](https://developers.openai.com/api/docs/models/gpt-6-luna). The code now uses it, with `reasoning.effort` set to none. Model and [price](https://developers.openai.com/api/docs/pricing) (USD 0.10 input and 0.50 output per million tokens) are in one file, `packages/providers/model.ts`. Structured Outputs are supported. The switches stay off and no paid call was made, so rate the drafts before MARKETING_AI_LIVE or PLANNER_LIVE is turned on.

## P05

Local templates and Sharp 0.35.6 only. No generative provider, paid translation or external storage. English and Spanish templates cover the generated guidance. Arbitrary manual edits are not machine translated. Other service names retain their approved wording. WordPress, Facebook and Instagram previews use internal editorial caps of 12000, 2000 and 2200 characters including CTA. They are draft previews without account validation. Live links are checked against the latest scan, never fetched on every edit.

## P06 WordPress staging

Official documentation checked 2026-12-25 for [Application Passwords](https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/), [users](https://developer.wordpress.org/rest-api/reference/users/), [posts](https://developer.wordpress.org/rest-api/reference/posts/), [revisions](https://developer.wordpress.org/rest-api/reference/post-revisions/), [media](https://developer.wordpress.org/rest-api/reference/media/), [categories](https://developer.wordpress.org/rest-api/reference/categories/) and [tags](https://developer.wordpress.org/rest-api/reference/tags/). No paid SDK or service added. Hosting and provider charges depend on the site.

Only after authorization, configure WP_STAGING_ORIGIN as the bare HTTPS origin without a trailing slash, WP_STAGING_WORKSPACE as the matching UUID, restart the API and use Approval queue. Leave WP_STAGING_WRITES=false until separately authorized to write. Use an isolated staging installation with public IPv4 DNS, valid TLS, REST routes at /wp-json/wp/v2 and no redirects. Never point this adapter at production. No automatic way to distinguish a staging hostname from production.

Use a dedicated non-admin author. In WordPress Users > Profile > Application Passwords create a dedicated key. Capabilities follow the user. Require edit_posts, plus upload_files for graphics and publish_posts for publication. Check connection lists the first 100 categories and tags. Choose one of each or use defaults. The UI holds credentials in component memory and submits them only for checks and explicit actions. Disconnect clears the UI values. Revoke the key at the same WordPress profile to invalidate it. Do not paste secrets in chat or logs. This checkout supports local account access only.

Simulation uses no network. Real staging rejects .test source links. After authorization, use a verified real source and test the generated post on staging, compare title, excerpt, media, links and headings and then explicitly publish. Compare post ID, permalink, modified timestamp, revision ID when available and content fingerprint. A blocked or uncertain outcome requires manual reconciliation in WordPress Posts and Media. Do not resend after an unknown outcome. WordPress plugins can filter content or disable revisions. No Elementor modification, remote rollback or deletion operation is implemented.

## P07 Facebook Pages

Reviewed 2026-12-25 against [Meta manual login](https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow/), [Pages setup](https://developers.facebook.com/docs/pages-api/getting-started/), [Page posts](https://developers.facebook.com/docs/pages-api/posts/), [Page photos](https://developers.facebook.com/docs/graph-api/reference/page/photos/), [permission removal](https://developers.facebook.com/docs/graph-api/reference/user/permissions/) and [Instagram platform](https://developers.facebook.com/docs/instagram-platform/). Graph v27.0. No paid service added. Pricing, commercial eligibility, app review, quotas and live capabilities require independent confirmation before an external pilot.

### Test setup

1. Only after separate authorization, use an isolated test workspace with real verified website sources and a dedicated Facebook test Page. Open [Meta for Developers](https://developers.facebook.com/apps/) and the app's Facebook Login settings. Register the exact APP_URL plus /v1/facebook/callback as an allowed redirect URI. The local path is http://127.0.0.1:3000/v1/facebook/callback. If Meta requires HTTPS, provision authorized HTTPS access before testing. Current identity boot is local-only. This is not deployment guidance.
2. App settings > Basic provides the app ID and secret. Use a server-side secret manager for META_APP_ID, META_APP_SECRET and a separate random 32-byte base64 META_TOKEN_KEY. Bind META_TEST_WORKSPACE to one UUID and META_TEST_PAGE_ID to one numeric Page ID. Never use a personal profile or paste tokens into chat. No public client variables. Keep DEMO_ENABLED=false for real OAuth, and both LIVE_PUBLISH_ENABLED and META_TEST_SEND false unless separately authorized to send. Restart services for a changed configuration. The setup script and CI assume demo-only configuration.
3. Request pages_show_list, pages_read_engagement, pages_manage_posts, pages_manage_engagement and pages_read_user_engagement. Verify CREATE_CONTENT, MANAGE and MODERATE tasks. Only the first 100 eligible account results are inspected. Use Approval queue > Authorize Facebook test Page > choose the approved Page > Check Page health. Account owners complete consent and provider reviews themselves. The grant is short-lived and requires manual reconnect.
4. For a separately authorized test send, both live send flags must be true with demo off. Use a new Facebook draft with a live CTA. Review exact Page, text, link and optional rights-confirmed PNG. Use Send once to test Page. Independently inspect Facebook for the matching remote ID, content and single post. Export the receipt. Do not treat simulation or a mocked Graph response as confirmation. Disconnect clears local tokens. Revoke removes the app grant for the whole Facebook account and may affect other Pages.
5. The single-photo path accepts only internally rendered 1200 by 630 or 1080 by 1080 PNG up to 10,000,000 bytes, with alt text. Meta recommends small PNGs for quality. No videos, albums, personal accounts, paid boosts, Instagram API publishing or scheduling. On rate limit wait for provider clearance. On unknown outcome compare Page posts and activity before any manual intervention.

## P08 scheduled delivery

No new provider, scope or cost. Scheduled Facebook posts use the P07 adapter and the same test flags. Rate limits are retried only after a refusal from Meta. Live scheduled sending is unverified. The P07 grant is short-lived, so a later schedule can expire and be blocked until the owner reconnects.

## P09 notification email

No provider was added. Mail uses the local Mailpit inbox and is refused outside APP_ENV=local. Before production, choose a transactional sender, verify its domain, bounce handling, price and limits, and keep its key in a secret store.

## P10 Search Console

Reviewed 2026-12-25 against the official pages for [query](https://developers.google.com/webmaster-tools/v1/searchanalytics/query), [sites](https://developers.google.com/webmaster-tools/v1/sites/list), [authorization](https://developers.google.com/webmaster-tools/v1/how-tos/authorizing), [limits](https://developers.google.com/webmaster-tools/limits) and [reading all data](https://developers.google.com/webmaster-tools/v1/how-tos/all-your-data). These pages do not state a price. Confirm it before an external pilot.

- Scope: https://www.googleapis.com/auth/webmasters.readonly only. GrowthPilot cannot change the property.
- Dates are in Pacific time. Data usually arrives after two to three days. Only final data is imported.
- Google returns top rows, not all rows. GrowthPilot keeps the top 500 pages and 500 queries per day, so tables can add up to less than the totals.
- Quota: 1,200 queries per minute per site and per user, 40,000 per minute and 30,000,000 per day per project. The adapter sends one day per query.

### Test setup

Only after separate authorization, with a test workspace and a property that the owner controls and that matches its verified website.

1. In [Google Cloud](https://console.cloud.google.com/apis/library/searchconsole.googleapis.com) enable the Search Console API. Add the read-only scope to the consent screen and the exact APP_URL plus /v1/google-search/callback as a redirect URI of the existing sign-in client.
2. Keep GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and a separate random 32-byte base64 GSC_TOKEN_KEY in a secret store. Set GSC_TEST_WORKSPACE to one workspace UUID and DEMO_ENABLED=false. Restart the API and the worker.
3. In Insights choose Connect Search Console, select the property and compare one final week with Search Console itself.

Check Google's current rules for the scope's verification and for how long access lasts while the consent screen is in testing. Neither was verified here. Disconnect removes the local token. The owner can also remove access in the Google Account.

## P11 billing review - 2026-12-25

Only an internal test simulator is implemented. No provider account, OAuth scopes, payment details or network calls are used. DEMO_ENABLED gates simulation. SANDBOX_WEBHOOK_SECRET is optional and API-only. An empty value creates a random process key, so externally prepared signatures expire on restart.

Lemon Squeezy remains a candidate. Its [country list](https://docs.lemonsqueezy.com/help/getting-started/supported-countries) includes Bangladesh bank payouts. [Store activation](https://docs.lemonsqueezy.com/help/getting-started/activate-your-store) and owner entity, product eligibility and bank verification remain open. Review [USD processing](https://docs.lemonsqueezy.com/help/payments/currencies), [tax handling](https://docs.lemonsqueezy.com/help/payments/sales-tax-vat), [refunds](https://docs.lemonsqueezy.com/help/payments/refunds-chargebacks) and [fees](https://docs.lemonsqueezy.com/help/getting-started/fees) before selection. Budget a base 5% plus USD 0.50, with additional subscription and international charges where applicable. Validate [webhook signing](https://docs.lemonsqueezy.com/help/webhooks/signing-requests) against actual test-mode payloads before enabling a merchant adapter. No provider sandbox, payout or live checkout has been verified.

## P12 capability review - 2026-12-25

Reviewed the [WordPress Posts API](https://developer.wordpress.org/rest-api/reference/posts/), [Facebook Pages posts](https://developers.facebook.com/documentation/pages-api/posts), [Search Console query](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) and [Lemon Squeezy webhook signing](https://docs.lemonsqueezy.com/help/webhooks/signing-requests). These describe provider capabilities. No account-specific eligibility, pricing agreement, OAuth approval or publishing permission was established.

WordPress and Facebook publishing remain simulated for the rehearsal. Live Facebook send is hidden without the enabled Page capability. Instagram remains a preview. Search Console, transactional mail and merchant verification are open. Keep AI_DAILY_CENTS at zero until paid use is explicitly approved. The planner hides live extraction without a positive budget, key and opt-in. Local Google login credentials do not authorize Search Console or publication.

## P13 Instagram professional - 2026-12-25

Reviewed [Meta Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing). For a potential Instagram Login integration, verify instagram_business_basic and instagram_business_content_publish for the actual professional account, API version, access level, app review, rate limits, media requirements, costs and revocation before any live work. No live account, scope or commercial entitlement has been verified. No API version is invoked locally.

| Local account | Format                                | Direct / reminder             | Quota              | Edit / delete | Analytics / first comment | Permission                | Cost           |
| ------------- | ------------------------------------- | ----------------------------- | ------------------ | ------------- | ------------------------- | ------------------------- | -------------- |
| @studio_demo  | Single 1080 square JPEG with alt text | Manual simulation only / none | 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, no OAuth | Local only, $0 |
| @harbor_demo  | Single 1080 square JPEG with alt text | Manual simulation only / none | 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, no OAuth | Local only, $0 |

Other formats, including videos, Stories and carousels, are unsupported. Exporting a caption remains available without connecting. Threads, Pinterest, TikTok, Shorts, X, Bluesky, Mastodon and Substack are queued under the one-adapter-at-a-time rule.

## P13 LinkedIn simulator - 2026-12-25

Reviewed [LinkedIn Posts API, 2026-09 documentation](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api?view=li-lms-2026-09) and [Share on LinkedIn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin). Real member posting would require w_member_social. Organization posting would require w_organization_social and an authorized organization role. Separately verify read permissions for receipt retrieval, app access, current API version, account quotas, media handling, pricing and commercial eligibility before any live implementation.

| Demo author               | Formats                                     | Delivery and quota                                 | Edit / delete | Analytics / first comment | Permission and cost       |
| ------------------------- | ------------------------------------------- | -------------------------------------------------- | ------------- | ------------------------- | ------------------------- |
| @alex_demo (member)       | Text with tracked URL, optional Studio JPEG | Manual simulation, no reminder, 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, local $0 |
| @harbor_company (company) | Text with tracked URL, optional Studio JPEG | Manual simulation, no reminder, 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, local $0 |

No external grants, tokens, quota checks, scheduled sends, remote reads, rich article previews, documents, carousels or videos. No public permalink. Local UTM attribution is separate from native analytics.

## P13 Google Business Profile simulator - 2026-12-25

Reviewed the official pages for [posts](https://developers.google.com/my-business/content/posts-data), [local post fields](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts), [create](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts/create), [access](https://developers.google.com/my-business/content/prereqs), [limits](https://developers.google.com/my-business/content/limits), [content policy](https://support.google.com/business/answer/7213077) and [managing posts](https://support.google.com/business/answer/7662907). No update date was visible in the text that was read.

- Creating a post uses the v4 localPosts endpoint of one location and the business.manage scope.
- Access needs approval by Google. The applicant must own or manage a verified profile that has been active for at least 60 days and have a website for that business. A quota of 0 queries per minute means not approved. 300 means approved.
- Edits are limited to 10 per minute per profile. The limits page has no separate row for posts.
- Google reviews posts after publishing. States include processing, live and rejected. Posts older than six months are archived unless a date range is set.
- A photo is given as a public address. Offer and event posts need event dates. Hotels cannot create offer posts.
- A phone number in the text can lead to rejection when Google cannot connect it to the business.

Not confirmed: price, text length limit, photo formats and sizes. The [photo rules page](https://support.google.com/business/answer/7411351) returned 404.

| Demo location   | Formats                                                  | Delivery and quota                                 | Edit / delete | Analytics / first comment | Permission and cost       |
| --------------- | -------------------------------------------------------- | -------------------------------------------------- | ------------- | ------------------------- | ------------------------- |
| @harbor_tampa   | Standard update, Learn more button, optional Studio JPEG | Manual simulation, no reminder, 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, local $0 |
| @harbor_orlando | Standard update, Learn more button, optional Studio JPEG | Manual simulation, no reminder, 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, local $0 |

Before any live work the owner applies for API access, and the price, limits and photo rules are checked again.

## P13 Threads simulator - 2026-12-25

Reviewed Meta's official pages for the [overview](https://developers.facebook.com/docs/threads/overview), [getting started](https://developers.facebook.com/docs/threads/get-started), [posts](https://developers.facebook.com/docs/threads/posts), [publishing reference](https://developers.facebook.com/docs/threads/reference/publishing), [insights](https://developers.facebook.com/docs/threads/insights), [deleting posts](https://developers.facebook.com/docs/threads/posts/delete-posts), [troubleshooting](https://developers.facebook.com/docs/threads/troubleshooting) and [changelog](https://developers.facebook.com/docs/threads/changelog). The pages show no update date. The newest changelog entry is from August 18, 2026.

- Text is limited to 500 characters. Emoji count as UTF-8 bytes.
- A profile can publish 250 posts and delete 100 in a rolling 24 hours.
- Publishing takes two steps: create a container, wait about 30 seconds, then publish it. An unpublished container expires after 24 hours.
- Images are JPEG or PNG up to 8 MB at a public address. Alternative text can have 1,000 characters.
- The link_attachment field works only for text posts. A post can have at most five links.
- Posting needs threads_basic and threads_content_publish. Without App Review only invited testers can post. Long-lived tokens last 60 days.
- Deleting needs threads_delete. Analytics need threads_manage_insights. No edit endpoint is listed.
- From March 22, 2027 only public profiles of people aged 18 or over can use the API.

Not confirmed: price, business verification, how characters other than emoji count, and whether threads_delete needs a separate review. It is missing from the scope list on the getting started page.

| Demo profile    | Formats                                     | Delivery and quota                                 | Edit / delete | Analytics / first comment | Permission and cost       |
| --------------- | ------------------------------------------- | -------------------------------------------------- | ------------- | ------------------------- | ------------------------- |
| @harbor_threads | Text with tracked URL, optional Studio JPEG | Manual simulation, no reminder, 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, local $0 |
| @studio_threads | Text with tracked URL, optional Studio JPEG | Manual simulation, no reminder, 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, local $0 |

Before any live work the price, scopes, review steps and limits are checked again.

## P13 Pinterest simulator - 2026-12-25

Reviewed Pinterest's [API description, version 5.32.0](https://github.com/pinterest/api-description/blob/main/v5/openapi.yaml), [boards and Pins guide](https://developers.pinterest.com/docs/work-with-organic-content-and-users/create-boards-and-pins/), [access tiers](https://developers.pinterest.com/docs/key-concepts/access-tiers/), [rate limits](https://developers.pinterest.com/docs/reference/rate-limits/), [authorization](https://developers.pinterest.com/docs/getting-started/set-up-authentication-and-authorization/), [developer guidelines](https://policy.pinterest.com/en/developer-guidelines) and [ad specifications](https://help.pinterest.com/en/business/article/pinterest-product-specs). The pages show no update date.

- A title can have 100 characters, a description 800, alternative text 500 and a link 2,048.
- An image is sent as data or as a public address.
- Creating a Pin needs boards:read, boards:write, pins:read and pins:write.
- With Trial access only the creator can see new Pins. Standard access needs a review with a video of the sign-in flow and a privacy policy.
- Trial access allows 300 board and Pin changes per day per app. The figures for Standard access disagree on the limits page.
- Access tokens last 30 days. Refresh tokens last 60 days and can be renewed.
- Pins can be edited and deleted through the API. Pin analytics exist, but not in the sandbox.
- The user must choose each Pin that is published, including scheduled ones.
- Data read from the API may not be stored, apart from the account's own campaign analytics.

The ad specifications recommend 1000 by 1500 pixels in PNG or JPEG. The guides that were read give no such rule for ordinary Pins. Not confirmed: price, whether a description can contain links, and rules on duplicate Pins.

| Demo board      | Formats                                                    | Delivery and quota                                 | Edit / delete | Analytics / first comment | Permission and cost       |
| --------------- | ---------------------------------------------------------- | -------------------------------------------------- | ------------- | ------------------------- | ------------------------- |
| @driveway_ideas | Single tall JPEG with alt text, title, text, separate link | Manual simulation, no reminder, 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, local $0 |
| @home_care_tips | Single tall JPEG with alt text, title, text, separate link | Manual simulation, no reminder, 3 per rolling 24 h | Neither       | Neither                   | Workspace owner, local $0 |

Before any live work the price, access tier, storage rule and limits are checked again.

## WordPress staging check - 2026-12-26

Tested against the official Docker image with WordPress 7.2. An Author can read its own capabilities, create a draft, upload a photo and set its alternative text. A signed-out visitor gets 401 for the draft. WordPress stores an ampersand in a title or excerpt as an entity for this role. A revoked Application Password is refused at once.

## QA audit · 2026-12-27

See [QA integration gates](qa/INTEGRATION-STATUS.md) for evidence distinguishing local WordPress, simulated adapters and outstanding external checks. No new provider was enabled.

## Production review - 2026-12-27

### Mail

Any provider with SMTP works. The sending domain needs SPF, DKIM and DMARC records. The owner chose SendPulse, see [transactional email](#transactional-email-with-sendpulse).

### Card payments for a seller in Bangladesh

No provider was chosen, because none was confirmed for this business. Ask each one in writing before opening an account.

| Provider      | What was found                                                                                                                                                                                                                                   | Open question                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Paddle        | [Supported countries](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle) give no clear confirmation for a seller in Bangladesh                                                                           | Is the seller country accepted, and how is it paid out? |
| Lemon Squeezy | [Its documentation](https://docs.lemonsqueezy.com/help/getting-started/supported-countries) lists bank payouts to Bangladesh. [A competitor](https://dodopayments.com/blogs/lemonsqueezy-alternatives) says it takes no new stores and will stop | Does it still accept new stores?                        |
| Dodo Payments | [Its own article](https://dodopayments.com/blogs/merchant-of-record-in-bangladesh) offers the service to sellers in Bangladesh                                                                                                                   | Payout method, fees and limits in the contract          |

Until then plans are sold by invoice with an operator command. See [the deployment guide](deployment.md).

### Facebook and Google

META_LIVE and GSC_LIVE open the connections to every workspace. Set them only after Meta has approved the app for pages_show_list, pages_read_engagement, pages_manage_posts, pages_manage_engagement and pages_read_user_engagement, and Google has verified the app for the read-only Search Console scope. Before that the test workspace settings still apply.

## 2026-12-29 · Campaign assistant

Optional owner-only assistant uses the [Responses API with Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and [GPT-4.1 mini](https://developers.openai.com/api/docs/models/gpt-4.1-mini). Pricing inputs used for estimates are USD 0.40 and 1.60 per million input and output tokens. This uses the same project key and shared daily reservation as command extraction, with a separate MARKETING_AI_LIVE flag. API server only. No tools, publishing scope or user OAuth needed. Follow [ADR 0023](adr/0023-campaign-assistant.md) before enabling. Model availability, actual billing, privacy approval and human quality evaluation are still outstanding.

## Campaign assistant follow-up

Campaign v2 includes the selected edits, earlier suggestion excerpts and approved audience and location in model mode. Use only material cleared for the selected provider. The optional optimization decision stays local. Search research reads existing Search Console imports. Competitor comparisons are manual and do not fetch websites. Creative variants use the existing local PNG renderer. No extra scopes, keys or live delivery permissions.

Campaign v3 (2027-01-02) also sends the positioning sentence of the CMO desk in model mode. The same check stops contact details, links and phone-like numbers in it before they leave the server. No extra scope, key or setting.

## Delivery verification

Use the existing WordPress REST connection and Facebook Page permissions. The new owner checks read existing posts, retain the saved evidence on errors and never initiate a new send. No new outbound service or credentials. Local WordPress was exercised on version 7.2. Meta responses remain mocked or simulated. Revalidate live provider access, version support and permissions before enabling. [Decision 0024](adr/0024-publishing-recovery.md).

## Workspace and rule preview

No new provider or secret is needed. The weekly preview uses existing workspace records and local date calculations. It makes no AI, CRM, mail or publishing calls. See [decision 0025](adr/0025-workspace-and-rule-preview.md).

## Conditional weekly drafts

Conditional checks use the workspace database only. No new integration, credentials or provider permission is required. A skipped run does not invoke content generation or publishing.

## Local quote email follow-up

Quote follow-ups reuse the local Mailpit adapter at 127.0.0.1:58025. Only synthetic addresses ending in `@example.test` are accepted. No live mail API, CRM credentials or provider transport has been added. See [decision 0027](adr/0027-local-followup.md).

## Custom webhook and private reports

The owner chose a custom webhook. The default receiver is local. No vendor-specific API, price plan or OAuth scopes apply. A custom server can implement the [versioned contract](adr/0028-crm-reports.md). The optional external test switch defaults to false. The HTTPS path has no live acceptance evidence. Weekly reports use local aggregate data and require no external service.

## Inbox automation and launch preparation

The inbox uses synthetic samples and an optional local-only signed HTTP receiver. No social or email account is connected. Suggestions are local templates. [Decision 0029](adr/0029-inbox.md). The launch checklist performs no network requests.

## Production rehearsal

Local pilot checks use Mailpit and a local database copy. No external provider is connected by the rehearsal. Production SMTP, billing, alerts and offsite restore evidence remain open.

## Supervised client rehearsal

Client pilot uses the local demo owner guard and synthetic inputs. No provider, new scope, outbound invitation, payment or live approval. The cost worksheet reads a local file only.

## Local release review

Local automation download, API documentation and offline messaging use no additional providers or scopes. The server hides the download outside the existing local automation guard. No live provider access was tested.

## B2B and B2C performance

The monthly performance dashboard has no external dependencies or automatic attribution. It uses owner-provided totals. The pilot:check command evaluates signup settings offline. It does not turn on registration or contact providers.

## Sales CRM

Sales records are owner-entered. The signed JSON preview covers local batch approval and retries only. No bank, commerce platform or payment provider sends or receives data through this feature. Existing follow-up and CRM withdrawal paths retain their provider restrictions. See [Sales CRM](qa/SALES.md).

## Ad formats

Read on 2026-12-30. The previews apply these limits locally. No ad account, scope, credential or fee is involved, and the app has no route that sends an ad. Check the pages again before anybody builds a live adapter.

| Format                       | Limits in the preview                                                                                                           | Source                                                                                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Search, responsive ad | 3–15 headlines of 30 characters and 2–4 descriptions of 90. Double-width characters count twice                                 | [Google Ads Help](https://support.google.com/google-ads/answer/7684791?hl=en) and [API guide](https://developers.google.com/google-ads/api/docs/responsive-search-ads/create-responsive-search-ads) |
| Meta feed, image             | Recommended headline 27 and primary text 50–150 characters. Longer text is allowed and may be cut off, so the page shows a note | [Meta ads guide](https://www.facebook.com/business/ads-guide/update/image/facebook-feed/link-clicks)                                                                                                |
| LinkedIn feed, single image  | Headline up to 200, recommended 70. Introduction up to 600, recommended 150                                                     | [LinkedIn Help](https://www.linkedin.com/help/linkedin/answer/a426534)                                                                                                                              |

Another LinkedIn page names 3,000 characters for the introduction. The preview uses the lower limit.

## Ad cost files

The importer reads columns named Day or Date, Campaign, Cost, Amount spent or Spend, and optional Currency, Impressions and Clicks. Google shows impressions as "Impr." in [its column list](https://support.google.com/google-ads/answer/2454071?hl=en-AU). No official page was found that fixes the exact CSV headers or the total row of an export, so test one real file from each platform before the pilot. A file with unknown headers is refused with a message.

## Live connections - 2026-12-30

This section replaces the simulator notes above for a live server. All pages were read on 2026-12-30. The adapters follow the documentation and are tested with recorded answers. **No real account was used.** The owner list is in [OWNER-CHECKLIST.md](OWNER-CHECKLIST.md).

### Website platforms

Shares of all websites, from two secondary reports ([Search Engine Journal](https://www.searchenginejournal.com/cms-market-share-trends-top-content-management-systems-nov-2026/596729/), [Colorlib](https://colorlib.com/wp/cms-market-share/)): WordPress about 38 to 39%, Shopify 5.5%, Wix 4.1%, Squarespace 2.4%, Joomla 1.0%, Webflow 0.8%, Drupal 0.7%.

| Platform    | Access                                                            | Limits that matter                                                                                                                                                                                  |
| ----------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WordPress   | Application Password of an Author                                 | See the WordPress sections above                                                                                                                                                                    |
| Shopify     | Admin GraphQL 2026-10, client credentials, read and write content | The token lasts 24 hours and works only when app and store share one Dev Dashboard organization. Admin-made custom apps cannot be created since 2026-01-01. Shopify loads the image from an address |
| Webflow     | Data API v2, site token with sites:read, cms:read, cms:write      | Five tokens per site. A token ends after 365 days without use. Images up to 4 MB. The collection needs a rich text field and no other required field                                                |
| Ghost       | Admin API key of a custom integration                             | Ghost(Pro) needs the Publisher plan or higher. Without a matching author the owner is the author                                                                                                    |
| Wix         | API key and account ID                                            | Needs Wix Blog and an own domain. A free wixsite.com address cannot be verified                                                                                                                     |
| Squarespace | None                                                              | [No public interface for blog posts was found](https://rightblogger.com/blog/squarespace-for-blogging). Export the approved HTML                                                                    |

A hosted website cannot take the proof file, so Brand Hub also accepts a DNS TXT record at `_growthpilot.<host>`. Pages of website builders are large, so the scan now reads up to 2 MB for each page instead of 256 KiB.

### Social networks

| Network         | Access                                                                                                              | Review before customers may use it                                                                                                                     | Sign-in lasts                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| Instagram       | Graph v27.0 with Facebook Login: instagram_basic, instagram_content_publish, pages_show_list, pages_read_engagement | Business verification and App Review. The account must be professional and linked to a Page. The documentation gives both 50 and 100 posts in 24 hours | No end date                            |
| Threads         | threads_basic, threads_content_publish                                                                              | App Review. 250 posts in 24 hours. From 2027-03-22 only public profiles of adults                                                                      | 60 days, renewed by the worker         |
| LinkedIn Page   | Community Management API, version 202611: rw_organization_admin, w_organization_social, r_organization_social       | Development tier, then Standard tier with a screen recording. Only super admins can connect                                                            | 60 days, then the owner signs in again |
| Google Business | business.manage, My Business API v4 local posts                                                                     | Access application with a verified profile that is at least 60 days old and a website. A quota of 0 means not approved, 300 means approved             | Until it is removed                    |
| Pinterest       | API v5: boards and pins, read and write, user_accounts:read                                                         | With Trial access only the creator sees the Pins. Standard access needs a video                                                                        | 60 days, renewed by the worker         |

Prices were not found for any of these interfaces. Check them again at the application.

### Card payments

| Provider      | Finding on 2026-12-30                                                                                                                                                                                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Polar, chosen | [Pays out to Bangladesh](https://polar.sh/docs/merchant-of-record/supported-countries) through Stripe Connect Express. [Marketing and AI content tools are restricted](https://polar.sh/docs/merchant-of-record/acceptable-use) and need a review. Starter fee 5% and 50 cents, 1.5% more for cards from outside the US, 15 dollars for a dispute |
| Lemon Squeezy | [Closes on 2027-03-31](https://docs.lemonsqueezy.com/migration) and takes no new stores. This settles the open question above                                                                                                                                                                                                                     |
| Paddle        | [Does not accept automated social media marketing](https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle)                                                                                                                                                                                                     |

Polar is now the second choice, see [Stripe](#monthly-plans-with-stripe).

## Monthly plans with Stripe

Read on 2026-12-31. Fields and values were also compared with [the published API description](https://github.com/stripe/openapi).

| Point         | Finding                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Countries     | Bangladesh is not in [the list](https://stripe.com/global). [Payouts](https://docs.stripe.com/payouts) mention it only for accounts of a Connect platform in another country. [Atlas](https://docs.stripe.com/atlas) sets up a US company for 500 dollars once. Its pages do not say whether residents of Bangladesh are accepted                                                         |
| Business type | [The restricted list](https://stripe.com/legal/restricted-businesses) of 2026-09-22 does not name marketing software, automation of social media or AI text. It forbids trials with unclear or hidden prices, so every page here names the price and the day of the first payment                                                                                                         |
| Price         | [US rates](https://stripe.com/pricing): 2.9% and 30 cents, 1.5% more for foreign cards, 1% for conversion, 0.7% for subscriptions                                                                                                                                                                                                                                                         |
| Taxes         | Stripe is not the seller. Managed Payments, where it is, does not list Bangladesh as a business location either                                                                                                                                                                                                                                                                           |
| Access        | A secret key. A restricted key needs write access to customers, checkout sessions, subscriptions, subscription schedules, prices, products and the customer portal, and read access to invoices, invoice payments and webhook endpoints                                                                                                                                                   |
| Version       | [2026-12-16.endive](https://docs.stripe.com/api/versioning), sent with every request                                                                                                                                                                                                                                                                                                      |
| Messages      | [Webhooks](https://docs.stripe.com/webhooks) can come twice and in any order. A failed one is repeated for up to three days with a live key. Signature: HMAC-SHA256, valid for five minutes                                                                                                                                                                                               |
| Trial         | The first invoice after a trial is paid about one hour after the end. [The rules of the card networks](https://docs.stripe.com/billing/subscriptions/trials/manage-trial-compliance) are the duty of the owner. Stripe sends a reminder 7 days before the end, or at the start of a shorter trial, when "Link to a Stripe-hosted page" is selected in the Dashboard. A sandbox sends none |
| State here    | Checked against [stripe-mock](https://github.com/stripe/stripe-mock) 0.208 and a small copy of Stripe in the tests. **No Stripe account was used, no real or test payment was made**                                                                                                                                                                                                      |

## Workflow and retention review

Retention produces internal assignments only. The worker uses CRM dates and the workspace timezone. Neither a purchase nor owner approval is consent to marketing. No provider switches, keys or paid services were enabled in this review.

## Expo notifications, read on 2026-12-30

| Point      | Finding                                                                                                                                                                                                                                                                     |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interface  | [Expo push service](https://docs.expo.dev/push-notifications/sending-notifications/): POST https://exp.host/--/api/v2/push/send with up to 100 messages of 4 KiB each. Receipts follow about 15 minutes later and stay for 24 hours. 600 messages a second for each project |
| Access     | An access token of the Expo account. Enhanced push security has to be switched on there, otherwise anybody who knows a push address can send to it                                                                                                                          |
| Data       | Expo, Apple and Google can read a message. It holds the kind of news and three identifiers, never a client, title or text                                                                                                                                                   |
| Needs      | A signed app, an Apple developer account with a push key and a Firebase project for Android. Remote notifications need a development build                                                                                                                                  |
| Price      | The page names no price for sending. Check it again before the launch                                                                                                                                                                                                       |
| State here | Adapter with recorded answers only. No message was sent                                                                                                                                                                                                                     |

The app functions for the browser, secure store, hash and monorepo were read in the SDK 58 documentation on 2026-12-31. [Phone app guide](MOBILE.md).

## Workflow branches and mobile reliability

No live adapters were opened. The latest phone tests exercised local sign-in, device sessions and browser handoff, with local test data for billing, redirects, approved images and the mail queue. Expo push, production OAuth, store identity and live billing still need separate verification.

## Transactional email with SendPulse

Read on 2026-12-31. Decision: [0044](adr/0044-transactional-email.md). One real email to the owner's own address was accepted by SendPulse on port 2525. Its arrival and the shown sender are not confirmed yet.

Checked again on 2027-01-01 without sending: SendPulse accepts the login on ports 465, 587 and 2525. The domain has one SPF record that names SendPulse, a DKIM record and DMARC with `p=none`. A sign-up on the preview was confirmed with an emailed code.

| Topic         | What SendPulse says                                                                                                                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login         | [SMTP > Dashboard > Connection using server settings](https://sendpulse.com/knowledge-base/smtp/setup-smtp-server). The password is made there and shown once                                                                                             |
| Ports         | The same page names 465 and 2525 for SSL and 587 for TLS. Observed on smtp-pulse.com: 465 is encrypted from the start, 587 and 2525 switch with STARTTLS. The certificate was valid. 465 and 2525 both work with our settings                             |
| Sender        | An own domain. Addresses of free services such as Gmail are refused. The test plan replaces the sender and puts "For development purposes only" before each subject until a domain is verified                                                            |
| Domain        | [SPF](https://sendpulse.com/knowledge-base/smtp/how-create-spf-record) and [DKIM](https://sendpulse.com/knowledge-base/smtp/how-can-you-configure-dkim-sendpulse-smtp) records are created under SMTP > Settings > Domain settings                        |
| Approval      | Older accounts need a profile that a person reviews, usually within 24 hours                                                                                                                                                                              |
| Free plan     | [12,000 emails a month](https://sendpulse.com/prices/smtp), [50 an hour and 400 a day](https://sendpulse.com/knowledge-base/smtp/limits), up to 1 MB each. The features page says there is no daily limit, so ask support                                 |
| History       | [SMTP > Sending history](https://sendpulse.com/knowledge-base/smtp/own-domain-email-cloudflare) shows the delivery status of each email. The answer to the app says "message queued" only                                                                 |
| Paid          | From $15 for 10,000 emails, or $74.85 a month for 100,000                                                                                                                                                                                                 |
| Too fast      | Code 451. The helper reports it as retryable                                                                                                                                                                                                              |
| Link tracking | [On by default in new accounts](https://sendpulse.com/knowledge-base/smtp/track-statistics-smtp). Links in HTML then lead through a SendPulse address. Turn it off under SMTP > Settings > General, because our emails contain sign-in and password links |

Not read: the pages about webhooks and bounce limits. The product does not record bounces or complaints. Check them in the SendPulse account. SendPulse becomes a processor of recipient addresses and contents, so the privacy text has to name it.

## Pictures in Cloudflare R2

Read on 2026-12-31. Decision: [0045](adr/0045-picture-storage.md). No account of the owner was used yet.

| Topic         | What Cloudflare says                                                                                                                                                                                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Address       | [https://ACCOUNT_ID.r2.cloudflarestorage.com](https://developers.cloudflare.com/r2/api/s3/api/) with the region auto. Buckets for the EU, the US and FedRAMP have their own address. The place is fixed when the bucket is made                                                                                   |
| Token         | [R2 > Manage API Tokens](https://developers.cloudflare.com/r2/api/tokens/). "Object Read & Write" can be limited to one bucket. Both keys are shown once. A change takes up to a minute                                                                                                                           |
| Start         | R2 has to be subscribed to before a token can be made. Whether that needs a card is not stated                                                                                                                                                                                                                    |
| Price         | [Free each month](https://developers.cloudflare.com/r2/pricing/): 10 GB, 1 million writes and lists, 10 million reads. After that $0.0185 for each GB and month from 2027-01-01 for new subscriptions, $4.50 for a million writes, $0.36 for a million reads. Removing files and traffic to the internet are free |
| Limits        | One write a second for the same name, 5 GiB in one request. We use each name once and send at most a few MB                                                                                                                                                                                                       |
| Safety        | Private unless a public address is switched on. Encrypted at rest. Reads show a write at once. No older versions of a file                                                                                                                                                                                        |
| Backup copies | rclone 1.59 or newer with the provider Cloudflare                                                                                                                                                                                                                                                                 |

Each upload is one write, and each display of a picture is one read for the photo and one for the logo. The hourly backup lists both buckets, and each list of 1,000 pictures counts as a write.

## Google reviews and profile numbers

Read on 2027-01-01. Decision: [0049](adr/0049-google-reviews.md). All calls are in `packages/providers/business-profile.ts` and use the connected Google Business channel. No call to a real profile was made yet.

| Topic         | What Google says                                                                                                                                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reading       | [accounts.locations.reviews](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews), version 4.9, up to 50 reviews a page. Only for a verified location |
| Answering     | PUT and DELETE of [reply](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews/updateReply), up to 4096 bytes. One answer for each review              |
| Profile       | [locations.get](https://developers.google.com/my-business/reference/businessinformation/rest/v1/locations/get) needs a readMask                                                          |
| Numbers       | [Business Profile Performance API](https://developers.google.com/my-business/reference/performance/rest), one value a day. The last days arrive later                                    |
| Access        | The scope business.manage and Google's Basic API Access, the same application as for posts                                                                                               |
| What may come | A Business Profile Reviews API exists as an alpha version. No end is announced for version 4.9                                                                                           |
| Asking rules  | [No reward, no pressure and no choice of happy customers only](https://support.google.com/contributionpolicy/answer/7400114)                                                             |

## Emails to customers in the US

Read on 2027-01-01: the [CAN-SPAM guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) of the FTC. Decision: [0051](adr/0051-customer-emails.md).

- A street address, a registered PO box or a registered private mailbox has to be in every email. So has a clear word that the email is advertising.
- The way to stop has to work for at least 30 days, on one page, without a fee and without more data than the email address. The stop counts within 10 business days. Ours counts at once and the link does not expire.
- The page names up to USD 53,088 for each email that breaks the rules. That amount was written in 2024 and may be higher now.
- Not read: the laws of other countries. Canada, the UK and the EU have stricter rules.

## Logos of channels and website systems

Added on 2027-01-01. Decision: [0054](adr/0054-landing-funnel.md). The shapes are in `packages/ui/lib/brands.ts`. They come from [simple-icons](https://github.com/simple-icons/simple-icons) 16.42, which gives its files away under CC0. That version has no LinkedIn logo any more, so this one comes from 13.21. Google is drawn in its four colors.

CC0 covers the drawing, not the trademark. We use each logo only to name the channel or system, in its own shape and colors, and never as a sign of a partnership. Each company has its own rules and can change them. Read them before a public launch:

| Company         | Rules                                                                                                                                                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Meta            | [Facebook](https://www.meta.com/brand/resources/facebook/logo/), [Instagram](https://www.meta.com/brand/resources/instagram/instagram-brand/), [Threads](https://www.meta.com/brand/resources/instagram/threads/) |
| LinkedIn        | [Brand policies](https://brand.linkedin.com/policies)                                                                                                                                                             |
| Google          | [Brand resource center](https://partnermarketinghub.withgoogle.com/brands/google/overview/)                                                                                                                       |
| Pinterest       | [Brand guidelines](https://business.pinterest.com/en/brand-guidelines/)                                                                                                                                           |
| WordPress       | [Trademark policy](https://wordpressfoundation.org/trademark-policy/)                                                                                                                                             |
| Website systems | [Shopify](https://www.shopify.com/brand-assets), [Webflow](https://brand-at.webflow.io/), [Ghost](https://docs.ghost.org/logos), [Wix](https://www.wix.com/about/design-assets)                                   |

## Follow-up emails and CRM receivers, read on 2027-01-01

Decision: [0055](adr/0055-live-follow-ups.md). No new provider. The emails go through the mail server of the section above.

| Topic               | What the source says                                                                                                                                                                                                                    | Here                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Login of the domain | [Google](https://support.google.com/a/answer/81126) asks all senders for SPF or DKIM and a TLS connection, and senders of more than 5,000 messages a day to Gmail for SPF, DKIM and DMARC                                               | DNS of the owner, see part ক of the [list](OWNER-CHECKLIST.md)        |
| Spam reports        | The same page: stay below 0.10% and never reach 0.30%                                                                                                                                                                                   | Two steps of permission. The rate is shown in Google Postmaster Tools |
| Unsubscribe         | The same page: above 5,000 a day, marketing and subscribed messages need one-click unsubscribe and a visible link                                                                                                                       | Both are in every follow-up email, at any volume                      |
| The button          | [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058.html): two headers, both inside the DKIM signature, one HTTPS address that names the person, no redirect. The POST carries no cookies and should be multipart, or may be a short form | Done, except the signature, which the mail provider makes             |
| CRM receiver        | Any system that takes an HTTPS POST with JSON. No vendor API, scope or price                                                                                                                                                            | [Contract](adr/0028-crm-reports.md)                                   |
