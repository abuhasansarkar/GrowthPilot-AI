import { asOwner } from "../../packages/db/delivery";
import { noticeId, openProfile } from "../../packages/db/google-profile";
import { done, held, later, type Task } from "./tasks";
const hour = 3600000;
// Older reviews are no news. They wait on the page.
const fresh = 3 * 24 * hour;
// Tells the owner about new reviews, a few times a day while Google is connected.
export async function googleTask(t: Task, now = Date.now()) {
  const { workspace: workspace_id } = t;
  const profile = await asOwner(workspace_id, async (tx, owner) => {
    if (!(await held(tx, t))) return null;
    const found = owner.valid
      ? await openProfile(tx, workspace_id, owner.id)
      : null;
    // A new connection starts the task again.
    if (!found?.profile) await done(tx, t);
    return found?.profile ?? null;
  });
  if (!profile) return;
  // A refusal is shown on the page. Here it only means to look again later.
  const list = await profile.reviews().catch(() => null);
  await asOwner(workspace_id, async (tx, owner) => {
    if (!(await held(tx, t))) return;
    const recent = (list?.reviews ?? []).filter(
      (r) => !r.reply && now - Date.parse(r.at) < fresh,
    );
    const known = await tx.notices.findMany({
      where: {
        workspace_id,
        kind: "google_review",
        review_id: { in: recent.map(noticeId) },
      },
      select: { review_id: true },
    });
    for (const r of recent) {
      const id = noticeId(r);
      if (known.some((k) => k.review_id === id)) continue;
      const title = r.stars + (r.stars === 1 ? " star" : " stars");
      await tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${owner.id}],'google_review',${title},${id}::uuid)`;
    }
    await later(tx, t, now + (list ? 4 : 6) * hour);
  });
}
