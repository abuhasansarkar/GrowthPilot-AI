# 0024 · Delivery evidence and safe recovery

## Decisions

The worker reads the current due time when it owns a lease. An early notice returns to the outbox without consuming an attempt. A successful transport must return evidence for the reviewed destination. The worker checks the Facebook Page ID, mode, kind and receipt, or matches the WordPress origin, media and remote ID. Inconsistent evidence enters the unknown-outcome path. A late result can settle its own immediately interrupted attempt. Older responses cannot replace a later decision. An uncertain result holds scheduled work for manual inspection.

Migration 0023_linked_revision restricts the publication trigger to matching campaign, slot and Studio revision. The same constraint applies to the final permalink lookup. The WordPress link must be HTTPS on the reviewed site, and a simulation link is never substituted into a live Facebook send.

## Recovery

An owner can request a fresh read from the approval queue. Both endpoints recheck workspace membership, outbound restrictions, destination and review version around provider I/O. The current connection gates still apply. Provider calls happen outside database transactions. Only the existing receipt or post ID may be used. Audit history records the decision. No browser-supplied IDs of remote posts are trusted.

- POST /v1/workspaces/{wid}/reviews/wordpress/inspect accepts the local review ID, version and existing auth selection. A verified published post settles a held schedule. An unchanged draft leaves the schedule blocked for an explicit decision. Changed content, access errors or missing evidence keep the hold. Without a known post ID the owner must inspect WordPress manually.
- POST /v1/workspaces/{wid}/reviews/facebook/verify accepts the local review ID and version. It checks a saved receipt against the approved Page and reads the post ID and permalink. Simulation checks only local evidence. A provider ID is evidence of the object being readable at that time. It does not prove public visibility or reach. A missing receipt stays on the existing manual reconciliation path.
- Rate limits accept delta seconds and HTTP dates. A provider delay over one day stops automated retry. A transport failure with unknown acceptance is never blindly repeated.

## Deployment and rollback

Apply migration 0023 before starting the updated worker. No table rewrite or new secrets. For rollback, pause delivery and drain in-flight work. Restore the prior application and worker together. The stricter trigger is backward-compatible and can stay in place. To restore the previous trigger behavior in a reviewed forward migration, use the sync_publications function body from 0011_calendar with CREATE OR REPLACE FUNCTION. Recheck outstanding dependencies and unresolved receipts before resuming. Keep the existing send switches off until approved test destinations are available.
