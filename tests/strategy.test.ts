import { expect, it } from "vitest";
import {
  audience,
  gate,
  goalInput,
  judge,
  measure,
  progress,
  type Facts,
  type GoalView,
} from "../packages/contracts/strategy";
import {
  brief,
  recommend,
  scorecards,
  type Evidence,
} from "../packages/contracts/advice";
import { empty } from "../packages/contracts/outcomes";
import { checkNarrative, deskInput } from "../packages/providers/advisor";
import { day } from "../packages/contracts/planner";
const id = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const today = "2026-06-30";
type Customer = Facts["book"]["customers"][number];
type Sale = Facts["book"]["sales"][number];
const person = (
  n: number,
  segment: "B2B" | "B2C",
  more: Partial<Customer> = {},
) =>
  ({
    id: id(n),
    segment,
    name: "Account " + n,
    decision: "",
    email: null,
    due: null,
    blocked: false,
    erased: false,
    revision: 1,
    ...more,
  }) as Customer;
const sale = (ref: string, customer: number, history: Sale["history"]) =>
  ({
    id: id(500 + ref.length),
    ref,
    customer: id(customer),
    title: ref,
    value: 100000,
    currency: "USD",
    campaign: null,
    revision: 1,
    history,
  }) as unknown as Sale;
const pay = (
  saleRef: string,
  on: string,
  amount: number,
  kind = "payment",
) => ({
  ref: saleRef + on + kind,
  sale: saleRef,
  kind: kind as "payment" | "refund",
  day: on,
  amount,
  currency: "USD" as const,
});
const facts = (more: Partial<Facts> = {}): Facts => ({
  today,
  since: null,
  days: [],
  asks: { since: null, days: [] },
  book: { customers: [], sales: [], entries: [] },
  ...more,
});
const evidence = (more: Partial<Evidence> = {}): Evidence => ({
  wid: id(1),
  facts: facts(),
  months: {
    B2B: { current: null, previous: null, ads: null },
    B2C: { current: null, previous: null, ads: null },
  },
  site: { attributed: 0, leads: 0 },
  search: { connected: false, stale: true, picks: [] },
  seo: { open: 0, example: null, competitors: 1 },
  content: {
    uncertain: 0,
    failed: 0,
    waiting: 0,
    oldestWaiting: 0,
    upcoming: 3,
    unscheduled: 0,
    published: 2,
  },
  audiences: { B2B: 0, B2C: 0 },
  goals: [],
  experiments: [],
  overdueTasks: 0,
  customers: {
    form: true,
    waiting: 0,
    oldestHours: 0,
    week: 0,
    answered: 0,
    typicalMinutes: null,
    recent: { asked: 0, silent: 0, unpriced: 0, top: null },
    closed: { won: 0, lost: 0 },
    closedBefore: { won: 0, lost: 0 },
    reviews: { link: true, unasked: 0 },
    mail: { agreed: 0, daysSince: null },
  },
  plan: {
    position: true,
    lostProof: 0,
    planned: null,
    spent: null,
    quiet: [],
    askedLastMonth: 0,
    review: null,
  },
  ...more,
});
const keys = (e: Evidence) => recommend(e).map((a) => a.key.split(":")[0]);
const shop = facts({
  book: {
    customers: [person(1, "B2C"), person(2, "B2C"), person(3, "B2B")],
    sales: [
      sale("A", 1, [{ stage: "Ordered", day: "2026-05-01", reason: null }]),
      sale("BB", 1, [{ stage: "Ordered", day: "2026-06-10", reason: null }]),
      sale("CCC", 2, [{ stage: "Ordered", day: "2026-06-12", reason: null }]),
      sale("DDDD", 3, [
        { stage: "New", day: "2026-05-01", reason: null },
        { stage: "Won", day: "2026-06-03", reason: "Fit" },
      ]),
    ],
    entries: [
      pay("A", "2026-05-01", 5000),
      pay("BB", "2026-06-10", 3000),
      pay("BB", "2026-06-11", 1000),
      pay("CCC", "2026-06-12", 2000),
      pay("CCC", "2026-06-20", 500, "refund"),
      pay("DDDD", "2026-06-04", 90000),
    ],
  },
});
it("measures each market from recorded entries only", () => {
  const june = ["2026-06-01", today] as const;
  expect(measure(shop, "net_sales", "B2C", ...june)).toBe(5500);
  expect(measure(shop, "net_sales", "B2B", ...june)).toBe(90000);
  // The buyer from May is not new in June. A split payment is one order.
  expect(measure(shop, "new_customers", "B2C", ...june)).toBe(1);
  expect(measure(shop, "repeat_orders", "B2C", ...june)).toBe(1);
  expect(measure(shop, "deals_won", "B2B", ...june)).toBe(1);
  expect(measure(facts(), "net_sales", "B2B", ...june)).toBeNull();
  expect(measure(shop, "leads", "B2B", ...june)).toBeNull();
  const site = facts({
    since: "2026-06-05",
    days: [{ date: "2026-06-06", visits: 8, leads: 0 }],
  });
  expect(measure(site, "leads", "B2B", ...june)).toBe(0);
  expect(measure(site, "visits", "B2B", "2026-05-01", "2026-05-31")).toBeNull();
});
it("tracks a goal by calendar days without inventing a forecast", () => {
  const goal = goalInput.parse({
    market: "B2C",
    metric: "net_sales",
    starts: "2026-06-01",
    horizon: 30,
    target: 5000,
  });
  expect(progress(shop, goal)).toMatchObject({
    value: 5500,
    elapsed: 30,
    end: today,
    state: "reached",
  });
  expect(progress(shop, { ...goal, target: 9000 })).toMatchObject({
    expected: 9000,
    state: "behind",
  });
  expect(
    progress({ ...shop, today: "2026-07-05" }, { ...goal, target: 9000 }).state,
  ).toBe("missed");
  expect(progress(shop, { ...goal, starts: "2026-07-01" }).state).toBe(
    "upcoming",
  );
  expect(progress(facts(), goal).state).toBe("no_data");
  expect(progress({ ...shop, today: "2026-06-03" }, goal).pace).toBeNull();
  // A consumer repeat order is not a business metric.
  expect(
    goalInput.safeParse({ ...goal, market: "B2B", metric: "repeat_orders" })
      .success,
  ).toBe(false);
});
it("hides an experiment result until its end date and tests the difference", () => {
  const test = {
    name: "Hook",
    hypothesis: "A question brings more leads",
    a: id(1),
    b: id(2),
    starts: "2026-06-01",
    ends: "2026-06-20",
    minimum: 100,
  };
  const run = (a: number[], b: number[], on = today) =>
    judge(
      test,
      { visitors: a[0]!, leads: a[1]! },
      { visitors: b[0]!, leads: b[1]! },
      on,
    );
  expect(run([1000, 50], [1000, 90], "2026-06-20").verdict).toBe("waiting");
  expect(run([99, 5], [1000, 90]).verdict).toBe("waiting");
  expect(run([1000, 2], [1000, 30]).verdict).toBe("small");
  expect(run([1000, 50], [1000, 55]).verdict).toBe("same");
  const win = run([1000, 50], [1000, 90]);
  expect(win.verdict).toBe("b");
  // Reference: two-proportion z = 3.5058, two-sided p = 0.000455.
  expect(win.p).toBeCloseTo(0.000455, 5);
  expect(win.interval![0]).toBeGreaterThan(0);
  expect(run([1000, 90], [1000, 50]).verdict).toBe("a");
});
it("orders advice by harm, shows evidence and never repeats without a reason", () => {
  const quiet = recommend(evidence({ facts: facts({ since: "2026-01-01" }) }));
  expect(quiet).toEqual([]);
  const e = evidence({
    facts: { ...shop, today },
    content: { ...evidence().content, uncertain: 1, upcoming: 0 },
    months: {
      B2B: {
        current: {
          ...empty(),
          sales: 90000,
          refunds: 0,
          cost: 80000,
          spend: 30000,
          budget: 20000,
        },
        previous: null,
        ads: 25000,
      },
      B2C: { current: null, previous: null, ads: null },
    },
  });
  const list = recommend(e);
  expect(list.map((a) => a.impact)).toEqual(
    list.map((a) => a.impact).sort((a, b) => b - a),
  );
  expect(new Set(list.map((a) => a.key)).size).toBe(list.length);
  expect(keys(e)).toEqual(
    expect.arrayContaining([
      "delivery_uncertain",
      "tracking_missing",
      "over_budget",
      "negative_contribution",
      "spend_gap",
      "calendar_empty",
      "no_goal",
    ]),
  );
  for (const a of list) {
    expect(a.evidence.length).toBeGreaterThan(0);
    expect(a.href).toContain(id(1));
  }
  expect(list.find((a) => a.key.startsWith("over_budget"))?.approval).toBe(
    "spend",
  );
});
it("listens to requests, reviews, past customers and the budget", () => {
  const base = evidence();
  const quiet = { ...base.customers, recent: { ...base.customers.recent } };
  expect(keys(base)).toEqual(["tracking_missing"]);
  const busy = evidence({
    customers: {
      ...quiet,
      waiting: 2,
      oldestHours: 50,
      week: 4,
      answered: 6,
      typicalMinutes: 300,
      recent: {
        asked: 18,
        silent: 6,
        unpriced: 1,
        top: { source: "google", asked: 9 },
      },
      closed: { won: 3, lost: 9 },
      closedBefore: { won: 6, lost: 6 },
      reviews: { link: false, unasked: 3 },
      mail: { agreed: 5, daysSince: null },
    },
    plan: {
      position: false,
      lostProof: 1,
      planned: 10000,
      spent: 10001,
      quiet: [{ line: "local", spent: 5000 }],
      askedLastMonth: 5,
      review: "2026-Q1",
    },
  });
  expect(new Set(keys(busy))).toEqual(
    new Set([
      "tracking_missing",
      "requests_waiting",
      "slow_answers",
      "win_rate_down",
      "one_source",
      "source_unknown",
      "jobs_unpriced",
      "reviews_unasked",
      "customers_quiet",
      "no_position",
      "proof_lost",
      "plan_over",
      "line_quiet",
      "quarter_review",
    ]),
  );
  const first = recommend(busy).find((a) =>
    a.key.startsWith("requests_waiting"),
  )!;
  expect(first).toMatchObject({ impact: 3, metric: "requests_won" });
  expect(first.evidence[1]!.value).toBe("2 days");
  expect(first.href).toBe("/workspace/leads/" + busy.wid);
  expect(brief(busy, scorecards(busy), recommend(busy)).good).toContain(
    "4 people asked for a quote in the last 7 days.",
  );
  // One step below each limit says nothing.
  const calm = evidence({
    customers: {
      ...quiet,
      waiting: 3,
      oldestHours: 23,
      answered: 4,
      typicalMinutes: 999,
      recent: {
        asked: 12,
        silent: 2,
        unpriced: 0,
        top: { source: "google", asked: 6 },
      },
      closed: { won: 1, lost: 8 },
      closedBefore: { won: 9, lost: 0 },
      reviews: { link: true, unasked: 2 },
      mail: { agreed: 9, daysSince: 89 },
    },
    plan: {
      ...base.plan,
      planned: 10000,
      spent: 10000,
      quiet: [{ line: "local", spent: 5000 }],
      askedLastMonth: 4,
    },
  });
  expect(keys(calm)).toEqual(["tracking_missing"]);
});
it("asks for a budget once money is spent without a limit", () => {
  const plan = { ...evidence().plan, spent: 7000 };
  expect(keys(evidence({ plan }))).toContain("no_budget");
  const months = {
    B2B: { current: { ...empty(), budget: 9000 }, previous: null, ads: null },
    B2C: { current: null, previous: null, ads: null },
  };
  // A budget in the monthly figures is a limit too.
  expect(keys(evidence({ plan, months }))).not.toContain("no_budget");
  expect(keys(evidence())).not.toContain("no_budget");
});
it("sends a business without a form to the form first", () => {
  const e = evidence();
  const open = (form: boolean) =>
    recommend({ ...e, customers: { ...e.customers, form } })[0]!.href;
  expect(open(true)).toBe("/workspace/insights/" + e.wid);
  expect(open(false)).toBe("/workspace/leads/" + e.wid);
});
it("counts requests and won requests as goals of both markets", () => {
  const asked = facts({
    asks: {
      since: "2026-06-02",
      days: [
        { date: "2026-06-02", asked: 2, won: 0 },
        { date: "2026-06-20", asked: 1, won: 2 },
      ],
    },
  });
  const june = ["2026-06-01", today] as const;
  expect(measure(asked, "requests", "B2B", ...june)).toBe(3);
  expect(measure(asked, "requests_won", "B2C", ...june)).toBe(2);
  expect(measure(facts(), "requests", "B2B", ...june)).toBeNull();
  expect(
    measure(asked, "requests", "B2B", "2026-05-01", "2026-05-31"),
  ).toBeNull();
});
it("asks for enough data before it judges leads and lost deals", () => {
  const days = (visits: number, leads: number, from: number) =>
    Array.from({ length: 28 }, (_, i) => ({
      date: day(today, -from - i),
      visits,
      leads,
    }));
  const site = (now: number[], then: number[]) =>
    evidence({
      facts: facts({
        since: "2026-01-01",
        days: [...days(now[0]!, now[1]!, 0), ...days(then[0]!, then[1]!, 28)],
      }),
    });
  expect(keys(site([10, 1], [10, 3]))).toContain("lead_rate_down");
  expect(keys(site([10, 3], [10, 3]))).not.toContain("lead_rate_down");
  expect(keys(site([1, 0], [1, 0]))).not.toContain("no_leads");
  expect(keys(site([2, 0], [2, 1]))).toContain("no_leads");
  const lost = (n: number) =>
    evidence({
      facts: facts({
        since: "2026-01-01",
        book: {
          customers: [person(3, "B2B")],
          entries: [],
          sales: Array.from({ length: n }, (_, i) =>
            sale("L" + i, 3, [
              { stage: "Lost", day: "2026-06-01", reason: "Price" },
            ]),
          ),
        },
      }),
    });
  expect(keys(lost(2))).not.toContain("lost_reason");
  expect(keys(lost(3))).toContain("lost_reason");
});
it("leaves people who opted out of the second-order count", () => {
  const build = (blocked: boolean) =>
    evidence({
      facts: facts({
        since: "2026-01-01",
        book: {
          customers: Array.from({ length: 6 }, (_, i) =>
            person(i + 1, "B2C", { blocked }),
          ),
          sales: Array.from({ length: 6 }, (_, i) =>
            sale("O" + i, i + 1, [
              { stage: "Ordered", day: "2026-03-01", reason: null },
            ]),
          ),
          entries: Array.from({ length: 6 }, (_, i) =>
            pay("O" + i, "2026-03-01", 1000),
          ),
        },
      }),
    });
  expect(keys(build(false))).toContain("second_order");
  expect(keys(build(true))).not.toContain("second_order");
});
it("uses saved monthly figures or the ledger, never both", () => {
  const months = {
    ...evidence().months,
    B2C: {
      current: { ...empty(), sales: 7000, refunds: 0 },
      previous: { ...empty(), sales: 4000, refunds: 0 },
      ads: 1500,
    },
  };
  const [b2b, b2c] = scorecards(evidence({ facts: shop, months }));
  expect(b2b).toMatchObject({ net: 90000, customers: 1, spend: null });
  expect(b2c).toMatchObject({ net: 7000, previous: 4000, spend: 1500 });
  expect(b2c!.acquisition).toBe(1500);
});
it("writes a brief from the same evidence", () => {
  const goal = {
    id: id(9),
    revision: 1,
    market: "B2B",
    metric: "deals_won",
    starts: "2026-06-05",
    horizon: 30,
    target: 5,
    baseline: null,
    value: 1,
    expected: 4,
    elapsed: 26,
    end: "2026-07-04",
    pace: 1,
    state: "behind",
  } as GoalView;
  const e = evidence({
    goals: [goal],
    content: { ...evidence().content, failed: 2 },
  });
  const open = recommend(e);
  const text = brief(e, scorecards(e), open);
  expect(text.headline).toMatch(/2 risks/);
  expect(text.risks[0]).toMatch(/Fix failed or blocked/);
  expect(text.next).toContain("B2B deals won goal ends on 2026-07-04.");
  expect(text.decide.length).toBeLessThanOrEqual(5);
  expect(open.some((a) => a.key.startsWith("goal_behind"))).toBe(true);
});
it("opens the model gate only after 20 ratings with a median of four", () => {
  const good = { specific: 4, factual: 5, useful: 4 };
  expect(gate(Array(19).fill(good)).passed).toBe(false);
  expect(gate(Array(20).fill(good)).passed).toBe(true);
  expect(
    gate([...Array(9).fill(good), ...Array(11).fill({ ...good, factual: 3 })])
      .passed,
  ).toBe(false);
});
it("rejects model text with invented numbers, promises or unknown actions", () => {
  const e = evidence({ content: { ...evidence().content, failed: 2 } });
  const advice = recommend(e);
  const input = deskInput({
    today,
    scorecards: scorecards(e),
    goals: [],
    advice,
  });
  const say = (summary: string, key = "A1", reason = "Fix this first.") =>
    checkNarrative({ summary, priorities: [{ key, reason }] }, input, advice);
  expect(say("2 deliveries failed.").priorities[0]!.key).toBe(advice[0]!.key);
  expect(() => say("Sales will grow by 37 percent.")).toThrow(/number/);
  expect(() => say("We guarantee growth.")).toThrow(/promise/);
  expect(() => say("Start here.", "A8")).toThrow(/does not exist/);
  expect(() =>
    deskInput({
      today,
      scorecards: [],
      goals: [],
      advice: [{ ...advice[0]!, title: "Write to sam@example.test" }],
    }),
  ).toThrow(/contact details/);
});
it("requires a buyer and a problem in an audience profile", () => {
  const profile = {
    name: "Office managers",
    who: "Run small offices",
    problem: "No time to compare suppliers",
    trigger: "",
    objection: "",
    channels: "LinkedIn",
  };
  expect(audience.safeParse(profile).success).toBe(true);
  expect(audience.safeParse({ ...profile, problem: " " }).success).toBe(false);
});
