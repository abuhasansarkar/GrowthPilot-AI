import type { Prisma } from "@prisma/client";
import { at, nextWeekly } from "../contracts/agency";
import { wall } from "../contracts/calendar";
import { metrics, type Plan, type Digest } from "../contracts/reports";
import { rehearsal } from "../providers/features";
type Tx = Prisma.TransactionClient;
export function priorWeek(end: Date, timezone: string, clock?: string) {
  const local = wall(end.getTime(), timezone);
  const date = new Date(
    Date.parse(local.slice(0, 10) + "T00:00:00Z") - 7 * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  return new Date(at(date, clock ?? local.slice(11), timezone));
}
export async function snapshot(
  tx: Tx,
  workspace_id: string,
  timezone: string,
  end: Date,
  clock?: string,
): Promise<Digest> {
  const from = priorWeek(end, timezone, clock);
  const interval = { gte: from, lt: end };
  const quotes = await tx.conversion_events.count({
    where: {
      workspace_id,
      type: "form_success",
      // Invented requests never count for a real business.
      simulated: rehearsal(),
      received_at: interval,
    },
  });
  const confirmations = await tx.followup_contacts.count({
    where: { workspace_id, confirmed_at: interval },
  });
  const withdrawals = await tx.followup_contacts.count({
    where: { workspace_id, withdrawn_at: interval },
  });
  const updates = await tx.crm_events.count({
    where: { workspace_id, kind: "contact.upsert", created_at: interval },
  });
  return {
    from: from.toISOString(),
    to: end.toISOString(),
    timezone,
    counts: metrics.parse({ quotes, confirmations, withdrawals, updates }),
  };
}
export const reportKey = (workspace_id: string) => ({
  workspace_id,
  subject: "weekly",
  kind: "report",
});
export async function scheduleReport(
  tx: Tx,
  workspace_id: string,
  actor: string,
  plan: Plan,
  timezone: string,
  now: number,
) {
  const key = reportKey(workspace_id);
  const next_at = plan.active
    ? new Date(nextWeekly(plan.weekday, plan.clock, timezone, now))
    : null;
  const data = {
    actor,
    weekday: plan.weekday,
    clock: plan.clock,
    timezone,
    next_at,
    issue: null,
  };
  await tx.report_plans.upsert({
    where: { workspace_id },
    create: { workspace_id, ...data },
    update: { ...data, revision: { increment: 1 } },
  });
  if (!next_at) await tx.automation_queue.deleteMany({ where: key });
  else
    await tx.automation_queue.upsert({
      where: { workspace_id_kind_subject: key },
      create: { ...key, next_at },
      update: { next_at, lease_token: null, lease_until: null },
    });
}
