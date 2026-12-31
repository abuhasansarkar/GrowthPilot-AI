# 0043 • Workflow branches and phone retries

## Workflow choices

The owner may define up to three increasing thresholds and distinct instructions above the workflow minimum. The highest matching threshold wins. Below the first threshold, eligible records follow the default task. B2B uses the current opportunity value and B2C uses the net paid order value after refunds. The preview and worker use the same selection function.

All paths share the workflow's delay, seat and approval requirement. Existing designs without branches continue to work. Consent, quiet hours, the weekly limit, opt-out checks and membership checks apply before actions. A pending task whose instructions no longer match is cancelled on evaluation. The approval and completion endpoints recheck eligibility immediately. The existing enrollment prevents sending a second task for the same sale. A new workflow requires an explicit owner decision.

Store the optional array in the existing design JSON. There is no additional migration. Before rolling back to code that cannot read branches, stop workers and restore a compatible backup or deploy a forward fix. Pausing does not make the older schema able to parse a saved branch.

## Session changes

A mobile request carries a token. Any automatic retry must keep its original session. A late authentication refusal from an older session must leave the new one alone. Sign-in, session changes and external receivers do not use the common write replay policy. CRM keeps its required event ID. Uploads use a fresh key for every file.

The duplicate marker is scoped to the person, method, URL and key. A saved answer can be returned only to the original session, with the same MFA state and, where a workspace is named, seat and role. A changed scope receives `409 already_done` and must refresh. Existing cache entries without a matching scope are handled the same way. Cache expiry, a failed operation or a crash before saving the result can still leave uncertainty. Use revisions and verify state before repeating a destructive operation.

For a rollback, retain the session and scope checks. Disable automatic retries in the client if an older server is required. No live credentials, provider writes or store release are part of this change.
