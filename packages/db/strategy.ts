import type { Prisma, decisions, experiments, goals } from "@prisma/client";
import { at, nextWeekly } from "../contracts/agency";
import { wall } from "../contracts/calendar";
import { day } from "../contracts/planner";
import { opportunities } from "../contracts/research";
import type { Report as Seo } from "../contracts/seo";
import {
  figures,
  previous,
  segments,
  type Segment,
} from "../contracts/outcomes";
import {
  brief,
  recommend,
  scorecards,
  type Evidence,
} from "../contracts/advice";
import {
  adviceShape,
  audience,
  briefing,
  desk,
  experimentInput,
  gate,
  judge,
  measure,
  progress,
  rubric,
  type Advice,
  type Arm,
  type DecisionView,
  type Desk,
  type ExperimentInput,
  type ExperimentView,
  type Facts,
  type GoalInput,
  type GoalView,
  type Metric,
} from "../contracts/strategy";
import { settings } from "../providers";
import { connectionView, report } from "./insights";
import { team } from "./journeys";
import { readSignals } from "./marketing";
import { read } from "./sales-book";
type Tx = Prisma.TransactionClient;
export const localDay = (now: number, zone: string) =>
  wall(now, zone).slice(0, 10);
const bounds = (from: string, to: string, zone: string) =>
  [
    new Date(at(from, "00:00", zone)),
    new Date(at(day(to, 1), "00:00", zone)),
  ] as const;
export async function readFacts(
  tx: Tx,
  workspace_id: string,
  zone: string,
  now: number,
  // The longest goal needs 90 days and an equal period before it.
  back = 189,
): Promise<Facts> {
  const today = localDay(now, zone);
  const book = await read(tx, workspace_id, false);
  const { _min } = await tx.conversion_events.aggregate({
    where: { workspace_id },
    _min: { occurred_at: true },
  });
  const [start] = bounds(day(today, -back), today, zone);
  const days = await tx.$queryRaw<Facts["days"]>`
    SELECT to_char(occurred_at AT TIME ZONE ${zone},'YYYY-MM-DD') AS date,
     count(*) FILTER(WHERE type='click' AND link_id IS NOT NULL)::int AS visits,
     count(*) FILTER(WHERE type='form_success')::int AS leads
    FROM conversion_events WHERE workspace_id=${workspace_id}::uuid AND occurred_at>=${start} GROUP BY 1`;
  const asked = { workspace_id, state: { not: "spam" } };
  const { _min: first } = await tx.quote_requests.aggregate({
    where: asked,
    _min: { received_at: true },
  });
  // A request counts on the day it came and once more on the day it was won.
  const asks = await tx.$queryRaw<Facts["asks"]["days"]>`
    SELECT date,sum(asked)::int AS asked,sum(won)::int AS won FROM (
     SELECT to_char(received_at AT TIME ZONE ${zone},'YYYY-MM-DD') AS date,1 AS asked,0 AS won FROM quote_requests
      WHERE workspace_id=${workspace_id}::uuid AND state<>'spam' AND received_at>=${start}
     UNION ALL SELECT to_char(closed_at AT TIME ZONE ${zone},'YYYY-MM-DD'),0,1 FROM quote_requests
      WHERE workspace_id=${workspace_id}::uuid AND state='won' AND closed_at>=${start}) q GROUP BY date`;
  return {
    today,
    book,
    days,
    asks: {
      since: first.received_at
        ? localDay(first.received_at.getTime(), zone)
        : null,
      days: asks,
    },
    since: _min.occurred_at ? localDay(_min.occurred_at.getTime(), zone) : null,
  };
}
export const asGoal = (g: goals): GoalInput => ({
  market: g.market as Segment,
  metric: g.metric as Metric,
  starts: g.starts,
  horizon: g.horizon as 30 | 60 | 90,
  target: Number(g.target),
});
export async function arms(
  tx: Tx,
  workspace_id: string,
  e: ExperimentInput,
  zone: string,
): Promise<[Arm, Arm]> {
  const [from, to] = bounds(e.starts, e.ends, zone);
  // Only consenting visitors can be followed. Anyone who saw both versions is left out.
  const rows = await tx.$queryRaw<({ link: string } & Arm)[]>`
    WITH seen AS (SELECT visitor,min(link_id::text)::uuid AS link FROM conversion_events
      WHERE workspace_id=${workspace_id}::uuid AND type='click' AND visitor IS NOT NULL AND link_id IN (${e.a}::uuid,${e.b}::uuid)
       AND occurred_at>=${from} AND occurred_at<${to} GROUP BY visitor HAVING count(DISTINCT link_id)=1)
    SELECT s.link,count(*)::int AS visitors,count(*) FILTER(WHERE EXISTS(SELECT FROM conversion_events l
      WHERE l.workspace_id=${workspace_id}::uuid AND l.type='form_success' AND l.visitor=s.visitor AND l.link_id=s.link
       AND l.occurred_at>=${from} AND l.occurred_at<${to}))::int AS leads
    FROM seen s GROUP BY s.link`;
  const pick = (link: string): Arm => {
    const row = rows.find((r) => r.link === link);
    return { visitors: row?.visitors ?? 0, leads: row?.leads ?? 0 };
  };
  return [pick(e.a), pick(e.b)];
}
async function viewExperiment(
  tx: Tx,
  row: experiments,
  names: Map<string, string>,
  facts: Facts,
  zone: string,
): Promise<ExperimentView> {
  const design = experimentInput.parse(row.design);
  const saved = row.result as {
    a: Arm;
    b: Arm;
    note: string;
    at: string;
  } | null;
  const [a, b] = saved
    ? [saved.a, saved.b]
    : await arms(tx, row.workspace_id, design, zone);
  const result = judge(design, a, b, saved?.at ?? facts.today);
  // Before the end date only the visitor count is shown, so nobody stops a test early.
  const early = !saved && facts.today <= design.ends;
  const hide = (v: Arm) => (early ? { ...v, leads: 0 } : v);
  return {
    id: row.id,
    revision: row.revision,
    design,
    labels: [
      names.get(design.a) ?? "Removed post",
      names.get(design.b) ?? "Removed post",
    ],
    a: hide(a),
    b: hide(b),
    ...result,
    rates: early ? [null, null] : result.rates,
    closed: saved && { note: saved.note, at: saved.at },
  };
}
export async function gather(
  tx: Tx,
  workspace_id: string,
  now = Date.now(),
  complete = true,
) {
  const { timezone, name } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { timezone: true, name: true },
  });
  const facts = await readFacts(tx, workspace_id, timezone, now);
  const { today } = facts,
    month = today.slice(0, 7);
  const outcomes = await tx.monthly_outcomes.findMany({
    where: { workspace_id, month: { in: [month, previous(month)] } },
  });
  const spent = await tx.ad_costs.groupBy({
    by: ["market"],
    where: { workspace_id, day: { startsWith: month + "-" } },
    _sum: { amount: true },
  });
  const months = Object.fromEntries(
    segments.map((s) => {
      const find = (m: string) => {
        const row = outcomes.find((o) => o.segment === s && o.month === m);
        return row ? figures.parse(row.figures) : null;
      };
      const ads = spent.find((r) => r.market === s)?._sum.amount;
      return [
        s,
        {
          current: find(month),
          previous: find(previous(month)),
          ads: ads === null || ads === undefined ? null : Number(ads),
        },
      ];
    }),
  ) as Evidence["months"];
  const [start, end] = bounds(day(today, -27), today, timezone);
  const [site] = await tx.$queryRaw<[Evidence["site"]]>`
    SELECT count(*)::int AS leads,count(link_id)::int AS attributed FROM conversion_events
    WHERE workspace_id=${workspace_id}::uuid AND type='form_success' AND occurred_at>=${start} AND occurred_at<${end}`;
  const [content] = await tx.$queryRaw<[Evidence["content"]]>`
    SELECT count(*) FILTER(WHERE p.status='uncertain' OR r.delivery->>'status'='uncertain')::int AS uncertain,
     count(*) FILTER(WHERE p.status IN ('failed','blocked'))::int AS failed,
     count(*) FILTER(WHERE r.state='in_review')::int AS waiting,
     coalesce(max(extract(day FROM now()-r.updated_at)) FILTER(WHERE r.state='in_review'),0)::int AS "oldestWaiting",
     count(*) FILTER(WHERE p.status IN ('scheduled','waiting_dependency','waiting_approval') AND p.due_utc BETWEEN now() AND now()+interval '7 days')::int AS upcoming,
     count(*) FILTER(WHERE r.state='approved' AND (p.id IS NULL OR p.status='cancelled') AND coalesce(r.delivery->>'status','draft') IN ('draft','paused'))::int AS unscheduled,
     (SELECT count(*)::int FROM tracking_links l WHERE l.workspace_id=${workspace_id}::uuid AND l.published_at>=${start}) AS published
    FROM reviews r LEFT JOIN publications p ON p.workspace_id=r.workspace_id AND p.review_id=r.id WHERE r.workspace_id=${workspace_id}::uuid`;
  const audiences = await tx.audiences.findMany({
    where: { workspace_id, archived: false },
    orderBy: [{ market: "asc" }, { updated_at: "desc" }],
  });
  const goalRows = await tx.goals.findMany({
    where: { workspace_id, closed: false },
    orderBy: [{ starts: "desc" }, { id: "asc" }],
  });
  const goals: GoalView[] = goalRows.map((g) => ({
    id: g.id,
    revision: g.revision,
    ...asGoal(g),
    baseline: g.baseline === null ? null : Number(g.baseline),
    ...progress(facts, asGoal(g)),
  }));
  const links = await tx.tracking_links.findMany({
    where: { workspace_id, published_at: { not: null } },
    orderBy: { published_at: "desc" },
    select: { id: true, title: true, channel: true },
    take: 200,
  });
  const names = new Map(links.map((l) => [l.id, l.channel + " · " + l.title]));
  const tests: ExperimentView[] = [];
  for (const row of await tx.experiments.findMany({
    where: { workspace_id },
    orderBy: { id: "asc" },
  }))
    tests.push(await viewExperiment(tx, row, names, facts, timezone));
  const connection = await connectionView(tx, workspace_id);
  const search =
    complete && connection
      ? (
          await report(
            tx,
            workspace_id,
            "owner",
            connection,
            { from: day(today, -27), to: today },
            now,
          )
        ).search
      : null;
  const pages = await tx.sites.findMany({
    where: { workspace_id },
    select: { seo: true },
  });
  const audits = pages.map((p) => p.seo as Seo | null).filter((s) => !!s);
  const issues = audits
    .flatMap((s) => s.issues ?? [])
    .filter((i) => !i.ignored && !i.unknown);
  const { budget, position, ...signals } = await readSignals(
    tx,
    workspace_id,
    name,
    timezone,
    facts,
    now,
  );
  const evidence: Evidence = {
    ...signals,
    wid: workspace_id,
    facts,
    months,
    site,
    content,
    goals,
    experiments: tests,
    search: {
      connected: !!connection && connection.status === "connected",
      stale: search?.stale ?? true,
      picks: search
        ? opportunities(search.byImpressions ?? search.queries, search.stale)
        : [],
    },
    seo: {
      open: issues.length,
      example: issues[0] ? issues[0].rule + " on " + issues[0].page : null,
      competitors: audits.reduce((n, s) => n + (s.competitors?.length ?? 0), 0),
    },
    audiences: {
      B2B: audiences.filter((a) => a.market === "B2B").length,
      B2C: audiences.filter((a) => a.market === "B2C").length,
    },
    overdueTasks: await tx.office_tasks.count({
      where: { workspace_id, done_at: null, due: { lt: today } },
    }),
  };
  return { evidence, timezone, name, audiences, links, budget, position };
}
// Advice already answered this month stays out of the open list.
export async function openAdvice(
  tx: Tx,
  workspace_id: string,
  evidence: Evidence,
) {
  const all = recommend(evidence);
  const answered = new Set(
    (
      await tx.decisions.findMany({
        where: { workspace_id, key: { in: all.map((a) => a.key) } },
        select: { key: true },
      })
    ).map((d) => d.key),
  );
  return all.filter((a) => !answered.has(a.key));
}
const spanOf = (from: string, to: string) =>
  Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86400000));
export function baselineFor(facts: Facts, advice: Advice, review: string) {
  if (!advice.metric) return null;
  const days = spanOf(facts.today, review);
  return {
    value: measure(
      facts,
      advice.metric,
      advice.market ?? "B2B",
      day(facts.today, -days),
      day(facts.today, -1),
    ),
    days,
  };
}
export function measuredNow(facts: Facts, d: decisions, zone: string) {
  const advice = adviceShape.parse(d.advice);
  if (!advice.metric || !d.review_on) return null;
  const from = localDay(d.created_at.getTime(), zone),
    to = day(d.review_on, -1);
  return measure(
    facts,
    advice.metric,
    advice.market ?? "B2B",
    from,
    to < facts.today ? to : facts.today,
  );
}
export const briefingKey = (workspace_id: string) => ({
  workspace_id,
  kind: "briefing",
  subject: workspace_id,
});
export async function scheduleBriefing(
  tx: Tx,
  workspace_id: string,
  zone: string,
  plan: { active: boolean; weekday: number; clock: string },
  after: number,
) {
  const key = briefingKey(workspace_id);
  if (!plan.active) {
    await tx.automation_queue.deleteMany({ where: key });
    return;
  }
  const next_at = new Date(nextWeekly(plan.weekday, plan.clock, zone, after));
  await tx.automation_queue.upsert({
    where: { workspace_id_kind_subject: key },
    create: { ...key, next_at },
    update: { next_at, lease_token: null, lease_until: null },
  });
}
export async function readDesk(
  tx: Tx,
  workspace_id: string,
  model: boolean,
  now = Date.now(),
): Promise<Desk> {
  const { evidence, timezone, audiences, links, budget, position } =
    await gather(tx, workspace_id, now);
  const cards = scorecards(evidence),
    open = await openAdvice(tx, workspace_id, evidence);
  const rows = await tx.decisions.findMany({
    where: { workspace_id },
    orderBy: [{ created_at: "desc" }, { id: "asc" }],
    take: 60,
  });
  const scored = await tx.decisions.findMany({
    where: { workspace_id, score: { not: { equals: null } } },
    select: { score: true },
  });
  const plan = await tx.briefing_plans.findUnique({ where: { workspace_id } });
  const job = await tx.automation_queue.findFirst({
    where: briefingKey(workspace_id),
    select: { next_at: true },
  });
  const past = await tx.briefings.findMany({
    where: { workspace_id },
    orderBy: { day: "desc" },
    take: 8,
  });
  const check = gate(
    scored.flatMap((s) => (s.score ? [rubric.parse(s.score)] : [])),
  );
  return desk.parse({
    today: evidence.facts.today,
    timezone,
    demo: settings().DEMO_ENABLED,
    scorecards: cards,
    demand: {
      asked: budget.total.asked,
      won: budget.total.won,
      value: budget.total.value,
      unpriced: budget.total.unpriced,
      waiting: evidence.customers.waiting,
      typicalMinutes: evidence.customers.typicalMinutes,
      spent: budget.total.spent,
      perRequest: budget.total.perRequest,
    },
    position,
    goals: evidence.goals,
    audiences: audiences.map((a) => ({
      id: a.id,
      revision: a.revision,
      market: a.market,
      profile: audience.parse(a.profile),
    })),
    experiments: evidence.experiments,
    links,
    advice: open,
    decisions: rows.map((d): DecisionView => ({
      id: d.id,
      revision: d.revision,
      advice: adviceShape.parse(d.advice),
      state: d.state as DecisionView["state"],
      note: d.note,
      at: d.created_at.toISOString(),
      review: d.review_on,
      baseline: d.baseline as DecisionView["baseline"],
      now: measuredNow(evidence.facts, d, timezone),
      outcome: d.outcome as DecisionView["outcome"],
      measured: d.measured === null ? null : Number(d.measured),
      score: d.score ? rubric.parse(d.score) : null,
    })),
    briefing: brief(evidence, cards, open),
    history: past.map((p) => briefing.parse(p.content)),
    plan: {
      revision: plan?.revision ?? 0,
      active: plan?.active ?? false,
      weekday: plan?.weekday ?? 1,
      clock: plan?.clock ?? "08:00",
      next: job?.next_at.toISOString() ?? null,
      issue: plan?.issue ?? null,
    },
    team: await team(tx, workspace_id),
    gate: check,
    model: model && check.passed,
  });
}
