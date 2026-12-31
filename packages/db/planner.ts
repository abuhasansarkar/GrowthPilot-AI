import type { Prisma } from "@prisma/client";
import type { Report } from "../contracts/seo";
import type { Snapshot, Source } from "../contracts/planner";
import { pack, type Pack } from "../contracts/studio";
import { createHash } from "node:crypto";
import { channelProblem } from "../contracts/channels";
import { tracked, type Tracking } from "../contracts/insights";
import { Held } from "./delivery";
type Tx = Prisma.TransactionClient;
export async function context(tx: Tx, workspace_id: string) {
  const facts = await tx.brand_facts.findMany({
    where: { workspace_id, state: "approved" },
    include: {
      pages: { include: { crawl_runs: { include: { sites: true } } } },
    },
    orderBy: [{ locked: "desc" }, { updated_at: "desc" }],
  });
  const workspace = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
  });
  const sources: Source[] = facts
    .filter((f) => f.field === "offer")
    .map((f) => {
      const site = f.pages.crawl_runs.sites;
      const report = site?.seo as Report | null;
      return {
        id: f.id,
        value: f.value,
        revision: f.revision,
        url: f.pages.url,
        audit: [
          ...new Set(
            report?.issues
              .filter((i) => !i.ignored && !i.unknown)
              .map((i) => i.rule),
          ),
        ],
      };
    });
  const ctas = [
    ...new Set(
      [
        workspace.cta,
        ...facts.filter((f) => f.field === "cta").map((f) => f.value),
      ].filter((s): s is string => !!s && /^\/(?!\/)[\w/-]+$/.test(s)),
    ),
  ];
  return {
    sources,
    ctas,
    audience: facts.find((f) => f.field === "audience")?.value ?? "",
  };
}
export async function checkSource(tx: Tx, workspace_id: string, s: Snapshot) {
  const p = s.plan!;
  const fact = await tx.brand_facts.findFirst({
    where: {
      workspace_id,
      id: p.sourceId,
      revision: p.revision,
      state: "approved",
    },
    include: {
      pages: { include: { crawl_runs: { include: { sites: true } } } },
    },
  });
  if (
    !fact?.pages.crawl_runs.sites?.verified_at ||
    !p.url.startsWith("https://")
  )
    throw new Held("Confirm a verified website offer and rebuild the plan.");
  const run = await tx.crawl_runs.findFirst({
    where: {
      workspace_id,
      site_id: fact.pages.crawl_runs.site_id!,
      status: { in: ["completed", "partial", "failed"] },
    },
    orderBy: { created_at: "desc" },
    include: { pages: true },
  });
  const target = new URL(s.brief.cta, p.url);
  if (
    target.origin !== new URL(p.url).origin ||
    ![target.href, p.url].every((url) =>
      run?.pages.some((page) => page.url === url && !page.reason),
    )
  )
    throw new Held("Rescan and confirm both source and CTA are readable.");
}
export const packHash = (snapshot: Pack, s: Snapshot) =>
  createHash("sha256")
    .update(
      JSON.stringify({
        snapshot,
        timezone: s.brief.timezone,
        time: s.brief.time,
      }),
    )
    .digest("hex");
export function reviewData(
  version: {
    hash: string;
    snapshot: unknown;
    author: string;
    campaign_id: string;
    revision: number;
  },
  slot: number,
  campaign: Snapshot,
  destination: {
    target: import("../contracts/review").Target | null;
    linkedin?: string;
    google?: string;
    threads?: string;
    pinterest?: string;
    instagram?: string;
    facebook?: import("../contracts/social").PageIdentity;
    channel?: import("../contracts/channels").ChannelIdentity;
    article?: { slot: number; title: string };
  },
) {
  const source = pack.parse(version.snapshot).items[slot]!;
  const { target, facebook, channel, article } = destination;
  // The reviewer approves the address with its parameters.
  const tracking: Tracking = {
    utm_source: source.channel.toLowerCase().replaceAll(" ", "_"),
    utm_medium: source.channel === "WordPress" ? "article" : "social",
    utm_campaign: "gp-" + version.campaign_id.slice(0, 8),
    utm_content: createHash("sha256")
      .update([version.campaign_id, version.revision, slot].join(":"))
      .digest("hex")
      .slice(0, 16),
  };
  const item = { ...source, cta: tracked(source.cta, tracking) };
  const snapshot = {
    ...(destination.linkedin ? { linkedin: destination.linkedin } : {}),
    ...(destination.google ? { google: destination.google } : {}),
    ...(destination.threads ? { threads: destination.threads } : {}),
    ...(destination.pinterest ? { pinterest: destination.pinterest } : {}),
    ...(destination.instagram ? { instagram: destination.instagram } : {}),
    ...(facebook ? { facebook } : {}),
    // A draft that the network would refuse stays a caption to export.
    ...(channel && !channelProblem(item) ? { channel } : {}),
    ...(article ? { article } : {}),
    item,
    tracking,
    target,
    time: campaign.brief.time,
    timezone: campaign.brief.timezone,
    author: version.author,
  };
  return {
    snapshot,
    hash: createHash("sha256")
      .update(JSON.stringify([version.hash, slot, snapshot]))
      .digest("hex"),
  };
}
