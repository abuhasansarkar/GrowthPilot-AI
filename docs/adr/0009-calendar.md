# 0009 - Scheduled delivery

PostgreSQL holds due times. An outbox row per delivery carries identifiers and timing only. The worker claims due rows with a three-minute lease and SKIP LOCKED, then passes them to BullMQ. Redis can be lost without losing a schedule. A send starts only when the lease token is valid, and the sending state is committed first.

If a lease expires during sending, the result is unknown. The delivery becomes uncertain, the workspace pauses and nothing is resent. Late provider evidence can still confirm it. Only failures that certainly happened before acceptance are retried, at most five times with jitter and any Retry-After value.

Approval covers the planned time. Another time needs confirmation from the assigned reviewer. An owner who is also the reviewer confirms by saving it. Every send rechecks approval, source, reviewer, owner, MFA, Page connection and pause state.

Workers run as the current workspace owner so row policies apply. A separate dispatcher setting exposes outbox rows across workspaces, never content.

WordPress staging credentials are not stored, so live articles cannot publish unattended. Only the simulation can. A Facebook post may wait for the confirmed address of an article, including one published by hand.
