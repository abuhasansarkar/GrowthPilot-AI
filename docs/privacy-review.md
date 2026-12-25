# P12 engineering privacy review

Scope is the private development system. Public release requires qualified review for applicable jurisdictions, consent, processor agreements, transfers, subprocessors and billing retention.

- Account records, MFA and sessions remain in PostgreSQL. Mailpit is shared local test infrastructure. Use fictional accounts only. Test captures can contain synthetic addresses. Inspect every artifact before sharing.
- Brand sources, assets, review history and campaign drafts can include customer data. Keep database, backups, logs and CI artifacts private. Restrict access to the workspace and authorized operators.
- The operator monitor records counts without routes, raw request bodies, cookies or user identifiers. Existing job logs can contain internal IDs. Limit access and redact incident copies.
- Export is a scoped JSON download, excluding media binaries. A deletion request records intent only. Cross-store deletion, backup tombstones and provider erasure remain unverified. Maintain an independent deletion register and check restored data before permitting access.
- Proposed retention pending approval is 30 days for operational logs and backups, 24 hours for temporary exports and seven days for expired invitations. Confirm accounting exceptions before deleting billing records. No automatic retention policy is claimed.
- Before launch validate HTTPS and secure cookies, OAuth redirects, encryption and key rotation, CSRF, upload and storage restrictions, egress filtering, provider scopes, live consent and revocation. No production privacy or compliance sign-off has been granted.
