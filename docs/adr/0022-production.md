# 0022 - Production server

The owner asked on 2026-12-27 for everything that still separated the local preview from a product that can be sold, the target the handbook calls Sellable v1. This record covers the software. It does not authorize a release. No live system was changed.

## Decision

- **One server.** Caddy, web, API, worker, monitor, backup, PostgreSQL and Redis run from one compose file. A second server is worth its cost only after customers arrive. The app reads all addresses from settings, so PostgreSQL and Redis can move to managed services.
- **Settings are checked before start.** A server with a missing key, a placeholder or an address without HTTPS does not start. The message names the setting and never prints its value. Demos are refused outside local mode.
- **WordPress on the customer's own site.** Only an address that the workspace has verified can be connected, with an Application Password of a user who is not an administrator. The login is encrypted with a key bound to the workspace and the site. Scheduled articles are published by the worker. The older staging route stays for tests.
- **Provider flags.** `META_LIVE` and `GSC_LIVE` open Facebook and Search Console to every workspace. They stay off until Meta and Google approve the app.
- **Keys rotate without a gap.** A setting may hold the new and the old key. One command writes every stored login again.
- **Sale by invoice.** An operator command records a paid invoice and starts the plan through the same event table as the sandbox. A card provider can replace it later without a schema change.
- **Deletion is real.** A workspace is erased seven days after the request, which can be withdrawn until then. Requests recorded before migration 0022 have no date and are never erased automatically. Invoice numbers and amounts stay. A restore removes erased workspaces again.
- **Closed sign-up.** By default only listed owners and invited people can create an account.
- **Scripts need a nonce.** The page policy now limits scripts too, which completes the open point of ADR 0021. Every page is therefore rendered per request. Styles still allow inline values, because the interface libraries set them on elements. Parts that load later get the same nonce from apps/web/instrumentation-client.ts.
- **Errors have a code.** The customer sees a code and the log holds the type, the place and the same code. Messages are left out, because they can quote customer data.

## Left out, with the reason

- **Card payments.** No provider has confirmed in writing that it pays out to this owner's business. See [providers.md](../providers.md). The handbook asks for that check before a choice.
- **S3 for images.** Images live in PostgreSQL inside the encrypted backup. Move them when the database passes about 20 GB. Decided in [0045](0045-picture-storage.md).
- **OpenTelemetry and Sentry.** The log, the error code and the alerts answer the questions of one server. An outside service would also receive customer data and needs an agreement first.
- **Idempotency-Key header.** Revisions, unique keys and leases already prevent a repeated change.
- **Text keys in the whole app.** The product sells in English first. Only public pages use keys.
- **Direct posting to Instagram, LinkedIn, Google Business, Threads and Pinterest.** Each needs its own review by the provider. Until then a live server offers export only.

## Consequences

- An hourly backup can lose up to one hour. The handbook target of 15 minutes needs managed point-in-time recovery.
- One server is one point of failure. An update interrupts the site for some seconds.
- The migration role must be able to bypass row security.
