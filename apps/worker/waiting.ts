import type { Review } from "../../packages/contracts/review";
import { chase, waitingTitle } from "../../packages/contracts/waiting";
import { asOwner } from "../../packages/db/delivery";
import { giveReview, readRules } from "../../packages/db/waiting";
import { done, held, later, type Task } from "./tasks";
// Looks at the open posts of one workspace once a day while there are any.
export async function waitingTask(t: Task, now = Date.now()) {
  const { workspace: workspace_id } = t;
  await asOwner(workspace_id, async (tx, owner) => {
    if (!(await held(tx, t))) return;
    const rows = await tx.reviews.findMany({
      where: { workspace_id, state: "in_review" },
      orderBy: { updated_at: "asc" },
      take: 500,
    });
    if (!rows.length) {
      await done(tx, t);
      return;
    }
    const list = rows as unknown as Review[];
    const title = (id: string) =>
      list.find((r) => r.id === id)!.snapshot.item.title;
    const say = async (user: string, kind: string, ids: string[]) =>
      tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${user}],${kind},${waitingTitle(ids.map(title))},${ids.length === 1 ? ids[0] : null}::uuid)`;
    const rules = await readRules(tx, workspace_id);
    const { remind, give, tell } = chase(
      rows.map((r, i) => ({
        id: r.id,
        reviewer: r.reviewer,
        history: list[i]!.history,
        reminded: r.reminded_at?.getTime() ?? null,
        escalated: r.escalated_at?.getTime() ?? null,
      })),
      rules,
      owner.member,
      now,
    );
    const given: string[] = [];
    for (const p of give)
      if (await giveReview(tx, p.id, rules.backup!)) given.push(p.id);
    // The owner hears about it once, unless the owner is the one who takes over.
    if (given.length && rules.backup !== owner.member)
      await say(owner.id, "review_moved", given);
    const seats = new Map(
      (
        await tx.memberships.findMany({
          where: {
            workspace_id,
            id: { in: [...new Set(remind.map((p) => p.reviewer))] },
          },
          select: { id: true, user_id: true },
        })
      ).map((m) => [m.id, m.user_id]),
    );
    for (const [seat, user] of seats)
      await say(
        user,
        "review_waiting",
        remind.filter((p) => p.reviewer === seat).map((p) => p.id),
      );
    // A reviewer who left cannot answer, so the owner hears about it at once.
    const lost = remind.filter((p) => !seats.has(p.reviewer));
    const stuck = [...tell, ...lost].map((p) => p.id);
    if (stuck.length) await say(owner.id, "review_stuck", stuck);
    if (remind.length)
      await tx.reviews.updateMany({
        where: { workspace_id, id: { in: remind.map((p) => p.id) } },
        data: { reminded_at: new Date(now) },
      });
    if (stuck.length)
      await tx.reviews.updateMany({
        where: { workspace_id, id: { in: stuck } },
        data: { escalated_at: new Date(now) },
      });
    await later(tx, t, now + 86400000);
  });
}
