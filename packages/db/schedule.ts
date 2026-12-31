import type { Prisma } from "@prisma/client";
import {
  movable,
  pending,
  resolve,
  TimeError,
  type Status,
} from "../contracts/calendar";
import type { Review } from "../contracts/review";
import { channelName } from "../contracts/website";
import { settings } from "../providers";
import { demoSite } from "../providers/wordpress";
import { currentApproval, Held, permalink } from "./delivery";
import { siteReady } from "./wordpress";
type Tx = Prisma.TransactionClient;
export const planned = (r: Review) =>
  r.snapshot.item.date + "T" + r.snapshot.time;
export const where = (r: Review) =>
  r.snapshot.facebook?.name ??
  r.snapshot.channel?.name ??
  r.snapshot.target?.site ??
  "";
// The login for the shared staging site is never stored, so it cannot run unattended.
export const deliverable = (r: Review) => {
  const { facebook, channel, target } = r.snapshot;
  if (facebook || channel) return true;
  if (!target || !r.delivery?.remote) return false;
  return target.site === demoSite
    ? settings().DEMO_ENABLED
    : siteReady() && target.site !== process.env.WP_STAGING_ORIGIN;
};
export const isSimulated = (r: Review) =>
  r.snapshot.facebook?.simulated ?? r.snapshot.target?.site === demoSite;
export const entry = (action: string, text = "") => ({
  at: new Date().toISOString(),
  action,
  text,
});
export async function place(
  tx: Tx,
  actor: string,
  membership: string,
  workspace_id: string,
  r: Review,
  value: string,
  fold: "earlier" | "later" | undefined,
  action: string,
) {
  if (!deliverable(r))
    throw new Held(
      "Schedule an approved post for a connected account, or an article after its website draft exists.",
    );
  if (r.delivery && !["paused", "draft"].includes(r.delivery.status))
    throw new Held("Already attempted. Check the review.");
  const { timezone, item } = r.snapshot;
  const due = resolve(value, timezone, fold);
  await currentApproval(tx, workspace_id, r);
  const link = await permalink(tx, workspace_id, r);
  if (due < Date.now() + 30000 || due > Date.now() + 5 * 366 * 86400000)
    throw new TimeError("Choose a future time within five years.");
  const close = await tx.publications.findFirst({
    where: {
      workspace_id,
      review_id: { not: r.id },
      status: { in: pending },
      due_utc: { gt: new Date(due - 900000), lt: new Date(due + 900000) },
      reviews: {
        snapshot: { path: ["item", "channel"], equals: item.channel },
      },
    },
  });
  if (close)
    throw new Held(
      "Another " +
        channelName(item.channel) +
        " post is within 15 minutes, at " +
        close.local.replace("T", " ") +
        ".",
    );
  const status: Status =
    value !== planned(r) && r.reviewer !== membership
      ? "waiting_approval"
      : link
        ? "scheduled"
        : "waiting_dependency";
  const reason = {
    waiting_approval: "The reviewer must confirm this new time.",
    waiting_dependency: "Waiting for the linked website article.",
  }[status as string];
  const prior = await tx.publications.findUnique({
    where: { workspace_id_review_id: { workspace_id, review_id: r.id } },
  });
  if (prior && !(movable as string[]).includes(prior.status))
    throw new Held("This delivery can no longer be changed.");
  const data = {
    actor,
    status,
    local: value,
    timezone,
    due_utc: new Date(due),
    reason: reason ?? null,
    attempt: null,
    updated_at: new Date(),
    history: [
      ...((prior?.history ?? []) as Prisma.InputJsonArray),
      entry(action, value.replace("T", " ") + " " + timezone),
    ],
  };
  const row = prior
    ? await tx.publications.update({
        where: { id: prior.id },
        data: { ...data, revision: { increment: 1 } },
      })
    : await tx.publications.create({
        data: { workspace_id, review_id: r.id, ...data },
      });
  const out = {
    state: status === "waiting_approval" ? "held" : "ready",
    next_attempt: new Date(due),
    attempts: 0,
    lease_token: null,
    lease_until: null,
  };
  await tx.outbox.upsert({
    where: { publication_id: row.id },
    create: { publication_id: row.id, workspace_id, ...out },
    update: out,
  });
  return row.id;
}
