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

## P05

Local templates and Sharp 0.35.6 only. No generative provider, paid translation or external storage. English and Spanish templates cover the generated guidance. Arbitrary manual edits are not machine translated. Other service names retain their approved wording. WordPress, Facebook and Instagram previews use internal editorial caps of 12000, 2000 and 2200 characters including CTA. They are draft previews without account validation. Live links are checked against the latest scan, never fetched on every edit.
