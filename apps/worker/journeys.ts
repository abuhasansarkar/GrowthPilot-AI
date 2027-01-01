import { ForbiddenException } from "@nestjs/common";
import { asOwner } from "../../packages/db/delivery";
import { planStop } from "../../packages/contracts/billing";
import { writable } from "../../packages/db/billing";
import { evaluate, key } from "../../packages/db/journeys";
import type { Task } from "./automation";
export async function journeyTask(t: Task, now: number) {
  if (t.kind !== "journey" || t.workspace !== t.subject) return;
  const w = t.workspace;
  await asOwner(w, async (tx, owner) => {
    const lease = {
      ...key(w),
      id: t.id,
      lease_token: t.token,
      lease_until: { gt: new Date() },
    };
    if (!(await tx.automation_queue.count({ where: lease }))) return;
    try {
      if (!owner.valid) throw new ForbiddenException();
      await writable(tx, w);
    } catch (err) {
      if (!(err instanceof ForbiddenException)) throw err;
      const { count } = await tx.journeys.updateMany({
        where: { workspace_id: w, active: true },
        data: { active: false, revision: { increment: 1 } },
      });
      await tx.automation_queue.deleteMany({ where: lease });
      const then = "turn the workflows on again",
        title =
          "Workflows stopped. " +
          (owner.valid
            ? planStop(then)
            : "Check the sign-in of the owner, then " + then + ".");
      if (count)
        await tx.$executeRaw`SELECT notify_members(${w}::uuid,ARRAY[${owner.id}],'automation',${title},NULL)`;
      return;
    }
    await evaluate(tx, w, owner.id, now);
  });
}
