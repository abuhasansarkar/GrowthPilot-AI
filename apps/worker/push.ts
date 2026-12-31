import {
  defaults,
  noticeText,
  quietUntil,
  type Preferences,
} from "../../packages/contracts/agency";
import { transaction } from "../../packages/db";
import { asOwner } from "../../packages/db/delivery";
import { report } from "../../packages/providers/errors";
import {
  pushReady,
  pushReceipts,
  sendPush,
  type Outcome,
  type Push,
} from "../../packages/providers/push";
import { done, held, later, type Task } from "./tasks";
export const expo = { send: sendPush, receipts: pushReceipts };
const gone = (r?: Outcome) => r?.details?.error === "DeviceNotRegistered";
// Tells the phones of one person that something waits. The lock screen shows
// the kind of news only, never a client, a title or a text.
export async function pushTask(t: Task, provider = expo, now = Date.now()) {
  const { workspace: workspace_id, subject: user_id } = t;
  const as = <T>(run: Parameters<typeof transaction<T>>[2]) =>
    transaction(user_id, workspace_id, run);
  const rows = await asOwner(workspace_id, async (tx) => {
    if (!(await held(tx, t))) return;
    const seat = await tx.memberships.findFirst({
      where: { workspace_id, user_id },
      include: { workspaces: { select: { timezone: true } } },
    });
    const news =
      seat && pushReady()
        ? await tx.notices.findMany({
            where: {
              workspace_id,
              user_id,
              pushed_at: null,
              read_at: null,
              // Older news is no reason to ring a phone.
              created_at: { gt: new Date(now - 86400000) },
            },
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
            take: 50,
            select: { id: true, kind: true, review_id: true },
          })
        : [];
    if (!news.length) {
      await done(tx, t);
      return;
    }
    const prefs = ((await tx.notification_preferences.findUnique({
      where: { workspace_id_user_id: { workspace_id, user_id } },
    })) ?? defaults(seat!.workspaces.timezone)) as Preferences;
    const from = quietUntil(prefs, now);
    if (from > now) {
      await later(tx, t, from);
      return;
    }
    await tx.notices.updateMany({
      where: { id: { in: news.map((n) => n.id) } },
      data: { pushed_at: new Date(now) },
    });
    await done(tx, t);
    return news;
  });
  if (!rows) return;
  const phones = await as((tx) =>
    tx.app_devices.findMany({
      where: {
        user_id,
        push_token: { not: null },
        session: { expiresAt: { gt: new Date(now) } },
      },
      take: 100,
    }),
  );
  const forget = (session_id: string) =>
    as((tx) =>
      tx.app_devices.updateMany({
        where: { session_id },
        data: { push_token: null, push_ticket: null },
      }),
    );
  try {
    // The result of the message before this one is known by now.
    const waiting = phones.filter(
      (p) => p.push_ticket && p.pushed_at && +p.pushed_at < now - 15 * 60000,
    );
    if (waiting.length) {
      const results = await provider.receipts(
        waiting.map((p) => p.push_ticket!),
      );
      for (const p of waiting) {
        const r = results[p.push_ticket!];
        if (gone(r)) {
          await forget(p.session_id);
          phones.splice(phones.indexOf(p), 1);
        } else if (r?.status === "error")
          report(Error("Phone message refused: " + r.details?.error), "push");
      }
    }
    if (!phones.length) return;
    const [first] = rows,
      message: Omit<Push, "to"> = {
        title: "GrowthPilot",
        body:
          rows.length === 1
            ? (noticeText[first!.kind] ?? "Update")
            : rows.length + " updates wait for you",
        data: {
          workspace: workspace_id,
          kind: rows.length === 1 ? first!.kind : "notices",
          review: rows.length === 1 ? first!.review_id : null,
        },
      };
    const results = await provider.send(
      phones.map((p) => ({ to: p.push_token!, ...message })),
    );
    for (const [i, p] of phones.entries()) {
      const r = results[i]!;
      if (gone(r)) await forget(p.session_id);
      else if (r.status === "ok" && r.id)
        await as((tx) =>
          tx.app_devices.updateMany({
            where: { session_id: p.session_id },
            data: { push_ticket: r.id, pushed_at: new Date(now) },
          }),
        );
      else report(Error("Phone message refused: " + r.details?.error), "push");
    }
  } catch (e) {
    report(e, "push");
    await asOwner(workspace_id, async (tx) => {
      await tx.notices.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { pushed_at: null },
      });
      const next_at = new Date(now + 300000);
      await tx.automation_queue.upsert({
        where: {
          workspace_id_kind_subject: {
            workspace_id,
            kind: "push",
            subject: user_id,
          },
        },
        create: { workspace_id, kind: "push", subject: user_id, next_at },
        update: { next_at, lease_token: null, lease_until: null },
      });
    });
  }
}
