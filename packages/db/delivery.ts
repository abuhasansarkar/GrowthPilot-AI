import { planStop } from "../contracts/billing";
import { ownerAccess } from "../contracts/owner-security";
import type { Prisma } from "@prisma/client";
import { transaction } from ".";
import { settings } from "../providers";
import { fixtures, type Account } from "../providers/facebook";
import { tokenKeys, unlock } from "../providers/keys";
import { demoSite } from "../providers/wordpress";
import type { PageIdentity } from "../contracts/social";
import type { Review } from "../contracts/review";
import { tracked } from "../contracts/insights";
import { Held } from "./held";
import type { Artwork } from "./pictures";
type Tx = Prisma.TransactionClient;
export { Held };
// Turn this on only after Meta has approved the app for customers' Pages.
export const metaOpen = () =>
  settings().APP_ENV !== "local" && process.env.META_LIVE === "true";
export function pageAllowed(w: string) {
  return (
    !settings().DEMO_ENABLED &&
    !!tokenKeys("META_TOKEN_KEY").length &&
    (metaOpen() ||
      (process.env.META_TEST_WORKSPACE === w &&
        /^\d+$/.test(process.env.META_TEST_PAGE_ID ?? "")))
  );
}
// Without that approval only the one test Page can be used.
export const pageOpen = (page: string) =>
  metaOpen() || page === process.env.META_TEST_PAGE_ID;
export const pageSends = () =>
  settings().LIVE_PUBLISH_ENABLED &&
  (metaOpen() || process.env.META_TEST_SEND === "true");
export async function connected(tx: Tx, w: string, owner: string) {
  const row = await tx.social_connections.findUnique({
    where: { workspace_id: w },
  });
  return row?.secret && row.actor === owner
    ? { id: row.page_id, name: row.page_name, simulated: row.simulated }
    : null;
}
export async function connection(
  tx: Tx,
  w: string,
  actor: string,
  expected: PageIdentity,
  send = false,
): Promise<Account> {
  const row = await tx.social_connections.findUnique({
    where: { workspace_id: w },
  });
  if (!row?.secret || row.actor !== actor)
    throw new Held("Reconnect the approved Page.");
  if (row.page_id !== expected.id || row.simulated !== expected.simulated)
    throw new Held(
      "Wrong account. Reconnect the approved Page or request a new approval.",
    );
  if (send && row.expires_at && row.expires_at <= new Date())
    throw new Held("Expired or revoked token. Reconnect the approved Page.");
  if (row.simulated) {
    const page = fixtures().find((p) => p.id === row.page_id);
    if (!settings().DEMO_ENABLED || !page)
      throw new Held("Simulation is disabled.");
    return page;
  }
  if (!pageAllowed(w) || !pageOpen(row.page_id) || (send && !pageSends()))
    throw new Held("Facebook delivery is disabled on this server.");
  return unlock<Account>(
    row.secret,
    w + ":" + actor,
    tokenKeys("META_TOKEN_KEY"),
  );
}
// The parts of an approved picture. Draw it after the transaction has ended.
export async function artwork(
  tx: Tx,
  workspace_id: string,
  r: Review,
): Promise<Artwork | undefined> {
  const g = r.snapshot.item.graphic;
  if (!g) return;
  const assets = await tx.studio_assets.findMany({
    where: {
      workspace_id,
      campaign_id: r.campaign_id,
      id: { in: r.snapshot.item.assetIds },
      rights: true,
    },
  });
  const photo = assets.find((a) => a.id === g.photo),
    logo = assets.find((a) => a.id === g.logo);
  if (!photo || (g.logo && !logo)) throw new Held("Missing image rights.");
  return { graphic: g, photo, logo };
}
import { writable } from "./billing";
export async function currentApproval(tx: Tx, workspace_id: string, r: Review) {
  const { item } = r.snapshot;
  try {
    await writable(tx, workspace_id);
  } catch {
    throw new Held(planStop("schedule this post again"));
  }
  if (r.state !== "approved")
    throw new Held("Approval changed. Review and schedule again.");
  if (
    !(await tx.memberships.count({
      where: {
        workspace_id,
        id: r.reviewer,
        role: { in: ["owner", "reviewer"] },
      },
    })) ||
    !(await tx.brand_facts.count({
      where: {
        workspace_id,
        id: item.claimSourceMap.service,
        revision: item.sourceVersion,
        state: "approved",
      },
    }))
  )
    throw new Held("Review or source changed.");
  if (
    await tx.reviews.count({
      where: {
        workspace_id,
        campaign_id: r.campaign_id,
        slot: r.slot,
        id: { not: r.id },
        delivery: { path: ["status"], not: "paused" },
      },
    })
  )
    throw new Held("Earlier delivery exists. Check history.");
}
// Returns nothing while the linked article has no confirmed permalink.
const linkedArticle = async (tx: Tx, workspace_id: string, r: Review) => {
  const rows = await tx.reviews.findMany({
    where: {
      workspace_id,
      campaign_id: r.campaign_id,
      slot: r.snapshot.article!.slot,
      revision: r.revision,
      delivery: { path: ["status"], equals: "published" },
    },
    orderBy: { updated_at: "desc" },
  });
  return rows[0] as unknown as Review | undefined;
};
// The article exists, but its page did not open when it was published.
export async function unopened(tx: Tx, workspace_id: string, r: Review) {
  if (!r.snapshot.article) return null;
  const { remote } = (await linkedArticle(tx, workspace_id, r))?.delivery ?? {};
  return remote?.hidden ? remote.link : null;
}
export async function permalink(tx: Tx, workspace_id: string, r: Review) {
  const { article, facebook } = r.snapshot;
  if (!article) return r.snapshot.item.cta;
  const approved = await linkedArticle(tx, workspace_id, r);
  const remote = approved?.delivery?.remote;
  if (!remote) return;
  const url = new URL(remote.link);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.origin !== approved?.snapshot.target?.site ||
    (!facebook?.simulated && url.origin === demoSite)
  )
    throw new Held("The linked article is not on a public address.");
  return tracked(url.href, r.snapshot.tracking);
}
export async function preparePage(
  tx: Tx,
  workspace_id: string,
  actor: string,
  r: Review,
) {
  const { facebook, item } = r.snapshot;
  if (!facebook || item.channel !== "Facebook")
    throw new Held("Missing Facebook approval.");
  await currentApproval(tx, workspace_id, r);
  const account = await connection(tx, workspace_id, actor, facebook, true);
  const cta = await permalink(tx, workspace_id, r);
  if (!cta) return;
  return {
    receipt: undefined,
    account,
    facebook,
    item: { ...item, cta },
    art: await artwork(tx, workspace_id, r),
  };
}
// Background work runs as the current owner so row policies still apply.
export class MissingOwner extends Error {}
export function asOwner<T>(
  workspace_id: string,
  run: (
    tx: Tx,
    owner: { id: string; member: string; valid: boolean },
  ) => Promise<T>,
) {
  return transaction("", workspace_id, async (tx) => {
    const row = await tx.memberships.findFirst({
      where: { workspace_id, role: "owner" },
      include: { user: true },
    });
    if (!row) throw new MissingOwner("Workspace has no owner");
    await tx.$queryRaw`SELECT set_config('app.actor',${row.user_id},true),set_config('app.system','on',true)`;
    return run(tx, {
      id: row.user_id,
      member: row.id,
      valid: ownerAccess(row.user) && row.user.emailVerified,
    });
  });
}
