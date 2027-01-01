import { planNews } from "../../packages/contracts/billing";
import { entitlement, subscribed } from "../../packages/db/billing";
import { asOwner } from "../../packages/db/delivery";
import { done, held, later, type Task } from "./tasks";
// Tells the owner before a plan ends, when it has ended and after a payment
// that failed. Each of these is said once. A change of the plan starts it again.
export async function planTask(t: Task, now = Date.now()) {
  const { workspace: workspace_id } = t;
  await asOwner(workspace_id, async (tx, owner) => {
    if (!(await held(tx, t))) return;
    const row = await tx.subscriptions.findUnique({ where: { workspace_id } });
    const { timezone: timeZone } = await tx.workspace.findUniqueOrThrow({
      where: { id: workspace_id },
      select: { timezone: true },
    });
    const date = (at: number) =>
      new Date(at).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        timeZone,
      });
    const news = row?.deletion_requested
      ? []
      : planNews(
          await entitlement(tx, workspace_id),
          !!row && !!subscribed(row),
          date,
        );
    for (const { kind, text, from, until } of news) {
      if (from > now || until <= now) continue;
      const told = await tx.notices.count({
        where: {
          workspace_id,
          user_id: owner.id,
          kind,
          created_at: { gte: new Date(from) },
        },
      });
      if (!told)
        await tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${owner.id}],${kind},${text},NULL)`;
    }
    const next = Math.min(...news.map((n) => n.from).filter((at) => at > now));
    if (Number.isFinite(next)) await later(tx, t, next);
    else await done(tx, t);
  });
}
