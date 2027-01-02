import { planStop } from "../../packages/contracts/billing";
import { ForbiddenException } from "@nestjs/common";
import { asOwner } from "../../packages/db/delivery";
import { writable } from "../../packages/db/billing";
import { reportKey, snapshot } from "../../packages/db/reports";
import { features } from "../../packages/providers/features";
import { nextWeekly } from "../../packages/contracts/agency";
import type { Task } from "./automation";
export async function reportTask(t: Task, now = Date.now()) {
  if (!features().reports || t.kind !== "report") return;
  const workspace_id = t.workspace;
  await asOwner(workspace_id, async (tx, owner) => {
    const lease = {
      ...reportKey(workspace_id),
      id: t.id,
      lease_token: t.token,
      lease_until: { gt: new Date() },
    };
    if (!(await tx.automation_queue.count({ where: lease }))) return;
    const plan = await tx.report_plans.findUnique({ where: { workspace_id } });
    if (!plan?.next_at) {
      await tx.automation_queue.deleteMany({ where: lease });
      return;
    }
    const { clock, timezone, weekday, next_at: ends_at } = plan;
    const stop = async (issue: string) => {
      await tx.report_plans.update({
        where: { workspace_id },
        data: { issue, next_at: null, revision: { increment: 1 } },
      });
      await tx.automation_queue.deleteMany({ where: lease });
    };
    if (!owner.valid || owner.id !== plan.actor)
      return stop("Check owner access and enable reports again.");
    try {
      await writable(tx, workspace_id);
    } catch (err) {
      if (err instanceof ForbiddenException)
        return stop(planStop("turn reports on again"));
      throw err;
    }
    const workspace = await tx.workspace.findUniqueOrThrow({
      where: { id: workspace_id },
    });
    if (workspace.timezone !== timezone)
      return stop("Workspace time zone changed. Confirm the new schedule.");
    let next_at = ends_at;
    if (ends_at.getTime() <= now) {
      const report = await snapshot(tx, workspace_id, timezone, ends_at, clock);
      const saved = await tx.weekly_reports.createMany({
        data: [
          {
            workspace_id,
            timezone,
            starts_at: new Date(report.from),
            ends_at,
            summary: report.counts,
          },
        ],
        skipDuplicates: true,
      });
      if (saved.count)
        await tx.access_events.createMany({
          data: [
            {
              workspace_id,
              actor: owner.id,
              action: "weekly_report_generated",
            },
          ],
        });
      next_at = new Date(
        nextWeekly(weekday, clock, timezone, ends_at.getTime()),
      );
      await tx.report_plans.update({
        where: { workspace_id },
        data: { next_at },
      });
    }
    await tx.automation_queue.updateMany({
      where: lease,
      data: { next_at, lease_token: null, lease_until: null },
    });
  });
}
