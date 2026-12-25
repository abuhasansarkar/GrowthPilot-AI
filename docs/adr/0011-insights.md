# 0011 - Tracked links, website events and Search Console

UTM parameters are part of the review snapshot. The reviewer approves the exact address that is later sent, so nothing is added after approval. utm_content is a short hash of the campaign, content version and slot, so each publication has its own link. A database trigger records the link with the review and marks the first publication time. Reviews made before P10 have no tracking and are not guessed.

Website events are signed by the website server with HMAC-SHA256 over the time and the raw body. The key is derived from SESSION_SECRET, the workspace and a version, so it is not stored. Replacing the key raises the version. Rotating SESSION_SECRET changes every key.

An event ID counts once per workspace. The same ID with the same content is a duplicate. The same ID with different content is refused. The schema accepts no form content, so names, emails and messages cannot be stored by mistake.

A lead goes to the last tracked visit in the seven days before it, for the same consented visitor. All four UTM parameters must match a known link. Otherwise it is unattributed, with the reason. An earlier visit from another link is an assist and is shown apart. Without consent no visitor is kept, and visits and leads count only in totals. Visitor IDs are hashed and cleared after about eight days. The report never says that a post caused a lead.

Search Console is read-only and has its own authorization, separate from sign-in. Only properties that cover a verified website of the workspace can be chosen. Days are imported one at a time as Google recommends, final data only. Daily totals come from their own query because page and query rows are incomplete. CTR is clicks divided by impressions. Position is weighted by impressions. A zero denominator shows Unavailable.

Numbers from before measurement began are shown as missing, not as zero. Revoked access or a late sync keeps the saved numbers and marks them stale.

Google Analytics is deferred.
