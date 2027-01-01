import { planStop } from "../../packages/contracts/billing";
import { ForbiddenException } from "@nestjs/common";
import { asOwner } from "../../packages/db/delivery";
import { writable } from "../../packages/db/billing";
import {
  briefingKey,
  gather,
  openAdvice,
  scheduleBriefing,
} from "../../packages/db/strategy";
import { brief, scorecards } from "../../packages/contracts/advice";
import type { Task } from "./automation";
// Reads the records, saves one brief per local day and tells the owner. It decides nothing.
export async function briefingTask(t: Task, now = Date.now()) {
  const workspace_id = t.workspace;
  await asOwner(workspace_id, async (tx, owner) => {
    const lease = {
      ...briefingKey(workspace_id),
      id: t.id,
      lease_token: t.token,
      lease_until: { gt: new Date() },
    };
    if (!(await tx.automation_queue.count({ where: lease }))) return;
    const plan = await tx.briefing_plans.findUnique({
      where: { workspace_id },
    });
    if (!plan?.active) {
      await tx.automation_queue.deleteMany({ where: lease });
      return;
    }
    const stop = async (issue: string) => {
      await tx.briefing_plans.update({
        where: { workspace_id },
        data: { active: false, issue, revision: { increment: 1 } },
      });
      await tx.automation_queue.deleteMany({ where: lease });
    };
    if (!owner.valid || owner.id !== plan.actor)
      return stop("Owner access changed. Turn the brief on again.");
    try {
      await writable(tx, workspace_id);
    } catch (e) {
      if (e instanceof ForbiddenException)
        return stop(planStop("turn the brief on again"));
      throw e;
    }
    const { evidence, timezone } = await gather(tx, workspace_id, now);
    const open = await openAdvice(tx, workspace_id, evidence);
    const content = brief(evidence, scorecards(evidence), open);
    const saved = await tx.briefings.createMany({
      data: [{ workspace_id, day: content.day, content }],
      skipDuplicates: true,
    });
    if (saved.count) {
      await tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${owner.id}],'briefing',${content.headline},NULL)`;
      await tx.access_events.createMany({
        data: [
          { workspace_id, actor: owner.id, action: "strategy_brief_created" },
        ],
      });
    }
    await scheduleBriefing(tx, workspace_id, timezone, plan, now);
  });
}
