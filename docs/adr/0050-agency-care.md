# 0050 • Waiting approvals and weekly client emails

Agencies lose time to approvals that nobody gives and to reports that nobody opens.

**A reminder, then a second person.** The owner sets after how many days the reviewer is reminded and who takes over later. Both can be off. Every sign of life starts the wait again, and a post with an open comment waits for the team, not for the reviewer. An approval still counts only for the exact version.

**A weekly email to the client.** Up to five people without an account get the finished report by email, with a link that opens it. A week without any result is skipped. A number that nobody measured is left out and not shown as zero.

**A stop link that lasts.** Each person has a random value of their own in the database. It does not depend on a secret of the server, so it works after a change of secrets. Opening the link stops nothing, because mail scanners open links too. One press on the page does.

**At most once.** A person is marked before the email leaves. A crash can lose one email but never repeat one.

## Consequences

- Migration 0043, the queue jobs `waiting` and `client_report`, the public page `/stop-emails`.
- Live emails need SMTP. Without it the page says so and nothing is sent.
