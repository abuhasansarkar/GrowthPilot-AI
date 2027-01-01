import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { at } from "../contracts/agency";
import { wall } from "../contracts/calendar";
import {
  attributionDays,
  freshness,
  nextAction,
  previous,
  span,
  totals,
  type Connection,
  type Counts,
  type InsightsData,
  type LinkRow,
  type Query,
  type SiteEvent,
  type Summary,
} from "../contracts/insights";
import { day } from "../contracts/planner";
import { settings } from "../providers";
type Tx = Prisma.TransactionClient;
export class EventError extends Error {
  constructor(
    public conflict: boolean,
    message: string,
  ) {
    super(message);
  }
}
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const date = (value: Date) => value.toISOString().slice(0, 10);
export const queueInsights = (
  tx: Tx,
  workspace_id: string,
  next_at = new Date(),
) =>
  tx.automation_queue.upsert({
    where: {
      workspace_id_kind_subject: {
        workspace_id,
        kind: "insights",
        subject: "daily",
      },
    },
    create: { workspace_id, kind: "insights", subject: "daily", next_at },
    update: { next_at, lease_token: null, lease_until: null },
  });
// Runs under the workspace lock, so two copies of one event cannot both count.
export async function ingest(
  tx: Tx,
  workspace_id: string,
  event: SiteEvent,
  simulated: boolean,
  now = Date.now(),
  // Our own form names the post itself, so no earlier click is needed.
  direct?: string,
) {
  const digest = sha(JSON.stringify(event));
  const known = await tx.conversion_events.findUnique({
    where: {
      workspace_id_source_event_id: { workspace_id, source_event_id: event.id },
    },
  });
  if (known) {
    if (known.digest !== digest)
      throw new EventError(true, "This event ID was used for another event.");
    return "duplicate";
  }
  const occurred = Date.parse(event.at);
  if (occurred > now + 300000 || occurred < now - 86400000)
    throw new EventError(false, "The event time is outside the last 24 hours.");
  const visitor =
    event.consent && event.visitor
      ? sha(workspace_id + ":" + event.visitor)
      : null;
  let link_id: string | null = null,
    assists: string[] = [],
    reason: string | null = null;
  if (event.type === "click") {
    // Every parameter must match. A partial match is not a guess we make.
    if (event.utm)
      link_id =
        (
          await tx.tracking_links.findFirst({
            where: {
              workspace_id,
              code: event.utm.content,
              utm_source: event.utm.source,
              utm_medium: event.utm.medium,
              utm_campaign: event.utm.campaign,
            },
          })
        )?.id ?? null;
  } else if (direct) link_id = direct;
  else if (!event.consent) reason = "no_consent";
  else {
    const clicks = visitor
      ? await tx.conversion_events.findMany({
          where: {
            workspace_id,
            type: "click",
            visitor,
            link_id: { not: null },
            occurred_at: {
              gte: new Date(occurred - attributionDays * 86400000),
              lte: new Date(occurred),
            },
          },
          orderBy: [{ occurred_at: "desc" }, { received_at: "desc" }],
          take: 100,
        })
      : [];
    link_id = clicks[0]?.link_id ?? null;
    assists = [...new Set(clicks.map((c) => c.link_id!))].filter(
      (id) => id !== link_id,
    );
    if (!link_id) reason = "no_click";
  }
  await tx.conversion_events.createMany({
    data: [
      {
        workspace_id,
        source_event_id: event.id,
        type: event.type,
        digest,
        occurred_at: new Date(occurred),
        consent: event.consent,
        visitor,
        link_id,
        assists,
        reason,
        simulated,
      },
    ],
  });
  await tx.event_keys.update({
    where: { workspace_id },
    data: { last_event_at: new Date(now) },
  });
  // The first event starts the daily cleanup and weekly summary.
  await tx.automation_queue.createMany({
    data: [{ workspace_id, kind: "insights", subject: "daily" }],
    skipDuplicates: true,
  });
  return "accepted";
}
// Never returns the sealed grant.
export async function connectionView(
  tx: Tx,
  workspace_id: string,
): Promise<Connection | null> {
  const row = await tx.search_connections.findUnique({
    where: { workspace_id },
  });
  return (
    row && {
      status: row.status as Connection["status"],
      simulated: row.simulated,
      property: row.property,
      reason: row.reason,
      importing: !!row.cursor,
      lastSync: row.last_sync_at?.toISOString() ?? null,
      through: row.last_date ? date(row.last_date) : null,
    }
  );
}
async function counts(
  tx: Tx,
  workspace_id: string,
  from: Date,
  to: Date,
  ids: string[] | null,
) {
  const rows = await tx.$queryRaw<
    {
      type: string;
      link_id: string | null;
      reason: string | null;
      n: number;
    }[]
  >`SELECT type,link_id,reason,count(*)::int AS n FROM conversion_events
    WHERE workspace_id=${workspace_id}::uuid AND occurred_at>=${from} AND occurred_at<${to} GROUP BY 1,2,3`;
  const helped = await tx.$queryRaw<{ link_id: string; n: number }[]>`
    SELECT a AS link_id,count(*)::int AS n FROM conversion_events,unnest(assists) a
    WHERE workspace_id=${workspace_id}::uuid AND occurred_at>=${from} AND occurred_at<${to} GROUP BY 1`;
  const [{ n: assisted }] = await tx.$queryRaw<[{ n: number }]>`
    SELECT count(*)::int AS n FROM conversion_events
    WHERE workspace_id=${workspace_id}::uuid AND occurred_at>=${from} AND occurred_at<${to}
    AND CASE WHEN ${ids === null} THEN cardinality(assists)>0 ELSE assists && ${ids ?? []}::uuid[] END`;
  const sum = (test: (r: (typeof rows)[number]) => boolean) =>
    rows.filter(test).reduce((n, r) => n + r.n, 0);
  const mine = (r: { link_id: string | null }) =>
    !!r.link_id && (!ids || ids.includes(r.link_id));
  const attributed = sum((r) => r.type === "form_success" && mine(r));
  const unattributed = ["no_consent", "no_click"].map((reason) => ({
    reason,
    count: sum((r) => r.type === "form_success" && r.reason === reason),
  }));
  const total: Counts = {
    visits: sum((r) => r.type === "click" && mine(r)),
    unknownVisits: sum((r) => r.type === "click" && !r.link_id),
    // With a filter, only leads that are known to match it.
    leads: ids ? attributed : sum((r) => r.type === "form_success"),
    attributed,
    assisted,
    unattributed,
  };
  const link = (id: string) => ({
    visits: sum((r) => r.type === "click" && r.link_id === id),
    leads: sum((r) => r.type === "form_success" && r.link_id === id),
    assisted: helped.find((h) => h.link_id === id)?.n ?? 0,
  });
  return { total, link };
}
const window = (from: string, to: string, timezone: string) =>
  [
    new Date(at(from, "00:00", timezone)),
    new Date(at(day(to, 1), "00:00", timezone)),
  ] as const;
const property = (
  tx: Tx,
  workspace_id: string,
  name: string,
  from: string,
  to: string,
) =>
  tx.metric_daily.findMany({
    where: {
      workspace_id,
      property: name,
      grain: "total",
      date: { gte: new Date(from), lte: new Date(to) },
    },
    orderBy: { date: "asc" },
  });
export async function report(
  tx: Tx,
  workspace_id: string,
  role: string,
  connection: Connection | null,
  input: Query,
  now = Date.now(),
): Promise<InsightsData> {
  const { from, to } = input,
    before = previous(from, to);
  const { name, timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
  });
  const filtered = !!(input.campaign || input.channel);
  const all = await tx.tracking_links.findMany({
    where: { workspace_id },
    orderBy: { created_at: "desc" },
  });
  const links = all.filter(
    (l) =>
      (!input.campaign || l.campaign_id === input.campaign) &&
      (!input.channel || l.channel === input.channel),
  );
  const ids = filtered ? links.map((l) => l.id) : null;
  const [start, end] = window(from, to, timezone);
  const now1 = await counts(tx, workspace_id, start, end, ids);
  const now0 = await counts(
    tx,
    workspace_id,
    ...window(before.from, before.to, timezone),
    ids,
  );
  const weeks = await tx.$queryRaw<
    { id: string; visits: number; leads: number }[]
  >`SELECT l.id,count(e.id) FILTER(WHERE e.type='click')::int AS visits,count(e.id) FILTER(WHERE e.type='form_success')::int AS leads
    FROM tracking_links l LEFT JOIN conversion_events e ON e.workspace_id=l.workspace_id AND e.link_id=l.id
     AND e.occurred_at>=l.published_at AND e.occurred_at<l.published_at+interval '7 days'
    WHERE l.workspace_id=${workspace_id}::uuid AND l.published_at IS NOT NULL GROUP BY l.id`;
  const perDay = await tx.$queryRaw<
    { date: string; visits: number; leads: number }[]
  >`SELECT to_char(occurred_at AT TIME ZONE ${timezone},'YYYY-MM-DD') AS date,
     count(*) FILTER(WHERE type='click' AND link_id IS NOT NULL)::int AS visits,count(*) FILTER(WHERE type='form_success')::int AS leads
    FROM conversion_events WHERE workspace_id=${workspace_id}::uuid AND occurred_at>=${start} AND occurred_at<${end}
     AND (${ids === null} OR link_id=ANY(${ids ?? []}::uuid[])) GROUP BY 1`;
  const simulated = await tx.conversion_events.count({
    where: {
      workspace_id,
      simulated: true,
      occurred_at: { gte: start, lt: end },
    },
  });
  // Compare the same number of days when Google has not caught up yet.
  const through = connection?.through ?? null;
  const covered =
    through && through >= from
      ? { from, to: through < to ? through : to }
      : null;
  const earlier = covered && {
    from: before.from,
    to: day(before.from, span(covered.from, covered.to) - 1),
  };
  const current = covered
    ? await property(
        tx,
        workspace_id,
        connection!.property,
        covered.from,
        covered.to,
      )
    : [];
  const past = earlier
    ? await property(
        tx,
        workspace_id,
        connection!.property,
        earlier.from,
        earlier.to,
      )
    : [];
  const top = async (grain: string, limit: number, byExposure = false) =>
    covered
      ? (
          await tx.$queryRaw<
            {
              key: string;
              clicks: number;
              impressions: number;
              position: number;
            }[]
          >`SELECT max(key) AS key,sum(clicks)::int AS clicks,sum(impressions)::int AS impressions,
            coalesce(sum(position*impressions)/nullif(sum(impressions),0),0)::float AS position
           FROM metric_daily WHERE workspace_id=${workspace_id}::uuid AND property=${connection!.property} AND grain=${grain}
            AND date>=${covered.from}::date AND date<=${covered.to}::date
           GROUP BY key_hash ORDER BY CASE WHEN ${byExposure} THEN sum(impressions) ELSE sum(clicks) END DESC,3 DESC,1 LIMIT ${limit}`
        ).map((r) => ({ key: r.key, ...totals([r]) }))
      : [];
  const pages = await top("page", 25);
  const weakest = pages
    .filter((p) => p.impressions >= 100 && p.ctr! < 0.02)
    .sort((a, b) => b.impressions - a.impressions)[0];
  const { since, last } = await measured(tx, workspace_id);
  const status = freshness(connection, now);
  const summaries = await tx.reports.findMany({
    where: { workspace_id },
    orderBy: { week: "desc" },
    take: 8,
  });
  const daily = Array.from({ length: span(from, to) }, (_, i) => {
    const d = day(from, i),
      search = current.find((r) => date(r.date) === d),
      site = perDay.find((r) => r.date === d);
    return {
      date: d,
      clicks: search?.clicks ?? null,
      impressions: search?.impressions ?? null,
      visits: site?.visits ?? 0,
      leads: site?.leads ?? 0,
    };
  });
  return {
    name,
    role,
    timezone,
    demo: settings().DEMO_ENABLED,
    range: { from, to },
    before,
    campaigns: [
      ...new Map(all.map((l) => [l.campaign_id, l.campaign_label])),
    ].map(([id, label]) => ({ id, label })),
    search: {
      connection,
      ...status,
      range: covered,
      before: earlier,
      current: current.length ? totals(current) : null,
      previous: past.length ? totals(past) : null,
      pages,
      queries: await top("query", 25),
      byImpressions: await top("query", 100, true),
    },
    site: {
      since,
      lastEvent: last,
      simulated,
      current: now1.total,
      previous: now0.total,
    },
    links: links.slice(0, 100).map((l): LinkRow => {
      const week = weeks.find((w) => w.id === l.id);
      return {
        id: l.id,
        title: l.title,
        channel: l.channel,
        campaign: l.campaign_label,
        url: l.url,
        published: l.published_at?.toISOString() ?? null,
        ...now1.link(l.id),
        week: week
          ? {
              visits: week.visits,
              leads: week.leads,
              complete: now - l.published_at!.getTime() >= 7 * 86400000,
            }
          : null,
      };
    }),
    daily,
    summaries: summaries.map((s) => s.data as Summary),
    next: nextAction(workspace_id, {
      connection,
      stale: status.stale,
      lastEvent: last,
      leads: now1.total.leads,
      attributed: now1.total.attributed,
      visits: now1.total.visits,
      published: all.filter((l) => l.published_at).length,
      weakest: weakest
        ? {
            key: weakest.key,
            ctr: weakest.ctr!,
            impressions: weakest.impressions,
          }
        : null,
    }),
  };
}
async function measured(tx: Tx, workspace_id: string) {
  const { _min, _max } = await tx.conversion_events.aggregate({
    where: { workspace_id },
    _min: { received_at: true },
    _max: { received_at: true },
  });
  return {
    since: _min.received_at?.toISOString() ?? null,
    last: _max.received_at?.toISOString() ?? null,
  };
}
// Saved once per week, after search data has had three days to arrive.
export async function weekly(
  tx: Tx,
  workspace_id: string,
  owner: string,
  now = Date.now(),
) {
  const { timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
  });
  const today = wall(now - 3 * 86400000, timezone).slice(0, 10);
  const monday = day(today, -((new Date(today).getUTCDay() + 6) % 7));
  const from = day(monday, -7),
    to = day(monday, -1);
  const week = new Date(from);
  if (
    await tx.reports.findUnique({
      where: { workspace_id_week: { workspace_id, week } },
    })
  )
    return;
  const connection = await connectionView(tx, workspace_id);
  const range = window(from, to, timezone);
  const { total } = await counts(tx, workspace_id, ...range, null);
  const { since } = await measured(tx, workspace_id);
  const active = !!since && new Date(since) < range[1];
  const rows = connection
    ? await property(tx, workspace_id, connection.property, from, to)
    : [];
  if (!rows.length && !total.leads && !total.visits) return;
  const data: Summary = {
    from,
    to,
    visits: active ? total.visits : null,
    leads: active ? total.leads : null,
    attributed: active ? total.attributed : null,
    clicks: rows.length ? totals(rows).clicks : null,
    impressions: rows.length ? totals(rows).impressions : null,
    through: connection?.through ?? null,
  };
  await tx.reports.createMany({ data: [{ workspace_id, week, data }] });
  const title =
    from +
    " to " +
    to +
    (active
      ? ": " + data.leads + " leads, " + data.visits + " tracked visits"
      : ": search data only");
  await tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${owner}],'report',${title},NULL)`;
}
