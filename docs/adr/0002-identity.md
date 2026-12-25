# 0002 · Identity and workspace access

Use Better Auth with PostgreSQL database sessions and the TOTP plugin. Leave session cookie caching off. Only verified users can use private routes. Revoke pre-enrollment sessions when MFA becomes active. Only users with MFA can create a workspace or receive ownership. The current owner must reenter their password. The local Redis limit allows five transfer checks per user per minute and fails closed during an outage.

One payer organization owns a set of workspace records. Workspace ownership is a separate role. Transferring a brand leaves the payer unchanged. Membership is the access grant, so no separate grants table is needed yet. Removal deletes the membership and keeps an access event. Role changes and revocations apply on the next API request. A client-side choice of workspace ID never grants access.

Each operation uses transaction-local actor and workspace settings. PostgreSQL filters profile reads by membership and team rows by scope. The service verifies the caller's role before using the scoped team rows. Serialize access changes per workspace with a transaction advisory lock. A partial unique index and deferred trigger preserve one owner through transfer. The two P00 profiles have no organization and remain public, fictional samples only.

Invitation links contain an opaque secret in a fragment. Only its digest is stored in PostgreSQL. Require a verified matching email and an unexpired, unused, uncanceled row. Sending another link replaces an earlier pending link. A Mailpit failure returns an explicit error after the transaction. Cancel or resend from Team access. Production identity startup is blocked until an approved mail service is configured.
