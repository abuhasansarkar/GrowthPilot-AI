# 0014 - Instagram simulator first

The owner accepted P12 locally and requested local-only P13 while paid validation is pending. Start with the first pending channel in the plan. No live adapter or OAuth code, credentials, external API, scheduling or cost. Defer the next adapter until this one is reviewed.

A workspace owner can select one of two fictitious professional profiles. A review defaults to export and binds an explicitly selected handle into the immutable approval snapshot. The workspace lock serializes profile changes, approvals, quota checks and posts. The simulator writes a local JPEG, caption with tracked CTA, alt text and snapshot hash in the same transaction as its audit entry and delivery receipt. Replays verify the persisted post instead of generating a new one.

The demo ceiling of three posts per handle per workspace over 24 hours is a test fixture. It does not describe Meta quotas. Revocation prevents simulation and verification until reconnect. Existing approvals remain tied to the original handle and usage survives reconnect. A live adapter requires separate account identity, consent, media transfer, reconciliation and access verification.
