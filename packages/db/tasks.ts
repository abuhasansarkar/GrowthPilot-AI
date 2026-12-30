import { randomUUID } from "node:crypto";
import type { Prisma, office_tasks } from "@prisma/client";
import type { Task } from "../contracts/office";
type Tx = Prisma.TransactionClient;
export const taskView = (t: office_tasks): Task => ({
  id: t.id,
  revision: t.revision,
  title: t.title,
  note: t.note,
  assignee: t.assignee,
  due: t.due,
  decided: !!t.decision,
  done: t.done_at?.toISOString() ?? null,
});
// The database skips a notice to the person who assigned the task.
export async function tell(
  tx: Tx,
  workspace_id: string,
  assignee: string,
  text: string,
) {
  const seat = await tx.memberships.findFirst({
    where: { workspace_id, id: assignee },
    select: { user_id: true },
  });
  if (seat)
    await tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${seat.user_id}],'task',${text},NULL)`;
}
export async function assign(
  tx: Tx,
  workspace_id: string,
  task: Pick<office_tasks, "title" | "note" | "assignee" | "due"> & {
    id?: string;
    decision?: string;
  },
) {
  const { count } = await tx.office_tasks.createMany({
    data: [{ id: randomUUID(), ...task, workspace_id }],
    skipDuplicates: true,
  });
  if (count)
    await tell(
      tx,
      workspace_id,
      task.assignee,
      "Task due " + task.due + ": " + task.title,
    );
  return count;
}
