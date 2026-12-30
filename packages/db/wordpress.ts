import type { Prisma } from "@prisma/client";
import { settings } from "../providers";
import { lock, tokenKeys, unlock } from "../providers/keys";
import { transport, type Transport } from "../providers/wordpress";
import type { Catalog, Target } from "../contracts/review";
import { Held } from "./held";
type Tx = Prisma.TransactionClient;
type Login = { user: string; password: string };
const context = (w: string, site: string) => "wp:" + w + ":" + site;
export const revoked = "Reconnect WordPress";
// Workspaces can keep a WordPress login only where a key can protect it.
export const siteReady = () =>
  !settings().DEMO_ENABLED && !!tokenKeys("TOKEN_KEY").length;
export async function ownSites(tx: Tx, workspace_id: string) {
  const rows = await tx.sites.findMany({
    where: { workspace_id, verified_at: { not: null } },
    select: { url: true },
  });
  return [...new Set(rows.map((r) => new URL(r.url).origin))].filter((o) =>
    o.startsWith("https://"),
  );
}
export async function saveSite(
  tx: Tx,
  workspace_id: string,
  actor: string,
  catalog: Catalog,
  login: Login,
) {
  const data = {
    actor,
    site: catalog.site,
    catalog,
    health: "Healthy",
    secret: lock(
      login,
      context(workspace_id, catalog.site),
      tokenKeys("TOKEN_KEY"),
    ),
    updated_at: new Date(),
  };
  await tx.wordpress_connections.upsert({
    where: { workspace_id },
    create: { workspace_id, ...data },
    update: { ...data, revision: { increment: 1 } },
  });
}
export async function dropSite(tx: Tx, workspace_id: string, health: string) {
  await tx.wordpress_connections.updateMany({
    where: { workspace_id },
    data: {
      health,
      ...(health === "Disconnected" ? { secret: null } : {}),
      revision: { increment: 1 },
      updated_at: new Date(),
    },
  });
}
export async function siteState(tx: Tx, workspace_id: string) {
  const row = siteReady()
    ? await tx.wordpress_connections.findUnique({ where: { workspace_id } })
    : null;
  return row
    ? {
        site: row.site,
        health: row.health,
        catalog:
          row.secret && row.health === "Healthy"
            ? (row.catalog as unknown as Catalog)
            : null,
      }
    : null;
}
// Where new drafts go when nobody chose a category or tag.
export async function siteTarget(
  tx: Tx,
  workspace_id: string,
): Promise<Target | null> {
  const { catalog } = (await siteState(tx, workspace_id)) ?? {};
  return catalog
    ? { site: catalog.site, author: catalog.author, category: null, tag: null }
    : null;
}
export async function siteTransport(
  tx: Tx,
  workspace_id: string,
  actor: string,
  target: Target,
): Promise<Transport> {
  if (!settings().LIVE_PUBLISH_ENABLED)
    throw new Held("Publishing is turned off on this server.");
  const row = siteReady()
    ? await tx.wordpress_connections.findUnique({ where: { workspace_id } })
    : null;
  if (!row?.secret || row.actor !== actor || row.health !== "Healthy")
    throw new Held("Reconnect WordPress in Channels.");
  if (row.site !== target.site)
    throw new Held("The approved site differs from the connected one.");
  if (!(await ownSites(tx, workspace_id)).includes(row.site))
    throw new Held("Verify the website again in Brand Hub.");
  const login = unlock<Login>(
    row.secret,
    context(workspace_id, row.site),
    tokenKeys("TOKEN_KEY"),
  );
  return transport(row.site, { mode: "site", ...login });
}
