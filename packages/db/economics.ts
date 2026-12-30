import type { Prisma } from "@prisma/client";
import { at } from "../contracts/agency";
import { attributionDays } from "../contracts/insights";
import { day } from "../contracts/planner";
import {
  attribute,
  budgetAdvice,
  cost,
  platforms,
  type Economics,
} from "../contracts/economics";
import { figures, segments, type Segment } from "../contracts/outcomes";
import { totals, type Book } from "../contracts/sales";
import { settings } from "../providers";
import { read } from "./sales-book";
type Tx = Prisma.TransactionClient;
export const costOf = (row: {
  workspace_id: string;
  revision: number;
  amount: bigint;
}) => {
  const { workspace_id, revision, amount, ...rest } = row;
  void [workspace_id, revision];
  return cost.parse({ ...rest, amount: Number(amount) });
};
// Null when nothing was imported. A recorded zero stays a zero.
export async function monthSpend(
  tx: Tx,
  workspace_id: string,
  month: string,
  market: string,
) {
  const { _sum } = await tx.ad_costs.aggregate({
    where: { workspace_id, market, day: { startsWith: month + "-" } },
    _sum: { amount: true },
  });
  return _sum.amount === null ? null : Number(_sum.amount);
}
export async function readEconomics(
  tx: Tx,
  workspace_id: string,
  from: string,
  to: string,
): Promise<Economics> {
  const { timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { timezone: true },
  });
  const costs = (
    await tx.ad_costs.findMany({
      where: { workspace_id, day: { gte: from, lte: to } },
      orderBy: [{ day: "desc" }, { ref: "asc" }],
    })
  ).map(costOf);
  const start = new Date(at(from, "00:00", timezone)),
    end = new Date(at(day(to, 1), "00:00", timezone));
  // Each lead keeps the ordered clicks of the same consenting visitor in the attribution window.
  const leads = await tx.$queryRaw<{ touches: string[] | null }[]>`
    SELECT (SELECT array_agg(c.link_id::text ORDER BY c.occurred_at,c.received_at,c.id) FROM conversion_events c
      WHERE c.workspace_id=f.workspace_id AND c.type='click' AND c.visitor=f.visitor AND c.link_id IS NOT NULL
       AND c.occurred_at<=f.occurred_at AND c.occurred_at>=f.occurred_at-make_interval(days=>${attributionDays}::int)) AS touches
    FROM conversion_events f WHERE f.workspace_id=${workspace_id}::uuid AND f.type='form_success'
     AND f.occurred_at>=${start} AND f.occurred_at<${end}`;
  const links = new Map(
    (
      await tx.tracking_links.findMany({
        where: { workspace_id },
        select: { id: true, channel: true, campaign_id: true },
      })
    ).map((l) => [l.id, l]),
  );
  const known = leads.flatMap((l) => {
    const touches = (l.touches ?? []).flatMap((id) => links.get(id) ?? []);
    return touches.length ? [touches] : [];
  });
  const byChannel = attribute(known.map((t) => t.map((l) => l.channel)));
  const byCampaign = attribute(known.map((t) => t.map((l) => l.campaign_id)));
  const book = await read(tx, workspace_id);
  const inRange = (d: string) => d >= from && d <= to;
  const deals = new Map(book.sales.map((s) => [s.ref, s]));
  const marketOf = new Map(book.customers.map((c) => [c.id, c.segment]));
  const first = new Map<
    string,
    { day: string; campaign: string | null; market: Segment }
  >();
  for (const e of book.entries) {
    const sale = deals.get(e.sale);
    if (!sale || e.kind !== "payment") continue;
    const old = first.get(sale.customer);
    if (!old || e.day < old.day)
      first.set(sale.customer, {
        day: e.day,
        campaign: sale.campaign,
        market: marketOf.get(sale.customer)!,
      });
  }
  const netOf = (test: (sale: Book["sales"][number]) => boolean) =>
    totals(
      book.entries.filter((e) => {
        const sale = deals.get(e.sale);
        return inRange(e.day) && !!sale && test(sale);
      }),
    ).net;
  const add = (list: (number | null)[]) =>
    list.every((n) => n === null)
      ? null
      : list.reduce<number>((n, v) => n + (v ?? 0), 0);
  const spendOf = (rows: typeof costs) =>
    rows.reduce((n, r) => n + r.amount, 0);
  const campaigns = book.campaigns
    .map(({ id, title }) => {
      const paid = costs.filter((c) => c.campaign === id);
      // Ads for one market may not take credit for sales in the other.
      const markets = segments.filter(
        (m) => !paid.length || paid.some((c) => c.market === m),
      );
      const own = (s: Book["sales"][number]) =>
        markets.includes(marketOf.get(s.customer)!);
      const data = {
        spend: spendOf(paid),
        leads: byCampaign.last.get(id) ?? 0,
        customers: [...first.values()].filter(
          (f) =>
            f.campaign === id && inRange(f.day) && markets.includes(f.market),
        ).length,
        net: netOf((s) => s.campaign === id && own(s)),
      };
      return {
        id,
        title,
        markets,
        ...data,
        other: netOf((s) => s.campaign === id && !own(s)),
        advice: budgetAdvice(data),
      };
    })
    .filter((c) => c.spend || c.leads || c.customers || c.net || c.other)
    .sort((a, b) => b.spend - a.spend || b.net - a.net);
  const months = [
    ...new Set(costs.map((c) => c.day.slice(0, 7) + c.market)),
  ].sort();
  const saved = await tx.monthly_outcomes.findMany({
    where: { workspace_id, month: { in: months.map((m) => m.slice(0, 7)) } },
  });
  const compared: Economics["months"] = [];
  for (const m of months) {
    const month = m.slice(0, 7),
      market = segments.find((s) => m.endsWith(s))!;
    const row = saved.find((s) => s.month === month && s.segment === market);
    compared.push({
      month,
      market,
      // The whole month, even when the chosen range covers part of it.
      imported: (await monthSpend(tx, workspace_id, month, market)) ?? 0,
      saved: row ? figures.parse(row.figures).spend : null,
    });
  }
  const names = new Set(Object.values(byChannel).flatMap((m) => [...m.keys()]));
  return {
    from,
    to,
    demo: settings().DEMO_ENABLED,
    total: {
      spend: spendOf(costs),
      leads: leads.length,
      unknown: leads.length - known.length,
      net: netOf(() => true),
      unassigned: spendOf(costs.filter((c) => !c.campaign)),
    },
    platforms: platforms.flatMap((name) => {
      const rows = costs.filter((c) => c.platform === name);
      return rows.length
        ? [
            {
              name,
              spend: spendOf(rows),
              impressions: add(rows.map((r) => r.impressions)),
              clicks: add(rows.map((r) => r.clicks)),
            },
          ]
        : [];
    }),
    campaigns,
    channels: [...names]
      .map((name) => ({
        name,
        first: byChannel.first.get(name) ?? 0,
        last: byChannel.last.get(name) ?? 0,
        linear: byChannel.linear.get(name) ?? 0,
      }))
      .sort((a, b) => b.last - a.last || a.name.localeCompare(b.name)),
    months: compared,
    choices: book.campaigns.map(({ id, title }) => ({ id, title })),
    costs: costs.slice(0, 200),
  };
}
