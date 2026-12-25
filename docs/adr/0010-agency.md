# 0010 - Client portal, notices and rules

The client portal is a narrower view of the review records, not a copy. It returns only reviews assigned to the signed-in reviewer or owner. It omits cost, team emails and internal identifiers of people. Row policies enforce the assignment again in PostgreSQL.

Notices are written by database triggers in the same transaction as the event, so a rolled back change never notifies anyone. Links carry no token. They open a page that needs sign-in and current membership.

Mail is sent at most once per notice. Notices are marked before sending and unmarked when the mail service refuses. A crash between the two can lose an email, but the in-app notice remains. The default is a daily digest at 09:00 with quiet hours from 21:00 to 07:00 in the workspace time zone.

A batch is the owner's authorization of exact review hashes. It does not replace the reviewer's approval. The worker schedules an item only when it is approved, its hash matches and the authorizing owner still owns the workspace. A changed version needs a new batch. Pausing holds due jobs. Revoking cancels schedules that have not started.

A weekly rule creates drafts and review requests for the next seven days of a plan. It has no way to approve or schedule. Each run is recorded once per due time, and the monthly cap counts drafts from that rule in the local month. When the plan ends, the rule compiles a new four-week campaign from the same brief. A cancelled campaign, a changed plan, missing sources, a removed reviewer or a changed owner pauses the rule with a reason. Drafts are kept.

Timed work uses automation_queue in PostgreSQL with two-minute leases, separate from delivery. It does not need Redis.

Editors can now propose Facebook items for the connected Page and inherit the earlier destination and reviewer when resubmitting. They still cannot choose a reviewer, connect a Page or send.
