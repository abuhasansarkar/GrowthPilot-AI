import { day } from "./planner";
import { segments, summary, type Figures, type Segment } from "./outcomes";
import { lines, type Line } from "./budget";
import { sourceNames, type Source } from "./leads";
import { quarterName } from "./quarter";
import { current, totals } from "./sales";
import {
  adviceShape,
  goalEnd,
  measure,
  metrics,
  show,
  usd,
  type Advice,
  type Briefing,
  type ExperimentView,
  type Facts,
  type GoalView,
  type Metric,
  type Scorecard,
} from "./strategy";

// The advice is saved as text, so a date is written out here.
const written = (date: string) =>
  new Date(date + "T00:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
export type Evidence = {
  wid: string;
  facts: Facts;
  months: Record<
    Segment,
    { current: Figures | null; previous: Figures | null; ads: number | null }
  >;
  site: { attributed: number; leads: number };
  search: {
    connected: boolean;
    stale: boolean;
    picks: {
      key: string;
      action: string;
      impressions: number;
      ctr: number | null;
      position: number | null;
    }[];
  };
  seo: { open: number; example: string | null; competitors: number };
  content: {
    uncertain: number;
    failed: number;
    waiting: number;
    oldestWaiting: number;
    upcoming: number;
    unscheduled: number;
    published: number;
  };
  audiences: Record<Segment, number>;
  goals: GoalView[];
  experiments: ExperimentView[];
  overdueTasks: number;
  // What people ask for, what they say afterwards and who can be written to.
  customers: {
    // A public quote form is open.
    form: boolean;
    waiting: number;
    oldestHours: number;
    // The last 7 days.
    week: number;
    // Form requests of the last 28 days that got an answer.
    answered: number;
    typicalMinutes: number | null;
    // Requests received in the last 90 days.
    recent: {
      asked: number;
      silent: number;
      unpriced: number;
      top: { source: Source; asked: number } | null;
    };
    // Closed in the last 90 days, and in the 90 days before.
    closed: { won: number; lost: number };
    closedBefore: { won: number; lost: number };
    reviews: { link: boolean; unasked: number };
    mail: { agreed: number; daysSince: number | null };
  };
  plan: {
    position: boolean;
    lostProof: number;
    // This month on the budget page.
    planned: number | null;
    spent: number | null;
    // Lines of last month with a cost and without a request.
    quiet: { line: Line; spent: number }[];
    askedLastMonth: number;
    // The quarter that ended, when it has records and no review.
    review: string | null;
  };
};
const percent = (n: number) => (n * 100).toFixed(1).replace(/\.0$/, "") + "%";
const plural = (n: number, one: string, many = one + "s") =>
  n.toLocaleString("en-US") + " " + (n === 1 ? one : many);
const age = (from: string, today: string) =>
  Math.round((Date.parse(today) - Date.parse(from)) / 86400000);
const minVisits = 30;

function scoreMonth(e: Evidence, market: Segment) {
  const { facts, months } = e,
    month = facts.today.slice(0, 7);
  const saved = months[market].current;
  const recorded = measure(
    facts,
    "net_sales",
    market,
    month + "-01",
    facts.today,
  );
  const s = saved ? summary(saved) : null;
  return { month, saved, recorded, s, ads: months[market].ads };
}
export function scorecards(e: Evidence): Scorecard[] {
  return segments.map((market) => {
    const { facts, months } = e;
    const { month, saved, recorded, s, ads } = scoreMonth(e, market);
    const people = new Set(
      facts.book.customers.filter((c) => c.segment === market).map((c) => c.id),
    );
    const sales = facts.book.sales.filter((d) => people.has(d.customer));
    const open = sales.filter((d) =>
      ["New", "Qualified", "Proposal", "Pending"].includes(current(d).stage),
    );
    const refs = new Map(sales.map((d) => [d.ref, d.customer]));
    const entries = facts.book.entries.filter((x) => refs.has(x.sale));
    const paying = new Set(
      entries.filter((x) => x.kind === "payment").map((x) => refs.get(x.sale)),
    ).size;
    const prior = months[market].previous;
    // Saved monthly figures win. The two sources are never added together.
    const net = s?.net ?? recorded;
    const spend = saved?.spend ?? ads;
    const customers =
      saved?.customers ??
      measure(facts, "new_customers", market, month + "-01", facts.today);
    return {
      market,
      month,
      net,
      previous: prior ? summary(prior).net : null,
      target: saved?.target ?? null,
      spend,
      contribution: s?.contribution ?? null,
      customers,
      acquisition: spend !== null && customers ? spend / customers : null,
      returns: spend && net !== null ? net / spend : null,
      value: paying ? totals(entries).net / paying : null,
      openDeals: open.length,
      openValue: open.reduce((n, d) => n + d.value, 0),
    };
  });
}

type Draft = Omit<Advice, "metric" | "market" | "approval"> &
  Partial<Pick<Advice, "metric" | "market" | "approval">>;
export function recommend(e: Evidence): Advice[] {
  const { facts, wid, content, site, search, seo } = e,
    { today, book } = facts;
  const month = today.slice(0, 7);
  // An answer lasts for the month. Later evidence may raise the same question again.
  const at = (key: string) => key + ":" + month;
  const url = (path: string) => {
    const [area, ...rest] = path.split("/");
    return ["/workspace", area, wid, ...rest].join("/");
  };
  const list: Draft[] = [];
  const add = (item: Draft) => list.push(item);
  const from = day(today, -27),
    before = { from: day(from, -28), to: day(from, -1) };
  const visits = measure(facts, "visits", "B2B", from, today),
    leads = measure(facts, "leads", "B2B", from, today);
  // The earlier period only counts when events already covered all of it.
  const covered = !!facts.since && facts.since <= before.from;
  const oldVisits = covered
      ? measure(facts, "visits", "B2B", before.from, before.to)
      : null,
    oldLeads = covered
      ? measure(facts, "leads", "B2B", before.from, before.to)
      : null;

  if (content.uncertain)
    add({
      key: at("delivery_uncertain"),
      area: "Risk",
      title: "Check posts with an unknown delivery result",
      why: "Sending them again could publish the same post twice. Look at the destination first, then record what you found.",
      evidence: [
        { label: "Unknown results", value: String(content.uncertain) },
      ],
      step: "Open Approvals and reconcile each post.",
      href: url("reviews"),
      impact: 3,
      confidence: "high",
      phase: 30,
    });
  if (content.failed)
    add({
      key: at("delivery_failed"),
      area: "Risk",
      title: "Fix failed or blocked deliveries",
      why: "Approved work is not reaching its channel. The calendar shows the reason for each post.",
      evidence: [{ label: "Failed or blocked", value: String(content.failed) }],
      step: "Open the calendar, read the reason and reschedule.",
      href: url("calendar"),
      impact: 3,
      confidence: "high",
      phase: 30,
    });
  if (content.waiting && content.oldestWaiting >= 3)
    add({
      key: at("approvals_waiting"),
      area: "Content",
      title: "Clear the approval queue",
      why: "Posts that wait longer than their planned date have to be scheduled again.",
      evidence: [
        { label: "Waiting for a decision", value: String(content.waiting) },
        { label: "Oldest", value: plural(content.oldestWaiting, "day") },
      ],
      step: "Decide the oldest item first or remind the reviewer.",
      href: url("reviews"),
      approval: "creative",
      impact: 2,
      confidence: "high",
      phase: 30,
    });
  if (!content.upcoming)
    add({
      key: at("calendar_empty"),
      area: "Content",
      title: content.unscheduled
        ? "Schedule approved posts for next week"
        : "Plan content for the next seven days",
      why: "Nothing is scheduled for the next seven days, so no new tracked visits can start from your posts.",
      evidence: [
        { label: "Scheduled, next 7 days", value: "0" },
        {
          label: "Approved, not scheduled",
          value: String(content.unscheduled),
        },
        { label: "Published, last 28 days", value: String(content.published) },
      ],
      step: content.unscheduled
        ? "Place the approved posts on the calendar."
        : "Build a four-week plan and send the first posts for review.",
      href: url(content.unscheduled ? "calendar" : "plan"),
      approval: "creative",
      impact: 2,
      confidence: "high",
      phase: 30,
      metric: "visits",
    });

  const c = e.customers;
  if (c.waiting && c.oldestHours >= 24)
    add({
      key: at("requests_waiting"),
      area: "Revenue",
      title: "Answer the people who wait for a quote",
      why: "They asked you for work and heard nothing for a day or longer. No campaign brings a buyer closer than this.",
      evidence: [
        { label: "Waiting for an answer", value: String(c.waiting) },
        {
          label: "Longest wait",
          value: plural(Math.floor(c.oldestHours / 24), "day"),
        },
      ],
      step: "Call or write to the oldest request first, then mark it as answered.",
      href: url("leads"),
      impact: 3,
      confidence: "high",
      phase: 30,
      metric: "requests_won",
    });
  if (c.answered >= 5 && c.typicalMinutes !== null && c.typicalMinutes >= 240)
    add({
      key: at("slow_answers"),
      area: "Revenue",
      title: "Shorten the time until people get an answer",
      why: "People often ask several businesses at once. Half of yours waited longer than the time below.",
      evidence: [
        {
          label: "Typical answer time, 28 days",
          value: plural(Math.round(c.typicalMinutes / 60), "hour"),
        },
        { label: "Answered requests", value: String(c.answered) },
      ],
      step: "Name one person who answers during working hours and turn on phone notices.",
      href: url("leads"),
      impact: 2,
      confidence: c.answered >= 15 ? "high" : "medium",
      phase: 30,
      metric: "requests_won",
    });
  const closed = c.closed.won + c.closed.lost,
    closedBefore = c.closedBefore.won + c.closedBefore.lost;
  if (
    closed >= 10 &&
    closedBefore >= 10 &&
    c.closed.won / closed < (c.closedBefore.won / closedBefore) * 0.8
  )
    add({
      key: at("win_rate_down"),
      area: "Revenue",
      title: "Fewer requests become jobs",
      why: "The share of won requests fell by more than a fifth. More advertising would bring more of the same, so find the reason first.",
      evidence: [
        {
          label: "Won, last 90 days",
          value:
            percent(c.closed.won / closed) +
            " (" +
            c.closed.won +
            " of " +
            closed +
            ")",
        },
        {
          label: "90 days before",
          value:
            percent(c.closedBefore.won / closedBefore) +
            " (" +
            c.closedBefore.won +
            " of " +
            closedBefore +
            ")",
        },
      ],
      step: "Call three people who said no and ask what decided it.",
      href: url("leads"),
      impact: 2,
      confidence: closed >= 30 && closedBefore >= 30 ? "high" : "medium",
      phase: 30,
      metric: "requests_won",
    });
  if (c.recent.top) {
    const { source, asked } = c.recent.top,
      named = c.recent.asked - c.recent.silent;
    if (named >= 10 && asked * 3 > named * 2)
      add({
        key: at("one_source"),
        area: "Risk",
        title: "Most people find you in one way",
        why: "When this source slows down, most new work stops with it. Build a second one while the first still works.",
        evidence: [
          {
            label: sourceNames[source] + ", 90 days",
            value: asked + " of " + named,
          },
        ],
        step: "Choose a second source and give it a line in the budget for three months.",
        href: url("cmo") + "?view=budget",
        impact: 2,
        confidence: named >= 30 ? "high" : "medium",
        phase: 90,
        metric: "requests",
      });
  }
  if (c.recent.silent >= 3 && c.recent.silent * 3 >= c.recent.asked)
    add({
      key: at("source_unknown"),
      area: "Measurement",
      title: "Ask callers how they found you",
      why: "For a third or more of the requests nobody knows the source, so the budget page cannot show what they cost.",
      evidence: [
        { label: "Requests, 90 days", value: String(c.recent.asked) },
        { label: "Source not known", value: String(c.recent.silent) },
      ],
      step: "Ask one question on every call and choose the answer when you add the request.",
      href: url("leads"),
      impact: 1,
      confidence: "high",
      phase: 30,
    });
  if (c.recent.unpriced)
    add({
      key: at("jobs_unpriced"),
      area: "Measurement",
      title: "Write down what won jobs are worth",
      why: "Without the value nobody can tell whether a source earns more than it costs.",
      evidence: [
        {
          label: "Won without a value, 90 days",
          value: String(c.recent.unpriced),
        },
      ],
      step: "Open the won requests and add the value of each job.",
      href: url("leads"),
      impact: 1,
      confidence: "high",
      phase: 30,
    });
  if (c.reviews.unasked >= 3)
    add({
      key: at("reviews_unasked"),
      area: "Reputation",
      title: "Ask finished customers for a Google review",
      why: "Reviews are read before people call, and these customers were not asked yet. Ask everybody the same way.",
      evidence: [
        {
          label: "Finished jobs without a question",
          value: String(c.reviews.unasked),
        },
        {
          label: "Review link",
          value: c.reviews.link ? "Saved" : "Not saved",
        },
      ],
      step: c.reviews.link
        ? "Send the prepared message to the newest customers first."
        : "Save your Google review link, then send the prepared message.",
      href: url("reputation"),
      impact: 2,
      confidence: "high",
      phase: 30,
      metric: "requests",
    });
  if (
    c.mail.agreed >= 5 &&
    (c.mail.daysSince === null || c.mail.daysSince >= 90)
  )
    add({
      key: at("customers_quiet"),
      area: "Retention",
      title: "Write to the customers who want to hear from you",
      why: "They agreed to emails and already know your work, so reaching them costs no advertising.",
      evidence: [
        { label: "Agreed to emails", value: String(c.mail.agreed) },
        {
          label: "Last email",
          value:
            c.mail.daysSince === null
              ? "Never"
              : plural(c.mail.daysSince, "day") + " ago",
        },
      ],
      step: "Send one seasonal reminder with a single useful tip.",
      href: url("customer-mail"),
      approval: "creative",
      impact: 2,
      confidence: "medium",
      phase: 30,
      metric: "requests",
    });

  if (!facts.since)
    add({
      key: at("tracking_missing"),
      area: "Measurement",
      title: "Start counting website leads",
      why: e.customers.form
        ? "No website event has arrived yet. Without it the desk cannot tell which work brings quote requests."
        : "No website event has arrived yet and no quote form is open. Without them the desk cannot tell which work brings quote requests.",
      evidence: [
        { label: "Website events", value: "None" },
        { label: "Published, last 28 days", value: String(content.published) },
      ],
      step: e.customers.form
        ? "Connect the form event under Insights, then send a test."
        : "Open the quote form and put it on your website. It counts by itself.",
      href: url(e.customers.form ? "insights" : "leads"),
      impact: 3,
      confidence: "high",
      phase: 30,
      metric: "leads",
    });
  else if (visits !== null && visits >= minVisits && leads === 0)
    add({
      key: at("no_leads"),
      area: "Demand",
      title: "Find out why visits do not become leads",
      why: "People arrive from your posts and nobody sends the form. Test the form yourself before changing the content.",
      evidence: [
        { label: "Tracked visits, 28 days", value: String(visits) },
        { label: "Form leads, 28 days", value: "0" },
      ],
      step: "Send a test request on a phone, then compare one clearer call to action.",
      href: url("insights"),
      approval: "creative",
      impact: 3,
      confidence: "high",
      phase: 30,
      metric: "leads",
    });
  if (
    visits !== null &&
    leads !== null &&
    oldVisits !== null &&
    oldLeads !== null &&
    leads > 0 &&
    visits >= minVisits &&
    oldVisits >= minVisits &&
    leads / visits < (oldLeads / oldVisits) * 0.8
  )
    add({
      key: at("lead_rate_down"),
      area: "Demand",
      title: "Lead rate fell by more than a fifth",
      why: "The same traffic brings fewer quote requests than in the 28 days before. Check what changed on the page and in the posts.",
      evidence: [
        {
          label: "Leads per visit, 28 days",
          value: percent(leads / visits) + " (" + leads + " of " + visits + ")",
        },
        {
          label: "28 days before",
          value:
            percent(oldLeads / oldVisits) +
            " (" +
            oldLeads +
            " of " +
            oldVisits +
            ")",
        },
      ],
      step: "Compare the two periods by post, then test the strongest angle again.",
      href: url("insights"),
      approval: "creative",
      impact: 2,
      confidence: visits >= 100 && oldVisits >= 100 ? "medium" : "low",
      phase: 30,
      metric: "leads",
    });
  if (site.leads >= 5 && site.attributed * 2 < site.leads)
    add({
      key: at("unknown_source"),
      area: "Measurement",
      title: "Most leads have no known source",
      why: "Channel comparisons cover less than half of your leads. Budget decisions based on them would be guesses.",
      evidence: [
        { label: "Leads, 28 days", value: String(site.leads) },
        { label: "With a known post", value: String(site.attributed) },
      ],
      step: "Check that links keep their UTM values and that the consent choice works.",
      href: url("insights"),
      impact: 2,
      confidence: "high",
      phase: 30,
    });

  for (const market of segments) {
    const { saved, recorded, s, ads } = scoreMonth(e, market);
    const people = new Map(
      book.customers.filter((c) => c.segment === market).map((c) => [c.id, c]),
    );
    const sales = book.sales.filter((d) => people.has(d.customer));
    const named = { market } as const;
    const figures = url("insights/performance"),
      crm = url("insights/sales");
    if (s?.balance !== null && s?.balance !== undefined && s.balance < 0)
      add({
        ...named,
        key: at("over_budget:" + market),
        area: "Risk",
        title: market + " marketing spend is over budget",
        why: "Recorded spend passed the budget you set for this month.",
        evidence: [
          { label: "Budget", value: usd(saved!.budget!) },
          { label: "Spend", value: usd(saved!.spend!) },
        ],
        step: "Stop new commitments, or approve a higher budget.",
        href: figures,
        approval: "spend",
        impact: 3,
        confidence: "high",
        phase: 30,
      });
    if (
      s?.contribution !== null &&
      s?.contribution !== undefined &&
      s.contribution < 0
    )
      add({
        ...named,
        key: at("negative_contribution:" + market),
        area: "Revenue",
        title: market + " sales do not cover their direct costs and marketing",
        why: "Growing at this margin increases the loss. Look at refunds, direct costs and spend before asking for more demand.",
        evidence: [
          { label: "Net sales", value: usd(s.net!) },
          { label: "Direct costs", value: usd(saved!.cost!) },
          { label: "Marketing spend", value: usd(saved!.spend!) },
          { label: "Contribution", value: usd(s.contribution) },
        ],
        step: "Choose one cost to reduce or one price to review.",
        href: figures,
        approval: "spend",
        impact: 3,
        confidence: "high",
        phase: 30,
        metric: "net_sales",
      });
    if (
      saved?.sales &&
      saved.refunds !== null &&
      saved.refunds > saved.sales * 0.1
    )
      add({
        ...named,
        key: at("refunds:" + market),
        area: "Revenue",
        title: market + " refunds are above 10% of sales",
        why: "Refunds point to a promise the product did not keep. Fix the message or the delivery before adding traffic.",
        evidence: [
          { label: "Gross sales", value: usd(saved.sales) },
          { label: "Refunds", value: usd(saved.refunds) },
          { label: "Share", value: percent(saved.refunds / saved.sales) },
        ],
        step: "Read the return reasons in Sales CRM and correct the matching claim.",
        href: crm,
        approval: "claims",
        impact: 2,
        confidence: "medium",
        phase: 30,
        metric: "net_sales",
      });
    if (ads !== null && saved && saved.spend !== ads)
      add({
        ...named,
        key: at("spend_gap:" + market),
        area: "Measurement",
        title: "Reconcile " + market + " ad costs with monthly spend",
        why: "The imported ad costs differ from the monthly figure. Agency fees or tools can explain it. A missing import cannot.",
        evidence: [
          { label: "Imported ad costs", value: usd(ads) },
          {
            label: "Monthly figure",
            value: saved.spend === null ? "Not entered" : usd(saved.spend),
          },
        ],
        step: "Compare both sources and save one confirmed figure.",
        href: figures,
        impact: 1,
        confidence: "high",
        phase: 30,
      });
    if (
      saved &&
      saved.sales !== null &&
      s?.net !== recorded &&
      recorded !== null
    )
      add({
        ...named,
        key: at("sales_gap:" + market),
        area: "Measurement",
        title: market + " sales differ from the CRM",
        why: "The monthly figure and the recorded payments disagree, so targets and customer cost may be wrong.",
        evidence: [
          {
            label: "Monthly net sales",
            value: show("net_sales", s?.net ?? null),
          },
          { label: "Recorded payments less refunds", value: usd(recorded) },
        ],
        step: "Use the recorded totals or add the missing payments.",
        href: figures,
        impact: 1,
        confidence: "high",
        phase: 30,
      });
    if (market === "B2B") {
      const stale = sales.filter(
        (d) =>
          current(d).stage === "Proposal" && age(current(d).day, today) >= 14,
      );
      if (stale.length)
        add({
          ...named,
          key: at("stale_proposals"),
          area: "Revenue",
          title: "Follow up on open proposals",
          why: "These proposals have waited two weeks or longer without a decision. They are the shortest path to new sales.",
          evidence: [
            { label: "Waiting 14 days or more", value: String(stale.length) },
            {
              label: "Combined value",
              value: usd(stale.reduce((n, d) => n + d.value, 0)),
            },
            {
              label: "Oldest",
              value: plural(
                Math.max(...stale.map((d) => age(current(d).day, today))),
                "day",
              ),
            },
          ],
          step: "Contact each decision maker and record won, lost or a new date.",
          href: crm,
          impact: 3,
          confidence: "high",
          phase: 30,
          metric: "deals_won",
        });
      const lost = sales.filter(
        (d) => current(d).stage === "Lost" && age(current(d).day, today) <= 90,
      );
      const reasons = new Map<string, number>();
      for (const d of lost) {
        const reason = current(d).reason!;
        reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      }
      const [reason, times] = [...reasons].sort((a, b) => b[1] - a[1])[0] ?? [
        "",
        0,
      ];
      if (times >= 3 && times * 2 >= lost.length && reason !== "Other")
        add({
          ...named,
          key: at("lost_reason"),
          area: "Revenue",
          title:
            "Answer the objection that loses deals: " + reason.toLowerCase(),
          why: "At least half of the deals lost in 90 days share one reason. Address it on the page and in the proposal before the buyer raises it.",
          evidence: [
            { label: "Lost, 90 days", value: String(lost.length) },
            { label: "Reason: " + reason, value: String(times) },
          ],
          step: "Write one article that answers it and add the answer to proposals.",
          href: url("plan"),
          approval: "claims",
          impact: 2,
          confidence: lost.length >= 10 ? "high" : "medium",
          phase: 60,
          metric: "deals_won",
        });
    } else {
      const paid = new Map<string, Map<string, string>>();
      const refs = new Map(sales.map((d) => [d.ref, d.customer]));
      for (const x of book.entries) {
        const owner = refs.get(x.sale);
        if (!owner || x.kind !== "payment") continue;
        const orders = paid.get(owner) ?? new Map<string, string>();
        if (x.day < (orders.get(x.sale) ?? "9999")) orders.set(x.sale, x.day);
        paid.set(owner, orders);
      }
      const single = [...paid].filter(
        ([owner, orders]) =>
          orders.size === 1 &&
          age([...orders.values()][0]!, today) >= 60 &&
          !people.get(owner)!.blocked &&
          !people.get(owner)!.erased,
      ).length;
      if (single >= 5 && single * 2 >= paid.size)
        add({
          ...named,
          key: at("second_order"),
          area: "Retention",
          title: "Win the second order from existing buyers",
          why: "At least half of your buyers ordered once and stopped. They already know you, so test a return offer here before buying new traffic.",
          evidence: [
            { label: "One order, 60 days or older", value: String(single) },
            { label: "Paying customers", value: String(paid.size) },
          ],
          step: "Start the reactivation workflow and approve the first tasks.",
          href: url("automation"),
          approval: "targeting",
          impact: 2,
          confidence: paid.size >= 30 ? "high" : "medium",
          phase: 60,
          metric: "repeat_orders",
        });
    }
    const due = [...people.values()].filter(
      (c) => !c.erased && !c.blocked && c.due && c.due <= today,
    ).length;
    if (due)
      add({
        ...named,
        key: at("reviews_due:" + market),
        area: "Revenue",
        title: "Complete overdue " + market + " account reviews",
        why: "You set a date to review these accounts and it has passed.",
        evidence: [{ label: "Reviews due", value: String(due) }],
        step: "Open each account, record the next step and set a new date.",
        href: crm,
        impact: 2,
        confidence: "high",
        phase: 30,
      });
    const recent = new Map<string, number>();
    const refs = new Map(sales.map((d) => [d.ref, d.customer]));
    let sum = 0;
    for (const x of book.entries) {
      const owner = refs.get(x.sale);
      if (!owner || x.day < day(today, -89)) continue;
      const amount = x.kind === "payment" ? x.amount : -x.amount;
      sum += amount;
      recent.set(owner, (recent.get(owner) ?? 0) + amount);
    }
    const biggest = Math.max(0, ...recent.values());
    if (recent.size >= 3 && sum > 0 && biggest > sum / 2)
      add({
        ...named,
        key: at("concentration:" + market),
        area: "Risk",
        title: "One customer brings most " + market + " sales",
        why: "Losing this account would remove more than half of the recorded sales. Protect it and widen the base.",
        evidence: [
          { label: "Largest customer, 90 days", value: percent(biggest / sum) },
          { label: "Customers with activity", value: String(recent.size) },
        ],
        step: "Set a goal for new customers and plan one campaign for it.",
        href: url("cmo") + "?view=goals",
        impact: 2,
        confidence: "high",
        phase: 90,
        metric: "new_customers",
      });
    const active = sales.length > 0 || !!saved;
    if (active && !e.audiences[market])
      add({
        ...named,
        key: at("no_audience:" + market),
        area: "Strategy",
        title: "Describe your best " + market + " customer",
        why: "You sell to this market without a written profile, so each campaign starts from a guess.",
        evidence: [
          { label: "Saved profiles", value: "0" },
          { label: "Recorded sales", value: String(sales.length) },
        ],
        step: "Write who buys, what problem they have and what stops them.",
        href: url("cmo") + "?view=audiences",
        approval: "targeting",
        impact: 1,
        confidence: "high",
        phase: 30,
      });
    if (
      active &&
      !e.goals.some(
        (g) => g.market === market && !["missed", "reached"].includes(g.state),
      )
    )
      add({
        ...named,
        key: at("no_goal:" + market),
        area: "Strategy",
        title: "Set the next " + market + " goal",
        why: "Without a number and a date the desk can report activity but not progress.",
        evidence: [{ label: "Active goals", value: "0" }],
        step: "Choose one result for the next 30, 60 or 90 days.",
        href: url("cmo") + "?view=goals",
        impact: 2,
        confidence: "high",
        phase: 30,
      });
  }

  const p = e.plan,
    budget = url("cmo") + "?view=budget";
  const busy = !!book.sales.length || !!c.recent.asked || content.published > 0;
  if (busy && !p.position)
    add({
      key: at("no_position"),
      area: "Strategy",
      title: "Write down why people choose you",
      why: "Posts, ads and quotes each tell their own story until one sentence says who you serve and what sets you apart.",
      evidence: [{ label: "Saved positioning", value: "None" }],
      step: "Answer five short questions. The writing assistant uses the result.",
      href: url("cmo") + "?view=position",
      approval: "claims",
      impact: 2,
      confidence: "high",
      phase: 30,
    });
  if (p.lostProof)
    add({
      key: at("proof_lost"),
      area: "Strategy",
      title: "Your positioning lost its proof",
      why: "A fact that supports it is no longer approved in the Brand Hub.",
      evidence: [
        { label: "Facts no longer approved", value: String(p.lostProof) },
      ],
      step: "Approve the fact again or choose another one.",
      href: url("cmo") + "?view=position",
      approval: "claims",
      impact: 2,
      confidence: "high",
      phase: 30,
    });
  const { months } = e;
  const monthly = segments.some((m) => months[m].current?.budget != null);
  const spending =
    p.spent ??
    (segments.some((m) => months[m].ads || months[m].current?.spend)
      ? segments.reduce(
          (n, m) => n + (months[m].current?.spend ?? months[m].ads ?? 0),
          0,
        )
      : null);
  if (spending && p.planned === null && !monthly)
    add({
      key: at("no_budget"),
      area: "Strategy",
      title: "Decide this month’s marketing budget",
      why: "Money is being spent without a limit. A plan for each way people find you shows early what runs over.",
      evidence: [
        { label: "Spent this month", value: usd(spending) },
        { label: "Planned", value: "Nothing" },
      ],
      step: "Set an amount for each line, or zero for what you leave out.",
      href: budget,
      approval: "spend",
      impact: 2,
      confidence: "high",
      phase: 30,
    });
  if (
    p.planned !== null &&
    p.spent !== null &&
    p.spent > p.planned &&
    !list.some((a) => a.key.startsWith("over_budget:"))
  )
    add({
      key: at("plan_over"),
      area: "Risk",
      title: "Marketing costs passed the monthly plan",
      why: "The costs on the budget page are higher than the amount you planned for this month.",
      evidence: [
        { label: "Planned", value: usd(p.planned) },
        { label: "Spent", value: usd(p.spent) },
      ],
      step: "Stop new spending in the line that runs over, or plan a higher amount.",
      href: budget,
      approval: "spend",
      impact: 3,
      confidence: "high",
      phase: 30,
    });
  if (p.askedLastMonth >= 5)
    for (const { line, spent } of p.quiet.slice(0, 2))
      add({
        key: at("line_quiet:" + line),
        area: "Demand",
        title: "Check what “" + lines[line].name + "” brings",
        why: "Last month it cost money and nobody who asked for a quote named it. People forget, so ask callers before you stop it.",
        evidence: [
          { label: "Spent last month", value: usd(spent) },
          {
            label: "Requests that named it",
            value: "0 of " + p.askedLastMonth,
          },
        ],
        step: "Ask new callers for two weeks, then move the money or keep it.",
        href: budget,
        approval: "spend",
        impact: 2,
        confidence: p.askedLastMonth >= 15 ? "medium" : "low",
        phase: 30,
        metric: "requests",
      });
  if (p.review)
    add({
      key: "quarter_review:" + p.review,
      area: "Strategy",
      title: "Look back at " + quarterName(p.review),
      why: "The quarter has ended and nothing says what to keep, stop or start. One page holds its numbers, goals and decisions.",
      evidence: [{ label: "Saved review", value: "None" }],
      step: "Read the page and answer three questions.",
      href: url("cmo") + "?view=quarter",
      impact: 2,
      confidence: "high",
      phase: 30,
    });

  for (const g of e.goals)
    if (g.state === "behind" && g.elapsed >= 7)
      add({
        key: "goal_behind:" + g.id + ":" + month,
        area: "Strategy",
        title:
          "The " +
          g.market +
          " goal for " +
          metrics[g.metric].label.toLowerCase() +
          " is behind",
        why: "At this pace the goal will not be reached by its end date. Change the plan or change the target while there is time.",
        evidence: [
          { label: "Recorded", value: show(g.metric, g.value) },
          { label: "Expected by today", value: show(g.metric, g.expected) },
          {
            label: "Target by " + written(goalEnd(g)),
            value: show(g.metric, g.target),
          },
        ],
        step: "Pick the strongest action below and give it an owner and a date.",
        href: url("cmo") + "?view=goals",
        impact: 2,
        confidence: g.elapsed >= 14 ? "high" : "medium",
        phase: 30,
        metric: g.metric,
        market: g.market,
      });
  for (const x of e.experiments)
    if (!x.closed && today > x.design.ends)
      add({
        key: "experiment_due:" + x.id,
        area: "Strategy",
        title: "Decide the test: " + x.design.name,
        why: "The planned end date has passed. Record what you learned so the next plan can use it.",
        evidence: [
          { label: "Version A", value: x.a.leads + " of " + x.a.visitors },
          { label: "Version B", value: x.b.leads + " of " + x.b.visitors },
        ],
        step: "Read the result and close the test with a note.",
        href: url("cmo") + "?view=tests",
        impact: 1,
        confidence: "high",
        phase: 30,
      });
  if (
    visits !== null &&
    visits >= 200 &&
    (leads ?? 0) >= 10 &&
    !e.experiments.some((x) => !x.closed)
  )
    add({
      key: at("start_test"),
      area: "Demand",
      title: "Test one message with your current traffic",
      why: "There are enough visits and leads for a fair comparison, and no test is running.",
      evidence: [
        { label: "Tracked visits, 28 days", value: String(visits) },
        { label: "Form leads, 28 days", value: String(leads) },
      ],
      step: "Choose two published posts with one difference between them.",
      href: url("cmo") + "?view=tests",
      approval: "creative",
      impact: 1,
      confidence: "medium",
      phase: 60,
      metric: "leads",
    });

  if (search.connected && !search.stale)
    for (const pick of search.picks.slice(0, 2))
      add({
        key: at("keyword:" + pick.key.slice(0, 120)),
        area: "Demand",
        title: "Improve search results for “" + pick.key.slice(0, 120) + "”",
        why:
          pick.action +
          ". People already see your site for this search and few of them click.",
        evidence: [
          {
            label: "Impressions, 28 days",
            value: pick.impressions.toLocaleString("en-US"),
          },
          {
            label: "Click rate",
            value: pick.ctr === null ? "No data" : percent(pick.ctr),
          },
          {
            label: "Average position",
            value:
              pick.position === null ? "No data" : pick.position.toFixed(1),
          },
        ],
        step: "Plan one article or rewrite the title for this search.",
        href: url("insights"),
        approval: "claims",
        impact: 1,
        confidence: "medium",
        phase: 60,
        metric: "visits",
      });
  if (seo.open)
    add({
      key: at("seo_open"),
      area: "Demand",
      title: "Fix open SEO findings",
      why: "These pages have problems that a search engine or a visitor can run into. Repairs keep working after the campaign ends.",
      evidence: [
        { label: "Open findings", value: String(seo.open) },
        ...(seo.example ? [{ label: "Example", value: seo.example }] : []),
      ],
      step: "Repair the page, then scan again to confirm.",
      href: url("brand"),
      impact: 1,
      confidence: "high",
      phase: 30,
      metric: "visits",
    });
  if (!seo.competitors && (book.sales.length || content.published))
    add({
      key: at("no_competitors"),
      area: "Strategy",
      title: "Name the alternatives buyers compare you with",
      why: "No competitor page is saved, so topic gaps cannot be checked.",
      evidence: [{ label: "Saved competitor pages", value: "0" }],
      step: "Add up to three public pages under the SEO audit.",
      href: url("brand"),
      impact: 1,
      confidence: "high",
      phase: 60,
    });
  if (e.overdueTasks)
    add({
      key: at("tasks_overdue"),
      area: "Risk",
      title: "Overdue tasks are holding back agreed work",
      why: "These tasks came from decisions you already made.",
      evidence: [{ label: "Overdue", value: String(e.overdueTasks) }],
      step: "Finish them, move the date or drop the decision.",
      href: url("tasks"),
      impact: 2,
      confidence: "high",
      phase: 30,
    });

  const weight = { high: 0, medium: 1, low: 2 };
  return list
    .map((a) =>
      adviceShape.parse({
        ...a,
        approval: a.approval ?? "none",
        metric: a.metric ?? null,
        market: a.market ?? null,
      }),
    )
    .sort(
      (a, b) =>
        b.impact - a.impact ||
        weight[a.confidence] - weight[b.confidence] ||
        a.phase - b.phase,
    );
}

export function brief(
  e: Evidence,
  cards: Scorecard[],
  open: Advice[],
): Briefing {
  const { today } = e.facts;
  const good: string[] = [],
    risks: string[] = [];
  for (const c of cards) {
    if (c.net !== null && c.target !== null && c.net >= c.target)
      good.push(
        c.market +
          " net sales reached the monthly target: " +
          usd(c.net) +
          " of " +
          usd(c.target) +
          ".",
      );
    if (c.net !== null && c.previous !== null && c.net > c.previous)
      good.push(
        c.market +
          " net sales are already above last month (" +
          usd(c.previous) +
          ").",
      );
  }
  for (const g of e.goals) {
    const name =
      g.market + " " + metrics[g.metric as Metric].label.toLowerCase();
    if (g.state === "reached")
      good.push("Goal reached: " + name + ", " + show(g.metric, g.value) + ".");
    if (g.state === "on_pace")
      good.push("On pace: " + name + ", " + show(g.metric, g.value) + ".");
    if (g.state === "missed" && age(g.end, today) <= 30)
      risks.push(
        "Goal missed: " +
          name +
          ", " +
          show(g.metric, g.value) +
          " of " +
          show(g.metric, g.target) +
          ".",
      );
  }
  if (e.content.published)
    good.push(
      plural(e.content.published, "post") + " published in the last 28 days.",
    );
  if (e.customers.week)
    good.push(
      (e.customers.week === 1
        ? "1 person"
        : e.customers.week.toLocaleString("en-US") + " people") +
        " asked for a quote in the last 7 days.",
    );
  for (const a of open) if (a.impact === 3) risks.push(a.title + ".");
  const decide = open.slice(0, 5).map((a) => a.title + ". " + a.step);
  const next = [
    e.content.upcoming
      ? plural(e.content.upcoming, "post") + " scheduled for the next 7 days."
      : "No post is scheduled for the next 7 days.",
    ...e.goals
      .filter((g) => g.end >= today && g.end <= day(today, 14))
      .map(
        (g) =>
          g.market +
          " " +
          metrics[g.metric].label.toLowerCase() +
          " goal ends on " +
          g.end +
          ".",
      ),
    ...e.experiments
      .filter((x) => !x.closed && x.design.ends >= today)
      .map(
        (x) => "Test “" + x.design.name + "” runs until " + x.design.ends + ".",
      ),
  ];
  return {
    day: today,
    headline: risks.length
      ? plural(risks.length, "risk") + " to handle before anything else."
      : decide.length
        ? "No urgent risk. " +
          plural(decide.length, "decision") +
          " can move the plan."
        : "No urgent risk and no open decision.",
    good,
    risks,
    decide,
    next,
  };
}
