import type { Prisma } from "@prisma/client";
import { settings } from "../providers";
import { openSite, type Cms } from "../providers/cms";
import { lock, tokenKeys, unlock } from "../providers/keys";
import type { Catalog, Target } from "../contracts/review";
import {
  logins,
  platformName,
  platforms,
  type Logins,
  type Platform,
} from "../contracts/website";
import { Held } from "./held";
type Tx = Prisma.TransactionClient;
// The name is from the time when WordPress was the only platform.
const context = (w: string, site: string) => "wp:" + w + ":" + site;
export const reconnect = (p?: Platform) => "Reconnect " + platformName(p);
// Workspaces can keep a website login only where a key can protect it.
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
  login: Logins[Platform],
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
  const catalog = row?.catalog as unknown as Catalog | undefined;
  return row && catalog
    ? {
        platform: catalog.platform ?? ("wordpress" as const),
        site: row.site,
        health: row.health,
        catalog: row.secret && row.health === "Healthy" ? catalog : null,
      }
    : null;
}
// Where new drafts go when nobody chose a category or tag.
export async function siteTarget(
  tx: Tx,
  workspace_id: string,
): Promise<Target | null> {
  const { catalog, platform } = (await siteState(tx, workspace_id)) ?? {};
  return catalog && platform
    ? {
        ...(catalog.platform ? { platform } : {}),
        site: catalog.site,
        author: catalog.author,
        category: platforms[platform].required
          ? (catalog.categories[0] ?? null)
          : null,
        tag: null,
      }
    : null;
}
export async function siteCms(
  tx: Tx,
  workspace_id: string,
  actor: string,
  target: Target,
): Promise<Cms> {
  if (!settings().LIVE_PUBLISH_ENABLED)
    throw new Held("Publishing is turned off on this server.");
  const row = siteReady()
    ? await tx.wordpress_connections.findUnique({ where: { workspace_id } })
    : null;
  const platform = target.platform ?? "wordpress";
  if (!row?.secret || row.actor !== actor || row.health !== "Healthy")
    throw new Held(reconnect(platform) + " in Channels.");
  if (
    row.site !== target.site ||
    ((row.catalog as unknown as Catalog).platform ?? "wordpress") !== platform
  )
    throw new Held("The approved site differs from the connected one.");
  if (!(await ownSites(tx, workspace_id)).includes(row.site))
    throw new Held("Verify the website again in Brand Hub.");
  const login = logins[platform].parse(
    unlock(row.secret, context(workspace_id, row.site), tokenKeys("TOKEN_KEY")),
  );
  return openSite(platform, row.site, login).cms;
}
