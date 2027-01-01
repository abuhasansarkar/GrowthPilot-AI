import { reminders, waitingFor } from "../../packages/contracts/leads";
import { asOwner } from "../../packages/db/delivery";
import { noticeTitle, tell } from "../../packages/db/leads";
import { readDesk } from "../../packages/db/reputation";
import { done, held, later, type Task } from "./tasks";
// Tells the owner again after an hour, a day and three days without an answer.
export async function leadTask(t: Task, now = Date.now()) {
  const { workspace: workspace_id, subject: id } = t;
  await asOwner(workspace_id, async (tx, owner) => {
    if (!(await held(tx, t))) return;
    const row = await tx.quote_requests.findFirst({
      where: { workspace_id, id },
    });
    const due = row && reminders[row.reminded];
    if (!row || row.state !== "new" || row.erased || !due) {
      await done(tx, t);
      return;
    }
    const waited = now - row.received_at.getTime();
    if (waited < due) {
      await later(tx, t, row.received_at.getTime() + due);
      return;
    }
    // A worker that was away does not repeat every missed step.
    const reminded = reminders.filter((ms) => ms <= waited).length;
    await tx.quote_requests.update({
      where: { workspace_id_id: { workspace_id, id } },
      data: { reminded },
    });
    await tell(
      tx,
      workspace_id,
      owner.id,
      "lead_waiting",
      noticeTitle(row) + ", for " + waitingFor(waited),
    );
    const next = reminders[reminded];
    if (next) await later(tx, t, row.received_at.getTime() + next);
    else await done(tx, t);
  });
}
// A few days after a job was won. Said once, and only if the review link is saved.
export async function askTask(t: Task) {
  const { workspace: workspace_id, subject: request } = t;
  await asOwner(workspace_id, async (tx, owner) => {
    if (!(await held(tx, t))) return;
    const row = await tx.quote_requests.findFirst({
      where: { workspace_id, id: request, state: "won", erased: false },
    });
    const { people, setup } = await readDesk(tx, workspace_id);
    // Blocked customers and people who were asked before are not in question.
    if (
      row &&
      setup.link &&
      people.some((p) => p.request === request && !p.ask)
    )
      await tell(tx, workspace_id, owner.id, "ask", noticeTitle(row));
    await done(tx, t);
  });
}
