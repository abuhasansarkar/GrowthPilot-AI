import type { Prisma } from "@prisma/client";
import { at } from "../contracts/agency";
import { recommend, scorecards } from "../contracts/advice";
import { day } from "../contracts/planner";
import { segments } from "../contracts/outcomes";
import { measure } from "../contracts/strategy";
import {
  reportContent,
  type Portfolio,
  type ReportBrand,
} from "../contracts/office";
import { connectionView, report } from "./insights";
import { gather, localDay, readFacts } from "./strategy";
type Tx = Prisma.TransactionClient;
// A saved copy. Later edits to the workspace never change a report a client has read.
export async function compose(
  tx: Tx,
  workspace_id: string,
  input: {
    title: string;
    from: string;
    to: string;
    note: string;
    sales: boolean;
  },
  brand: ReportBrand,
  now = Date.now(),
) {
  const { from, to } = input;
  const { name, timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { name: true, timezone: true },
  });
  const range = {
    gte: new Date(at(from, "00:00", timezone)),
    lt: new Date(at(day(to, 1), "00:00", timezone)),
  };
  const data = await report(
    tx,
    workspace_id,
    "owner",
    await connectionView(tx, workspace_id),
    { from, to },
    now,
  );
  const posts = await tx.tracking_links.findMany({
    where: { workspace_id, published_at: range },
    orderBy: { published_at: "asc" },
    take: 100,
  });
  const counts = await tx.conversion_events.groupBy({
    by: ["link_id", "type"],
    where: {
      workspace_id,
      occurred_at: range,
      link_id: { in: posts.map((p) => p.id) },
    },
    _count: true,
  });
  const count = (id: string, type: string) =>
    counts.find((c) => c.link_id === id && c.type === type)?._count ?? 0;
  const { since } = data.site,
    { current } = data.site;
  // Without any event before the end of the period there is nothing to report.
  const measured = !!since && localDay(Date.parse(since), timezone) <= to;
  const sales: { market: (typeof segments)[number]; net: number }[] = [];
  if (input.sales) {
    const facts = await readFacts(tx, workspace_id, timezone, now);
    for (const market of segments) {
      const net = measure(facts, "net_sales", market, from, to);
      if (net !== null) sales.push({ market, net });
    }
  }
  return reportContent.parse({
    title: input.title,
    business: name,
    from,
    to,
    created: localDay(now, timezone),
    note: input.note,
    brand,
    simulated: data.site.simulated > 0 || !!data.search.connection?.simulated,
    posts: posts.map((p) => ({
      title: p.title,
      channel: p.channel,
      day: localDay(p.published_at!.getTime(), timezone),
      visits: count(p.id, "click"),
      leads: count(p.id, "form_success"),
    })),
    visits: measured ? current.visits : null,
    leads: measured ? current.leads : null,
    unknown: measured ? current.leads - current.attributed : null,
    search:
      data.search.current && data.search.range
        ? {
            clicks: data.search.current.clicks,
            impressions: data.search.current.impressions,
            through: data.search.range.to,
          }
        : null,
    sales: sales.length ? sales : null,
  });
}
export async function portfolioRow(
  tx: Tx,
  workspace_id: string,
  now = Date.now(),
): Promise<Portfolio["clients"][number]> {
  const { evidence, name } = await gather(tx, workspace_id, now, false);
  const { facts, content, goals } = evidence,
    { today } = facts;
  const cards = scorecards(evidence);
  const add = (list: (number | null)[]) =>
    list.every((n) => n === null)
      ? null
      : list.reduce<number>((n, v) => n + (v ?? 0), 0);
  const last = await tx.client_reports.findFirst({
    where: { workspace_id, state: "published" },
    orderBy: { created_at: "desc" },
    select: { created_at: true },
  });
  const states = (...list: string[]) =>
    goals.filter((g) => list.includes(g.state)).length;
  return {
    id: workspace_id,
    name,
    month: today.slice(0, 7),
    waiting: content.waiting,
    overdue: evidence.overdueTasks,
    upcoming: content.upcoming,
    visits: measure(facts, "visits", "B2B", day(today, -27), today),
    leads: measure(facts, "leads", "B2B", day(today, -27), today),
    net: add(cards.map((c) => c.net)),
    spend: add(cards.map((c) => c.spend)),
    goals: {
      good: states("reached", "on_pace"),
      behind: states("behind"),
      missed: states("missed"),
    },
    risks: recommend(evidence)
      .filter((a) => a.impact === 3)
      .slice(0, 3)
      .map((a) => a.title),
    report: last?.created_at.toISOString() ?? null,
  };
}
