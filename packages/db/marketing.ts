import type { Prisma, budget_plans } from "@prisma/client";
import { at } from "../contracts/agency";
import {
  budgetContent,
  emptyBudget,
  lineAdvice,
  lineKeys,
  lines,
  per,
  sum,
  type BudgetView,
  type Line,
} from "../contracts/budget";
import { wall } from "../contracts/calendar";
import { shift } from "../contracts/customer-sources";
import { median, type Source } from "../contracts/leads";
import { figures, segments, summary } from "../contracts/outcomes";
import { day } from "../contracts/planner";
import {
  position,
  statement,
  type PositionView,
} from "../contracts/positioning";
import {
  ask,
  monthsOf,
  moveQuarter,
  outcomes,
  quarterOf,
  reviewContent,
  spanOf,
  type QuarterView,
  type Total,
} from "../contracts/quarter";
import {
  adviceShape,
  experimentInput,
  goalEnd,
  judge,
  measure,
  progress,
  type Arm,
  type Facts,
} from "../contracts/strategy";
import type { Evidence } from "../contracts/advice";
import { readPeople } from "./customer-mail";
import { readDesk as readReviews } from "./reputation";
import { asGoal, readFacts } from "./strategy";
type Tx = Prisma.TransactionClient;
const hour = 3600000,
  dayLong = 24 * hour;
const zoneOf = async (tx: Tx, id: string) =>
  (
    await tx.workspace.findUniqueOrThrow({
      where: { id },
      select: { timezone: true },
    })
  ).timezone;
export async function readPosition(
  tx: Tx,
  workspace_id: string,
  business: string,
): Promise<PositionView> {
  const row = await tx.positions.findUnique({ where: { workspace_id } });
  const facts = await tx.brand_facts.findMany({
    where: {
      workspace_id,
      state: "approved",
      field: { in: ["offer", "location"] },
    },
    select: { id: true, value: true },
    orderBy: [{ locked: "desc" }, { updated_at: "desc" }, { id: "asc" }],
    take: 100,
  });
  const content = row && position.parse(row.content);
  const proof = (content?.proof ?? []).flatMap(
    (id) => facts.find((f) => f.id === id)?.value ?? [],
  );
  return {
    revision: row?.revision ?? 0,
    content,
    statement: content && statement(content, business),
    proof,
    lost: (content?.proof.length ?? 0) - proof.length,
    facts,
  };
}
// One total for each month and market. The saved figure comes first.
async function readFigures(tx: Tx, workspace_id: string, months: string[]) {
  const rows = await tx.monthly_outcomes.findMany({
    where: { workspace_id, month: { in: months } },
  });
  return (month: string, market: string) => {
    const row = rows.find((r) => r.month === month && r.segment === market);
    return row ? figures.parse(row.figures) : null;
  };
}
type Found = {
  month: string;
  heard: string | null;
  asked: number;
  won: number;
  value: bigint;
  unpriced: number;
};
// Requests by month and by the answer to "How did you find us?". The database
// counts, because a busy business has thousands of them.
async function readFound(
  tx: Tx,
  workspace_id: string,
  zone: string,
  from: string,
  to: string,
) {
  const since = new Date(at(from + "-01", "00:00", zone)),
    until = new Date(at(shift(to, 1) + "-01", "00:00", zone));
  return tx.$queryRaw<Found[]>`
    SELECT to_char(received_at AT TIME ZONE ${zone},'YYYY-MM') AS month,heard,count(*)::int AS asked,
     count(*) FILTER(WHERE state='won')::int AS won,
     COALESCE(sum(value) FILTER(WHERE state='won'),0)::bigint AS value,
     count(*) FILTER(WHERE state='won' AND value IS NULL)::int AS unpriced
    FROM quote_requests WHERE workspace_id=${workspace_id}::uuid AND state<>'spam'
     AND received_at>=${since} AND received_at<${until} GROUP BY 1,2`;
}
const plus = (list: number[]) => list.reduce((n, x) => n + x, 0);
const tally = (rows: Found[]) => ({
  asked: plus(rows.map((r) => r.asked)),
  won: plus(rows.map((r) => r.won)),
  value: plus(rows.map((r) => Number(r.value))),
  unpriced: plus(rows.map((r) => r.unpriced)),
});
export async function readBudget(
  tx: Tx,
  workspace_id: string,
  asked?: string,
  now = Date.now(),
) {
  const zone = await zoneOf(tx, workspace_id);
  const month = asked ?? wall(now, zone).slice(0, 7);
  return (await readBudgets(tx, workspace_id, [month], zone, now))[0]!;
}
// One view for each of the months, which follow each other.
async function readBudgets(
  tx: Tx,
  workspace_id: string,
  months: string[],
  zone: string,
  now: number,
): Promise<BudgetView[]> {
  const today = wall(now, zone).slice(0, 7),
    first = months[0]!,
    last = months.at(-1)!;
  const plans = await tx.budget_plans.findMany({
    where: { workspace_id, month: { in: [shift(first, -1), ...months] } },
  });
  // A month that has not come yet has no requests.
  const requests =
    first > today ? [] : await readFound(tx, workspace_id, zone, first, last);
  const costs = await tx.ad_costs.groupBy({
    by: ["day"],
    where: { workspace_id, day: { gte: first + "-01", lte: last + "-31" } },
    _sum: { amount: true },
  });
  const figure = await readFigures(tx, workspace_id, months);
  return months.map((month) =>
    viewBudget(month, today, plans, requests, costs, figure),
  );
}
function viewBudget(
  month: string,
  today: string,
  plans: budget_plans[],
  requests: Found[],
  costs: { day: string; _sum: { amount: bigint | null } }[],
  figure: Awaited<ReturnType<typeof readFigures>>,
): BudgetView {
  const find = (m: string) => plans.find((p) => p.month === m);
  const row = find(month),
    old = find(shift(month, -1));
  const content = row ? budgetContent.parse(row.content) : emptyBudget();
  const come = month <= today,
    mine = come ? requests.filter((r) => r.month === month) : [],
    paid = come ? costs.filter((c) => c.day.startsWith(month + "-")) : [];
  const adSpend = paid.length
    ? plus(paid.map((c) => Number(c._sum.amount)))
    : null;
  const used = new Set<string | null>(
    lineKeys.flatMap((k) => lines[k].source ?? []),
  );
  const view = lineKeys.map((key) => {
    const { source } = lines[key],
      { planned, spent: written } = content.lines[key];
    const imported = key === "ads" && adSpend !== null;
    const spent = imported ? adSpend : written;
    const result = tally(source ? mine.filter((r) => r.heard === source) : []);
    return {
      key,
      planned,
      spent,
      imported,
      ...result,
      perRequest: per(spent, result.asked),
      perJob: per(spent, result.won),
      advice: lineAdvice({ source, spent, ...result }),
    };
  });
  const elsewhere = tally(mine.filter((r) => !used.has(r.heard)));
  const spent = sum(view.map((l) => l.spent)),
    { asked: people, won, value, unpriced } = tally(mine);
  const before = old && budgetContent.parse(old.content).lines;
  return {
    month,
    today,
    revision: row?.revision ?? 0,
    note: content.note,
    lines: view,
    elsewhere,
    total: {
      planned: sum(view.map((l) => l.planned)),
      spent,
      asked: people,
      won,
      value,
      unpriced,
      perRequest: per(spent, people),
      perJob: per(spent, won),
    },
    figures: {
      budget: sum(segments.map((s) => figure(month, s)?.budget ?? null)),
      spend: sum(segments.map((s) => figure(month, s)?.spend ?? null)),
    },
    before: before
      ? (Object.fromEntries(
          lineKeys.map((k) => [k, before[k].planned]),
        ) as Record<Line, number | null>)
      : null,
  };
}
// The first quarter with a sale, a request, a post or a saved month.
async function firstQuarter(tx: Tx, workspace_id: string, zone: string) {
  const [row] = await tx.$queryRaw<[{ month: string | null }]>`
    SELECT LEAST(
     (SELECT to_char(min(received_at) AT TIME ZONE ${zone},'YYYY-MM') FROM quote_requests WHERE workspace_id=${workspace_id}::uuid AND state<>'spam'),
     (SELECT to_char(min(published_at) AT TIME ZONE ${zone},'YYYY-MM') FROM tracking_links WHERE workspace_id=${workspace_id}::uuid),
     (SELECT min(month) FROM monthly_outcomes WHERE workspace_id=${workspace_id}::uuid),
     (SELECT min(month) FROM budget_plans WHERE workspace_id=${workspace_id}::uuid),
     (SELECT left(min(day),7) FROM sales_entries WHERE workspace_id=${workspace_id}::uuid)) AS month`;
  return row.month ? quarterOf(row.month) : null;
}
export async function readQuarter(
  tx: Tx,
  workspace_id: string,
  // The counts of a test that is still open.
  arms: (row: { design: Prisma.JsonValue }) => Promise<[Arm, Arm]>,
  asked?: string,
  now = Date.now(),
): Promise<QuarterView> {
  const zone = await zoneOf(tx, workspace_id),
    today = wall(now, zone).slice(0, 10),
    running = quarterOf(today);
  const quarter = asked && asked < running ? asked : running,
    { from, to } = spanOf(quarter),
    prior = moveQuarter(quarter, -1);
  const start = (d: string) => new Date(at(d, "00:00", zone));
  // A goal may have begun 89 days before the quarter.
  const back = Math.max(
    189,
    Math.round((Date.parse(today) - Date.parse(from)) / dayLong) + 95,
  );
  const facts = await readFacts(tx, workspace_id, zone, now, back);
  const months = [...monthsOf(prior), ...monthsOf(quarter)];
  const figure = await readFigures(tx, workspace_id, months);
  const costs = await tx.ad_costs.findMany({
    where: {
      workspace_id,
      day: { gte: months[0] + "-01", lte: to },
    },
    select: { day: true, market: true, amount: true },
  });
  const plans = await tx.budget_plans.findMany({
    where: { workspace_id, month: { in: months } },
  });
  const since = start(months[0] + "-01"),
    until = start(day(to, 1));
  const requests = await readFound(
    tx,
    workspace_id,
    zone,
    months[0]!,
    months.at(-1)!,
  );
  const posts = await tx.$queryRaw<{ month: string; published: number }[]>`
    SELECT to_char(published_at AT TIME ZONE ${zone},'YYYY-MM') AS month,count(*)::int AS published
    FROM tracking_links WHERE workspace_id=${workspace_id}::uuid
     AND published_at>=${since} AND published_at<${until} GROUP BY 1`;
  const count = (month: string): Total => {
    const first = month + "-01",
      last = day(shift(month, 1) + "-01", -1);
    const both = (
      saved: (f: NonNullable<ReturnType<typeof figure>>) => number | null,
      other: (market: (typeof segments)[number]) => number | null,
    ) =>
      sum(
        segments.map((s) => {
          const f = figure(month, s);
          return (f && saved(f)) ?? other(s);
        }),
      );
    const ads = (market?: string) => {
      const rows = costs.filter(
        (c) =>
          c.day.startsWith(month + "-") && (!market || c.market === market),
      );
      return rows.length
        ? rows.reduce((n, c) => n + Number(c.amount), 0)
        : null;
    };
    const plan = plans.find((p) => p.month === month);
    const written =
      plan &&
      sum(
        Object.entries(budgetContent.parse(plan.content).lines).map(([k, l]) =>
          k === "ads" ? (ads() ?? l.spent) : l.spent,
        ),
      );
    const saved = segments.some((s) => figure(month, s)?.spend != null);
    const mine = requests.filter((r) => r.month === month);
    return {
      net: both(
        (f) => summary(f).net,
        (s) => measure(facts, "net_sales", s, first, last),
      ),
      // Three records of the same money. The first one with a number counts.
      spend: saved ? both((f) => f.spend, ads) : (written ?? ads()),
      customers: both(
        (f) => f.customers,
        (s) => measure(facts, "new_customers", s, first, last),
      ),
      asked: plus(mine.map((r) => r.asked)),
      won: plus(mine.map((r) => r.won)),
      published: posts.find((p) => p.month === month)?.published ?? 0,
    };
  };
  const add = (list: Total[]): Total => {
    const all = <K extends keyof Total>(k: K) =>
      sum(list.map((t) => t[k])) as Total[K];
    return {
      net: all("net"),
      spend: all("spend"),
      customers: all("customers"),
      asked: all("asked"),
      won: all("won"),
      published: all("published"),
    };
  };
  const rows = monthsOf(quarter)
    .filter((m) => m <= today.slice(0, 7))
    .map((month) => ({ month, ...count(month) }));
  const inside = requests.filter((r) => r.month >= monthsOf(quarter)[0]!);
  const sources = [...new Set(inside.map((r) => r.heard))]
    .map((source) => {
      const mine = inside.filter((r) => r.heard === source);
      return {
        source: source as Source | null,
        asked: plus(mine.map((r) => r.asked)),
        won: plus(mine.map((r) => r.won)),
        value: plus(mine.map((r) => Number(r.value))),
      };
    })
    .sort(
      (a, b) =>
        Number(!a.source) - Number(!b.source) ||
        b.asked - a.asked ||
        b.won - a.won,
    );
  const goals = (
    await tx.goals.findMany({
      where: { workspace_id },
      orderBy: [{ starts: "asc" }, { id: "asc" }],
    })
  )
    .map((g) => ({
      id: g.id,
      revision: g.revision,
      ...asGoal(g),
      baseline: g.baseline === null ? null : Number(g.baseline),
      ...progress(facts, asGoal(g)),
      closed: g.closed,
    }))
    // Goals that ended here. The running quarter also shows the open ones.
    .filter(
      (g) =>
        goalEnd(g) >= from &&
        (goalEnd(g) <= to || (quarter === running && !g.closed)),
    )
    .slice(0, 24);
  const decisions = await tx.decisions.findMany({
    where: {
      workspace_id,
      created_at: { gte: start(from), lt: start(day(to, 1)) },
    },
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
  });
  const accepted = decisions.filter((d) => d.state === "accepted");
  const tests = [];
  for (const row of await tx.experiments.findMany({
    where: { workspace_id },
    orderBy: { id: "asc" },
  })) {
    const design = experimentInput.parse(row.design);
    const saved = row.result as {
      a: Arm;
      b: Arm;
      note: string;
      at: string;
    } | null;
    const ended = saved?.at ?? design.ends;
    if (ended < from || ended > to || (!saved && design.ends >= today))
      continue;
    const [a, b] = saved ? [saved.a, saved.b] : await arms(row);
    tests.push({
      name: design.name,
      verdict: judge(design, a, b, saved?.at ?? today).verdict,
      note: saved?.note ?? "",
    });
  }
  const review = await tx.quarter_reviews.findUnique({
    where: { workspace_id_quarter: { workspace_id, quarter } },
  });
  const view = {
    total: add(rows),
    before: add(monthsOf(prior).map(count)),
    sources,
    goals,
    decisions: {
      accepted: accepted.length,
      dismissed: decisions.length - accepted.length,
      open: accepted.filter((d) => !d.outcome).length,
      results: accepted.flatMap((d) =>
        d.outcome
          ? [
              {
                title: adviceShape.parse(d.advice).title,
                outcome: d.outcome as (typeof outcomes)[number],
                note: d.note,
              },
            ]
          : [],
      ),
    },
  };
  return {
    quarter,
    current: quarter === running,
    first: await firstQuarter(tx, workspace_id, zone),
    months: rows,
    ...view,
    tests,
    questions: ask(view),
    revision: review?.revision ?? 0,
    content: review && reviewContent.parse(review.content),
  };
}
// What people ask for and how the business answers, for the advice of the desk.
export async function readSignals(
  tx: Tx,
  workspace_id: string,
  business: string,
  zone: string,
  facts: Facts,
  now: number,
): Promise<
  Pick<Evidence, "customers" | "plan"> & {
    budget: BudgetView;
    position: PositionView;
  }
> {
  const { today, book } = facts;
  const ago = (days: number) => new Date(now - days * dayLong);
  const counted = {
    workspace_id,
    state: { not: "spam" },
  };
  const form = await tx.quote_forms.findUnique({
    where: { workspace_id },
    select: { active: true },
  });
  const rows = await tx.quote_requests.findMany({
    where: {
      ...counted,
      OR: [
        { received_at: { gte: ago(90) } },
        { closed_at: { gte: ago(180) } },
        { state: "new" },
      ],
    },
    select: {
      state: true,
      heard: true,
      value: true,
      manual: true,
      received_at: true,
      answered_at: true,
      closed_at: true,
    },
  });
  const waiting = rows.filter((r) => r.state === "new"),
    recent = rows.filter((r) => r.received_at >= ago(90));
  const answers = rows.flatMap((r) =>
    r.answered_at && !r.manual && r.received_at >= ago(28)
      ? [Math.max(0, Math.round((+r.answered_at - +r.received_at) / 60000))]
      : [],
  );
  const closed = (from: number, to: number) => {
    const mine = rows.filter(
      (r) => r.closed_at && r.closed_at >= ago(from) && r.closed_at < ago(to),
    );
    return {
      won: mine.filter((r) => r.state === "won").length,
      lost: mine.filter((r) => r.state === "lost").length,
    };
  };
  const named = new Map<Source, number>();
  for (const r of recent)
    if (r.heard)
      named.set(r.heard as Source, (named.get(r.heard as Source) ?? 0) + 1);
  const [top] = [...named].sort((a, b) => b[1] - a[1]);
  const reviews = await readReviews(tx, workspace_id, now, book);
  const people = await readPeople(tx, workspace_id, book);
  const mails = people.flatMap((p) => p.lastMail ?? []).sort();
  const thisMonth = wall(now, zone).slice(0, 7);
  const [last, budget] = (await readBudgets(
    tx,
    workspace_id,
    [shift(thisMonth, -1), thisMonth],
    zone,
    now,
  )) as [BudgetView, BudgetView];
  const chosen = await readPosition(tx, workspace_id, business);
  // The first month of a quarter is the time to look back.
  const ended = moveQuarter(quarterOf(today), -1),
    month = today.slice(0, 7);
  let review: string | null = null;
  if (month === monthsOf(quarterOf(today))[0]) {
    const first = await firstQuarter(tx, workspace_id, zone);
    const done = await tx.quarter_reviews.count({
      where: { workspace_id, quarter: ended },
    });
    if (first && first <= ended && !done) review = ended;
  }
  return {
    budget,
    position: chosen,
    customers: {
      form: form?.active ?? false,
      waiting: waiting.length,
      oldestHours: Math.max(
        0,
        ...waiting.map((r) => Math.floor((now - +r.received_at) / hour)),
      ),
      week: recent.filter((r) => r.received_at >= ago(7)).length,
      answered: answers.length,
      typicalMinutes: median(answers),
      recent: {
        asked: recent.length,
        silent: recent.filter((r) => !r.heard).length,
        unpriced: recent.filter((r) => r.state === "won" && r.value === null)
          .length,
        top: top ? { source: top[0], asked: top[1] } : null,
      },
      closed: closed(90, 0),
      closedBefore: closed(180, 90),
      reviews: {
        link: !!reviews.setup.link,
        unasked: reviews.people.filter((p) => !p.ask).length,
      },
      mail: {
        agreed: people.filter((p) => p.state === "agreed").length,
        daysSince: mails.length
          ? Math.floor((now - Date.parse(mails.at(-1)!)) / dayLong)
          : null,
      },
    },
    plan: {
      position: !!chosen.content,
      lostProof: chosen.lost,
      planned: budget.total.planned,
      spent: budget.total.spent,
      quiet: last.lines
        .filter((l) => l.spent && !l.asked && lines[l.key].source)
        .map((l) => ({ line: l.key, spent: l.spent! })),
      askedLastMonth: last.total.asked,
      review,
    },
  };
}
