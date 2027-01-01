import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { nextWeekly } from "../contracts/agency";
import { shareDays } from "../contracts/office";
import type { MailDesk, MailPlan } from "../contracts/report-mail";
type Tx = Prisma.TransactionClient;
export const linkDigest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
// The secret sits after the hash, so it never reaches a server log or a referrer.
export async function shareReport(
  tx: Tx,
  workspace_id: string,
  report: string,
  days: number,
  origin: string,
) {
  const token = randomBytes(32).toString("hex"),
    now = new Date(),
    expires_at = new Date(now.getTime() + days * 86400000);
  const { id } = await tx.report_shares.create({
    data: {
      workspace_id,
      report,
      digest: linkDigest(token),
      created_at: now,
      expires_at,
    },
  });
  return {
    share: id,
    until: expires_at.toISOString(),
    url:
      origin +
      "/shared-report#" +
      new URLSearchParams({ workspace: workspace_id, id: report, token }),
  };
}
export const mailDays = shareDays;
const key = (workspace_id: string) => ({
  workspace_id,
  kind: "client_report",
  subject: "weekly",
});
export async function runAt(tx: Tx, workspace_id: string, next_at: Date) {
  const job = key(workspace_id);
  await tx.automation_queue.upsert({
    where: { workspace_id_kind_subject: job },
    create: { ...job, next_at },
    update: { next_at, lease_token: null, lease_until: null },
  });
}
export class StoppedPerson extends Error {}
export async function savePlan(
  tx: Tx,
  workspace_id: string,
  actor: string,
  timezone: string,
  { people, active, revision, ...plan }: MailPlan,
  now = Date.now(),
) {
  void revision;
  const known = await tx.client_report_people.findMany({
    where: { workspace_id },
  });
  const refused = known.find((p) => p.stopped_at && people.includes(p.email));
  if (refused) throw new StoppedPerson(refused.email);
  // Somebody who stopped stays on record. Everybody else can simply be removed.
  await tx.client_report_people.deleteMany({
    where: { workspace_id, stopped_at: null, email: { notIn: people } },
  });
  await tx.client_report_people.createMany({
    data: people.map((email) => ({ workspace_id, email })),
    skipDuplicates: true,
  });
  const next_at = active
    ? new Date(nextWeekly(plan.weekday, plan.clock, timezone, now))
    : null;
  const data = { ...plan, actor, timezone, next_at, issue: null };
  await tx.client_report_plans.upsert({
    where: { workspace_id },
    create: { workspace_id, ...data },
    update: { ...data, revision: { increment: 1 } },
  });
  if (next_at) await runAt(tx, workspace_id, next_at);
  else {
    await tx.automation_queue.deleteMany({ where: key(workspace_id) });
    await tx.client_report_people.updateMany({
      where: { workspace_id },
      data: { report: null },
    });
  }
}
export async function readPlan(
  tx: Tx,
  workspace_id: string,
): Promise<MailDesk> {
  const plan = await tx.client_report_plans.findUnique({
    where: { workspace_id },
  });
  const people = await tx.client_report_people.findMany({
    where: { workspace_id },
    orderBy: [{ added_at: "asc" }, { email: "asc" }],
  });
  const { timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { timezone: true },
  });
  return {
    plan: {
      revision: plan?.revision ?? 0,
      active: !!plan?.next_at,
      weekday: plan?.weekday ?? 1,
      clock: plan?.clock ?? "09:00",
      note: plan?.note ?? "",
      sales: plan?.sales ?? false,
      people: people.flatMap((p) => (p.stopped_at ? [] : [p.email])),
    },
    timezone: plan?.next_at ? plan.timezone : timezone,
    next: plan?.next_at?.toISOString() ?? null,
    last: plan?.sent_at?.toISOString() ?? null,
    issue: plan?.issue ?? null,
    history: people.map((p) => ({
      email: p.email,
      sent: p.sent_at?.toISOString() ?? null,
      stopped: p.stopped_at?.toISOString() ?? null,
    })),
  };
}
// Pressing it again changes nothing and gives the same answer.
export async function stopReports(
  tx: Tx,
  workspace_id: string,
  id: string,
  stop_token: string,
) {
  const where = { workspace_id, id, stop_token };
  const { count } = await tx.client_report_people.updateMany({
    where: { ...where, stopped_at: null },
    data: { stopped_at: new Date(), report: null },
  });
  return count > 0 || !!(await tx.client_report_people.count({ where }));
}
