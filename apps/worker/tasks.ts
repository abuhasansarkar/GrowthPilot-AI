import type { Prisma } from "@prisma/client";
type Tx = Prisma.TransactionClient;
// One row of the automation queue while this worker holds its lease.
export type Task = {
  id: string;
  workspace: string;
  kind:
    | "notify"
    | "push"
    | "rule"
    | "batch"
    | "insights"
    | "followup"
    | "crm"
    | "report"
    | "journey"
    | "briefing"
    | "lead"
    | "ask"
    | "waiting"
    | "client_report"
    | "google"
    | "news"
    | "plan";
  subject: string;
  token: string;
};
export const held = async (tx: Tx, t: Task) =>
  !!(await tx.automation_queue.count({
    where: { id: t.id, lease_token: t.token, lease_until: { gt: new Date() } },
  }));
// A newer event clears the token, so its work is never dropped here.
export const done = (tx: Tx, t: Task) =>
  tx.automation_queue.deleteMany({ where: { id: t.id, lease_token: t.token } });
export const later = (tx: Tx, t: Task, at: number) =>
  tx.automation_queue.updateMany({
    where: { id: t.id, lease_token: t.token },
    data: { next_at: new Date(at), lease_token: null, lease_until: null },
  });
