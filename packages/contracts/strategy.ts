import { z } from "zod";
import { day } from "./planner";
import { segments, type Segment } from "./outcomes";
import { totals, type Book } from "./sales";
import { position, positionView } from "./positioning";

const date = z.iso.date().regex(/^20/);
const line = z.string().trim().min(1).max(160);
const text = z.string().trim().max(600);
export const market = z.enum(segments);
export const audience = z.strictObject({
  name: line.max(80),
  who: text.min(1),
  problem: text.min(1),
  trigger: text,
  objection: text,
  channels: z.string().trim().max(160),
});
export type Audience = z.infer<typeof audience>;

export const metrics = {
  net_sales: { label: "Net sales", money: true, markets: ["B2B", "B2C"] },
  new_customers: {
    label: "New customers",
    money: false,
    markets: ["B2B", "B2C"],
  },
  deals_won: { label: "Deals won", money: false, markets: ["B2B"] },
  repeat_orders: { label: "Repeat orders", money: false, markets: ["B2C"] },
  // Website events carry no market, so both markets share these two counts.
  leads: { label: "Form leads", money: false, markets: ["B2B", "B2C"] },
  visits: { label: "Tracked visits", money: false, markets: ["B2B", "B2C"] },
  // Requests of the quote form and of people who called.
  requests: { label: "Quote requests", money: false, markets: ["B2B", "B2C"] },
  requests_won: {
    label: "Requests won",
    money: false,
    markets: ["B2B", "B2C"],
  },
} as const;
// These counts carry no market.
export const shared = ["leads", "visits", "requests", "requests_won"] as const;
export type Metric = keyof typeof metrics;
const metric = z.enum(Object.keys(metrics) as [Metric]);
export const horizons = [30, 60, 90] as const;

export type Facts = {
  today: string;
  book: Pick<Book, "customers" | "sales" | "entries">;
  // The first local day with a website event, or null before setup.
  since: string | null;
  days: { date: string; visits: number; leads: number }[];
  // Everybody who asked for a quote, but no spam. Won on the day it was closed.
  asks: {
    since: string | null;
    days: { date: string; asked: number; won: number }[];
  };
};
const within = (value: string, from: string, to: string) =>
  value >= from && value <= to;
// Null means that nothing was recorded, which is different from a recorded zero.
export function measure(
  f: Facts,
  key: Metric,
  segment: Segment,
  from: string,
  to: string,
): number | null {
  if (key === "leads" || key === "visits") {
    if (!f.since || f.since > to) return null;
    return f.days
      .filter((d) => within(d.date, from, to))
      .reduce((n, d) => n + d[key], 0);
  }
  if (key === "requests" || key === "requests_won") {
    if (!f.asks.since || f.asks.since > to) return null;
    return f.asks.days
      .filter((d) => within(d.date, from, to))
      .reduce((n, d) => n + d[key === "requests" ? "asked" : "won"], 0);
  }
  const people = new Set(
    f.book.customers.filter((c) => c.segment === segment).map((c) => c.id),
  );
  const sales = f.book.sales.filter((s) => people.has(s.customer));
  if (!sales.length) return null;
  if (key === "deals_won")
    return sales.filter((s) =>
      s.history.some((e) => e.stage === "Won" && within(e.day, from, to)),
    ).length;
  const owner = new Map(sales.map((s) => [s.ref, s.customer]));
  const entries = f.book.entries.filter((e) => owner.has(e.sale));
  if (key === "net_sales")
    return totals(entries.filter((e) => within(e.day, from, to))).net;
  // A split payment still counts as one order, on its first payment day.
  const orders = new Map<string, string>();
  for (const e of entries)
    if (e.kind === "payment" && e.day < (orders.get(e.sale) ?? "9999"))
      orders.set(e.sale, e.day);
  const history = new Map<string, string[]>();
  for (const [ref, paid] of orders) {
    const id = owner.get(ref)!;
    history.set(id, [...(history.get(id) ?? []), paid]);
  }
  let first = 0,
    repeat = 0;
  for (const paid of history.values()) {
    paid.sort();
    if (within(paid[0]!, from, to)) first++;
    repeat += paid.slice(1).filter((d) => within(d, from, to)).length;
  }
  return key === "new_customers" ? first : repeat;
}

export const goalInput = z
  .strictObject({
    market,
    metric,
    starts: date,
    horizon: z.union([z.literal(30), z.literal(60), z.literal(90)]),
    target: z.int().min(1).max(999999999999),
  })
  .refine((g) =>
    (metrics[g.metric].markets as readonly string[]).includes(g.market),
  );
export type GoalInput = z.infer<typeof goalInput>;
export type GoalState =
  "upcoming" | "no_data" | "reached" | "on_pace" | "behind" | "missed";
export const goalEnd = (g: { starts: string; horizon: number }) =>
  day(g.starts, g.horizon - 1);
export function progress(f: Facts, g: GoalInput) {
  const end = goalEnd(g);
  const last = f.today < end ? f.today : end;
  const elapsed =
    f.today < g.starts
      ? 0
      : Math.round((Date.parse(last) - Date.parse(g.starts)) / 86400000) + 1;
  const value = elapsed ? measure(f, g.metric, g.market, g.starts, last) : null;
  const expected = Math.round((g.target * elapsed) / g.horizon);
  const state: GoalState = !elapsed
    ? "upcoming"
    : value === null
      ? "no_data"
      : value >= g.target
        ? "reached"
        : f.today > end
          ? "missed"
          : value >= expected * 0.9
            ? "on_pace"
            : "behind";
  return {
    value,
    expected,
    elapsed,
    end,
    state,
    // A straight line from the first week on. It is a pace, not a forecast.
    pace:
      value !== null && elapsed >= 7
        ? Math.round((value / elapsed) * g.horizon)
        : null,
  };
}

export const experimentInput = z
  .strictObject({
    name: line.max(80),
    hypothesis: text.min(1),
    a: z.uuid(),
    b: z.uuid(),
    starts: date,
    ends: date,
    minimum: z.int().min(30).max(100000),
  })
  .refine(
    (e) =>
      e.a !== e.b && e.ends >= day(e.starts, 6) && e.ends <= day(e.starts, 90),
    {
      message:
        "Compare two different posts for at least 7 and at most 91 days.",
    },
  );
export type ExperimentInput = z.infer<typeof experimentInput>;
export type Arm = { visitors: number; leads: number };
// Abramowitz and Stegun 7.1.26. The error stays below 0.0000002.
function tail(z: number) {
  const x = Math.abs(z) / Math.SQRT2,
    t = 1 / (1 + 0.3275911 * x);
  return (
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) *
    Math.exp(-x * x)
  );
}
export type Verdict = "waiting" | "small" | "same" | "a" | "b";
export function judge(e: ExperimentInput, a: Arm, b: Arm, today: string) {
  const rate = (v: Arm) => (v.visitors ? v.leads / v.visitors : null);
  const ra = rate(a),
    rb = rate(b);
  const enough = a.visitors >= e.minimum && b.visitors >= e.minimum;
  // Reading a result early makes a lucky streak look like a winner.
  if (today <= e.ends || !enough || ra === null || rb === null)
    return {
      verdict: "waiting" as Verdict,
      rates: [ra, rb],
      p: null,
      interval: null,
    };
  const gap = rb - ra;
  const spread = Math.sqrt(
    (ra * (1 - ra)) / a.visitors + (rb * (1 - rb)) / b.visitors,
  );
  const interval = [gap - 1.96 * spread, gap + 1.96 * spread];
  const counts = [a, b].flatMap((v) => [v.leads, v.visitors - v.leads]);
  if (counts.some((n) => n < 5))
    return { verdict: "small" as Verdict, rates: [ra, rb], p: null, interval };
  const pooled = (a.leads + b.leads) / (a.visitors + b.visitors);
  const error = Math.sqrt(
    pooled * (1 - pooled) * (1 / a.visitors + 1 / b.visitors),
  );
  const p = tail(gap / error);
  return {
    verdict: (p >= 0.05 ? "same" : gap > 0 ? "b" : "a") as Verdict,
    rates: [ra, rb],
    p,
    interval,
  };
}
export const verdicts: Record<Verdict, string> = {
  waiting: "Still collecting. The result stays hidden until the end date.",
  small: "Too few leads to compare. Extend the test or choose a busier post.",
  same: "No clear difference. Keep either version.",
  a: "Version A had the higher lead rate.",
  b: "Version B had the higher lead rate.",
};

export const areas = [
  "Risk",
  "Revenue",
  "Demand",
  "Retention",
  "Reputation",
  "Content",
  "Measurement",
  "Strategy",
] as const;
export const approvals = {
  none: "No approval needed",
  creative: "Creative approval",
  targeting: "Targeting approval",
  claims: "Claims approval",
  spend: "Spend approval",
} as const;
const advice = z.strictObject({
  key: z.string().min(1).max(160),
  area: z.enum(areas),
  title: z.string().min(1).max(200),
  why: z.string().min(1).max(600),
  evidence: z
    .array(z.strictObject({ label: z.string(), value: z.string() }))
    .min(1)
    .max(6),
  step: z.string().min(1).max(300),
  href: z.string().startsWith("/workspace/"),
  approval: z.enum(Object.keys(approvals) as [keyof typeof approvals]),
  // 3 stops harm, 2 moves a goal, 1 improves the system.
  impact: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  confidence: z.enum(["high", "medium", "low"]),
  phase: z.union([z.literal(30), z.literal(60), z.literal(90)]),
  metric: metric.nullable(),
  market: market.nullable(),
});
export type Advice = z.infer<typeof advice>;
export { advice as adviceShape };
export const rubric = z.strictObject({
  specific: z.int().min(1).max(5),
  factual: z.int().min(1).max(5),
  useful: z.int().min(1).max(5),
});
export type Rubric = z.infer<typeof rubric>;
export const gateSize = 20;
// The handbook asks for a median of at least 4 before a paid model may write.
export function gate(scores: Rubric[]) {
  const median = (key: keyof Rubric) => {
    const list = scores.map((s) => s[key]).sort((a, b) => a - b),
      half = Math.floor(list.length / 2);
    return !list.length
      ? null
      : list.length % 2
        ? list[half]!
        : (list[half - 1]! + list[half]!) / 2;
  };
  const medians = {
    specific: median("specific"),
    factual: median("factual"),
    useful: median("useful"),
  };
  return {
    scored: scores.length,
    needed: gateSize,
    medians,
    passed:
      scores.length >= gateSize &&
      Object.values(medians).every((m) => m !== null && m >= 4),
  };
}

const id = z.uuid(),
  revision = z.int().nonnegative(),
  known = z.int().positive();
export const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("audience"),
    id,
    revision,
    market,
    profile: audience,
  }),
  z.strictObject({ action: z.literal("position"), revision, position }),
  z.strictObject({
    action: z.literal("audience_archive"),
    id,
    revision: known,
  }),
  z.strictObject({ action: z.literal("goal"), id, goal: goalInput }),
  z.strictObject({ action: z.literal("goal_close"), id, revision: known }),
  z.strictObject({
    action: z.literal("experiment"),
    id,
    design: experimentInput,
  }),
  z.strictObject({
    action: z.literal("experiment_close"),
    id,
    revision: known,
    note: text,
  }),
  z.strictObject({
    action: z.literal("decide"),
    key: z.string().min(1).max(160),
    state: z.enum(["accepted", "dismissed"]),
    note: z.string().trim().max(400),
    task: z.strictObject({ assignee: z.uuid(), due: date }).nullable(),
    review: date.nullable(),
  }),
  z.strictObject({
    action: z.literal("outcome"),
    id,
    revision: known,
    outcome: z.enum(["worked", "mixed", "failed"]),
    note: z.string().trim().max(400),
  }),
  z.strictObject({
    action: z.literal("score"),
    id,
    revision: known,
    score: rubric,
  }),
  z.strictObject({
    action: z.literal("briefing"),
    revision,
    active: z.boolean(),
    weekday: z.int().min(0).max(6),
    clock: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  }),
]);
export type Command = z.infer<typeof command>;

const count = z.int().nonnegative(),
  money = z.int().nullable();
export const scorecard = z.strictObject({
  market,
  month: z.string(),
  net: money,
  previous: money,
  target: money,
  spend: money,
  contribution: money,
  customers: count.nullable(),
  acquisition: z.number().nullable(),
  // Recorded net sales divided by paying customers, over all time.
  value: z.number().nullable(),
  // Net sales for each dollar of marketing in the month.
  returns: z.number().nullable(),
  openDeals: count,
  openValue: count,
});
export type Scorecard = z.infer<typeof scorecard>;
export const goalView = z.strictObject({
  id,
  revision: known,
  market,
  metric,
  starts: z.string(),
  horizon: z.int(),
  target: z.int(),
  baseline: z.int().nullable(),
  value: z.int().nullable(),
  expected: z.int(),
  elapsed: z.int(),
  end: z.string(),
  pace: z.int().nullable(),
  state: z.enum([
    "upcoming",
    "no_data",
    "reached",
    "on_pace",
    "behind",
    "missed",
  ]),
});
export type GoalView = z.infer<typeof goalView>;
const arm = z.strictObject({ visitors: count, leads: count });
export const experimentView = z.strictObject({
  id,
  revision: known,
  design: experimentInput,
  labels: z.tuple([z.string(), z.string()]),
  a: arm,
  b: arm,
  verdict: z.enum(Object.keys(verdicts) as [Verdict]),
  rates: z.array(z.number().nullable()),
  p: z.number().nullable(),
  interval: z.array(z.number()).nullable(),
  closed: z.strictObject({ note: z.string(), at: z.string() }).nullable(),
});
export type ExperimentView = z.infer<typeof experimentView>;
export const decisionView = z.strictObject({
  id,
  revision: known,
  advice,
  state: z.enum(["accepted", "dismissed"]),
  note: z.string(),
  at: z.string(),
  review: z.string().nullable(),
  baseline: z
    .strictObject({ value: z.int().nullable(), days: z.int() })
    .nullable(),
  now: z.int().nullable(),
  outcome: z.enum(["worked", "mixed", "failed"]).nullable(),
  measured: z.int().nullable(),
  score: rubric.nullable(),
});
export type DecisionView = z.infer<typeof decisionView>;
export const briefing = z.strictObject({
  day: z.string(),
  headline: z.string(),
  good: z.array(z.string()),
  risks: z.array(z.string()),
  decide: z.array(z.string()),
  next: z.array(z.string()),
});
export type Briefing = z.infer<typeof briefing>;
export const desk = z.strictObject({
  today: z.string(),
  timezone: z.string(),
  demo: z.boolean(),
  scorecards: z.array(scorecard),
  // Quote requests of the month so far. They carry no market.
  demand: z.strictObject({
    asked: count,
    won: count,
    value: count,
    unpriced: count,
    // Everybody who still waits for an answer, from any month.
    waiting: count,
    typicalMinutes: count.nullable(),
    spent: money,
    perRequest: count.nullable(),
  }),
  position: positionView,
  goals: z.array(goalView),
  audiences: z.array(
    z.strictObject({ id, revision: known, market, profile: audience }),
  ),
  experiments: z.array(experimentView),
  links: z.array(
    z.strictObject({ id, title: z.string(), channel: z.string() }),
  ),
  advice: z.array(advice),
  decisions: z.array(decisionView),
  briefing,
  history: z.array(briefing),
  plan: z.strictObject({
    revision,
    active: z.boolean(),
    weekday: z.int(),
    clock: z.string(),
    next: z.string().nullable(),
    issue: z.string().nullable(),
  }),
  team: z.array(z.strictObject({ id, label: z.string(), owner: z.boolean() })),
  gate: z.strictObject({
    scored: count,
    needed: count,
    passed: z.boolean(),
    medians: z.strictObject({
      specific: z.number().nullable(),
      factual: z.number().nullable(),
      useful: z.number().nullable(),
    }),
  }),
  model: z.boolean(),
});
export type Desk = z.infer<typeof desk>;

export const usd = (cents: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
export const show = (key: Metric, value: number | null) =>
  value === null
    ? "No data"
    : metrics[key].money
      ? usd(value)
      : value.toLocaleString("en-US");

// Steps an owner can follow for each kind of buyer. They hold no claims about the business.
export const playbooks: Record<
  Segment,
  { stage: string; aim: string; make: string; measure: string; path: string }[]
> = {
  B2B: [
    {
      stage: "Find",
      aim: "Reach the people who feel the problem and those who sign.",
      make: "One article on the problem and LinkedIn posts from the same source.",
      measure: "Tracked visits and form leads",
      path: "plan",
    },
    {
      stage: "Qualify",
      aim: "Confirm need, budget, timing and decision maker within one day.",
      make: "A lead routing workflow with a named owner for each new account.",
      measure: "Leads that become qualified",
      path: "automation",
    },
    {
      stage: "Propose",
      aim: "Answer the main objection before price comes up.",
      make: "A comparison page and a follow-up reminder three days after the proposal.",
      measure: "Proposals won, days to close",
      path: "insights-sales",
    },
    {
      stage: "Grow",
      aim: "Turn delivered work into renewals and introductions.",
      make: "A result summary the customer approves, then a referral request.",
      measure: "Net sales per customer",
      path: "cmo-reports",
    },
  ],
  B2C: [
    {
      stage: "Discover",
      aim: "Show the result in a photo people stop for.",
      make: "Instagram, Pinterest and Google Business posts from one approved photo set.",
      measure: "Tracked visits",
      path: "plan",
    },
    {
      stage: "Decide",
      aim: "Remove doubt about fit, delivery and returns.",
      make: "A FAQ article and answers to the questions in your inbox.",
      measure: "Visits that become orders",
      path: "brand",
    },
    {
      stage: "Buy",
      aim: "Keep the path from post to payment short.",
      make: "One clear action per post and a checkout check on a phone.",
      measure: "New customers, spend per new customer",
      path: "insights-performance",
    },
    {
      stage: "Return",
      aim: "Earn the second order before chasing the next stranger.",
      make: "Welcome, reorder and win-back workflows with owner approval.",
      measure: "Repeat orders",
      path: "automation",
    },
  ],
};
// The model may order and explain existing advice. It cannot add an action.
export const narrative = z.strictObject({
  summary: z.string().min(1).max(700),
  priorities: z
    .array(
      z.strictObject({
        key: z.string().min(1).max(160),
        reason: z.string().min(1).max(300),
      }),
    )
    .min(1)
    .max(3),
});
export type Narrative = z.infer<typeof narrative>;
