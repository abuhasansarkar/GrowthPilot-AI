# 0053 • One free trial for each account

The owner decided on 2027-01-01: an account can use the free trial once, for at most 7 days and with one workspace. With a subscription it can have more than one workspace. This closes the open question of [decision 0046](0046-stripe.md).

**What an account can do.**

| The account                                          | A new workspace                                               |
| ---------------------------------------------------- | ------------------------------------------------------------- |
| has never owned one                                  | is allowed and starts the trial: 7 days and 12 credits        |
| owns one in the trial, or one whose plan has ended   | is refused. The page leads to Billing of the workspace it has |
| owns at least one with a running paid plan           | is allowed. It starts without a trial and needs a plan        |
| has deleted its only workspace after using the trial | is allowed. It starts without a trial and needs a plan        |

**The account, not the workspace.** The table `trials` remembers who has had a trial. It is kept when a workspace is deleted, so deleting one never brings the trial back. The app can add a row, but cannot change or remove one.

**Each workspace has its own plan.** Plans and credits always belonged to one workspace, and the prices on our pages say so. So a paid plan opens the door to more workspaces, but does not pay for them. A new one is read-only until its owner chooses a plan for it. Until then the page says "No plan yet".

**A chosen plan is not yet a paid one.** Who chooses a plan during the trial keeps the free days and pays after them. In that time the account is still in its trial, so it has one workspace. "Start today" in Billing ends the trial, takes the payment and allows more workspaces at once.

**The server decides.** The API checks the rule inside the transaction that makes the workspace, and one account makes one workspace at a time. Two requests at the same moment cannot pass together. The refusal is `plan_needed`. The page and the phone app ask `GET /v1/account/allowance` first, so nobody fills in a form for nothing.

**Accounts from before.** Everybody who owns a workspace counts as having had the trial. Running trials go on until their end, and nobody loses a workspace, also with several unpaid ones.

**Not limited.** A person with a second email address is a second account. Requiring a card would make that harder, but the trial needs none by [decision 0046](0046-stripe.md). Being invited to workspaces of others is not counted. A workspace can also be handed to another owner, and it keeps its plan or the end of its trial.
