import type { Prisma } from "@prisma/client";
import { at } from "../contracts/agency";
import { wall } from "../contracts/calendar";
import {
  advise,
  shift,
  type CustomerSources,
  type Tally,
} from "../contracts/customer-sources";
import { median, sources, type Source } from "../contracts/leads";
type Tx = Prisma.TransactionClient;
type Row = {
  state: string;
  heard: string | null;
  value: bigint | null;
  manual: boolean;
  received_at: Date;
  answered_at: Date | null;
  link: { title: string; channel: string } | null;
  link_id: string | null;
};
const tally = (rows: Row[]): Tally => {
  const won = rows.filter((r) => r.state === "won");
  return {
    asked: rows.length,
    waiting: rows.filter((r) => r.state === "new").length,
    won: won.length,
    value: won.reduce((n, r) => n + Number(r.value ?? 0), 0),
    unpriced: won.filter((r) => r.value === null).length,
  };
};
export async function readSources(
  tx: Tx,
  workspace_id: string,
  asked?: string,
  now = Date.now(),
): Promise<CustomerSources> {
  const { timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { timezone: true },
  });
  const today = wall(now, timezone).slice(0, 7);
  // A month that has not come yet has nothing to show.
  const month = asked && asked < today ? asked : today;
  const start = (m: string) => new Date(at(m + "-01", "00:00", timezone));
  const range = (m: string) => ({ gte: start(m), lt: start(shift(m, 1)) });
  const counted = { workspace_id, state: { not: "spam" } };
  const read = (m: string): Promise<Row[]> =>
    tx.quote_requests.findMany({
      where: { ...counted, received_at: range(m) },
      select: {
        state: true,
        heard: true,
        value: true,
        manual: true,
        received_at: true,
        answered_at: true,
        link_id: true,
        link: { select: { title: true, channel: true } },
      },
      orderBy: { received_at: "asc" },
    });
  const rows = await read(month),
    previous = await read(shift(month, -1));
  const oldest = await tx.quote_requests.findFirst({
    where: counted,
    orderBy: { received_at: "asc" },
    select: { received_at: true },
  });
  const group = (key: (r: Row) => string | null) => {
    const groups = new Map<string | null, Row[]>();
    for (const r of rows) {
      const k = key(r);
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    return groups;
  };
  const order = Object.keys(sources) as Source[];
  const bySource = [...group((r) => r.heard)]
    .map(([source, list]) => {
      const { waiting, ...rest } = tally(list);
      void waiting;
      return { source: source as Source | null, ...rest };
    })
    // Most requests first. People who did not say come last.
    .sort(
      (a, b) =>
        Number(a.source === null) - Number(b.source === null) ||
        b.asked - a.asked ||
        b.won - a.won ||
        order.indexOf(a.source!) - order.indexOf(b.source!),
    );
  const posts = [...group((r) => r.link_id)]
    .flatMap(([id, list]) => {
      if (!id) return [];
      const { asked, won, value } = tally(list);
      return [{ ...list[0]!.link!, asked, won, value }];
    })
    .sort((a, b) => b.asked - a.asked || b.value - a.value)
    .slice(0, 10);
  const { _sum } = await tx.ad_costs.aggregate({
    where: { workspace_id, day: { startsWith: month + "-" } },
    _sum: { amount: true },
  });
  const report = {
    total: tally(rows),
    sources: bySource,
    adSpend: _sum.amount === null ? null : Number(_sum.amount),
    typicalMinutes: median(
      rows.flatMap((r) =>
        r.answered_at && !r.manual
          ? [Math.max(0, Math.round((+r.answered_at - +r.received_at) / 60000))]
          : [],
      ),
    ),
    reviewsAsked: await tx.review_asks.count({
      where: {
        workspace_id,
        asked_at: range(month),
        state: { not: "refused" },
      },
    }),
  };
  return {
    month,
    current: month === today,
    first: oldest
      ? wall(oldest.received_at.getTime(), timezone).slice(0, 7)
      : null,
    before: tally(previous),
    posts,
    ...report,
    advice: advise(report),
  };
}
