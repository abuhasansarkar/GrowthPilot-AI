# 0041 • Workflow revocation and enrollment

Keep eligibility and cancellation independent of whether a worker has a future timer. Migration 0037 handles membership changes at the database boundary. An editor can leave without owner permissions, so a narrowly scoped trigger runs as its owner against qualified tables with a fixed search path. It cannot be called directly by the runtime. A role loss pauses only the affected workflows and cancels only pending work. Customer block, removal and email withdrawal triggers operate under the current workspace policy. The triggers do not rewrite old rows at migration time.

Use separate facts for purchase history and eligible triggers. A fully refunded order still counts toward lifetime paid orders. It cannot initiate retention. This matches Sales CRM. The latest eligible order controls the review date. Frequency limits and quiet hours apply to consumer review creation. Human actions remain internal. They neither grant email permission nor enqueue provider delivery.

The worker keeps a single workspace transaction and validates the job lease. Group writes in chunks of 500. For changed schedules update only the specified waiting row IDs in the same workspace. The per-call caches only reuse local calendar instants in the same timezone. No personally identifiable information is retained across requests.

The local benchmark covers initial enrollment, five timed repeat checks and erasure. It is not a multi-tenant capacity guarantee. To roll back, keep the additive cancellation guards on a compatible application build, pause affected workflows first, and review waiting tasks before enabling them again. Completed tasks are preserved.
