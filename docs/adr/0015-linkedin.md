# 0015 - Local LinkedIn member and company posts

The owner accepted Instagram locally and selected LinkedIn next. Paid validation is pending. This implementation runs behind DEMO_ENABLED without LinkedIn OAuth, provider endpoints, external media URLs or fees.

LinkedIn is a planner channel. A missing count on a legacy brief means zero. Each item enters Studio as a draft. Caption export remains the default. The owner explicitly selects a fictional member or company page before submission. The tracked link, content and author form part of the review snapshot. The client portal identifies the destination as simulated.

The two local social adapters share workspace locking, approval checks, revocation, quota enforcement and receipt verification. They use different profile lists, rendering rules and RLS tables. Local LinkedIn limits are three posts per author per workspace in a rolling day and 3,000 characters including the tracked link. These are fixture rules, not verified provider limits. A text post stores zero image bytes. Studio graphics use a single JPEG with alt text.

A retry compares the saved post, snapshot hash, author and media fingerprint. A changed author needs a matching approval. Reconnecting the same destination preserves its usage. No attempt is made to reconcile a real remote account. A future live adapter requires paid validation, separate permission and account-specific verification.
