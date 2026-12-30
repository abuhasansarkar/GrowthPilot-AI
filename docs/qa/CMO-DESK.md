# CMO desk guide

Open CMO desk in the menu. It is visible to workspace owners. Tasks are visible to owners and editors.

1. **This week** shows risks, results and the plan for the next seven days, then one scorecard for each market. A dash means that nothing was recorded.
2. Read the evidence under a recommendation. Accept it with a task and a review date, or dismiss it with a reason.
3. **Goals.** Choose a market, a result, a target and 30, 60 or 90 days. The dark line marks the even pace.
4. **Audiences.** Describe a group of buyers without names or contact details. The playbook below links each stage to a tool.
5. **Tests.** Pick two published posts and a number of visitors. Lead rates stay hidden until the last day has passed.
6. **Decisions.** On the review date write what you learned and choose Worked, Mixed or Did not work. Rate the recommendation for specific, factual and useful.
7. **Weekly brief.** Choose a day and time. The brief arrives as a notice.
8. **Tasks.** Assign work to an owner or editor. The assignee marks it as done.

The AI explanation button appears after 20 ratings with medians of 4 or more and only when the model is enabled on the server.

Rollback: turn off the weekly brief in every workspace, or run `DELETE FROM automation_queue WHERE kind='briefing'` as the migration role. An older worker does not know this job and would claim it again and again. Keep the tables of `0033_strategy`.
