# 0035 • CMO desk, decisions and tasks

The desk answers four questions from saved records: what needs attention, what is working, what to do next and whether the last decision worked. `recommend()` in `packages/contracts/advice.ts` is a pure function over one `Evidence` object. Each rule returns the numbers behind it, one next step, a link to the tool, the approval it needs, an impact from 1 to 3, a confidence level and a 30, 60 or 90 day phase. No rule runs without a record, and a missing number shows as a dash instead of zero.

**Decisions.** Accepting stores a copy of the recommendation with its evidence, the value before the decision, an optional task and a review date. On the review date the owner records whether it worked. The desk then shows the same metric for the period after the decision and says that other things can change it. An answered recommendation returns next month at the earliest.

**Goals** cover 30, 60 or 90 days with one open goal for each metric, market and overlapping period. The expected value is a straight line. The desk calls it a pace, not a forecast. Leads and visits carry no market, so both markets share them.

**Tests** compare two published posts. The design is fixed at the start, the start date cannot be in the past, and lead rates stay hidden until the last day has passed. Only consenting visitors who opened one of the two posts count. The result needs the planned number of visitors and at least five leads and five other visitors on each side, then a two-sided 5% threshold. Visitors choose the post themselves, so the page calls the result a hint.

**AI explanation.** The rules never call a model. A model may only summarize up to three open recommendations. It stays off until 20 ratings reach a median of 4 for specific, factual and useful, and until the existing model switches, daily budget and quota allow it. The input holds totals only. The answer is rejected when it contains a number that is not in the input, an unknown recommendation, a link or a promise. Each attempt writes an audit event with tokens and estimated cost. Stubbed tests cover the path. No live model has been called.

**Weekly brief.** The worker saves one brief for each local day and adds one notice. It stops when the owner changes or the workspace is read-only.

**Tasks** belong to an owner or editor and have a due date. An editor sees and completes only assigned tasks. A task from a decision carries the title and step, never sales figures.

Migration `0033_strategy` adds seven tables with forced row policies for the owner, plus a read and complete policy for the assigned editor.
