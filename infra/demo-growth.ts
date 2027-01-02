// Fictional customers, sales, costs and decisions for the first demo business.
import { randomUUID } from "node:crypto";
import { day, type Library } from "../packages/contracts/planner";
import { preset, type Overview } from "../packages/contracts/journeys";
import { costRef, type Cost } from "../packages/contracts/economics";
import { emptyBudget } from "../packages/contracts/budget";
import type { Desk } from "../packages/contracts/strategy";
import type { ReportDesk } from "../packages/contracts/office";
import type { Entry, reasons, Stage } from "../packages/contracts/sales";
type Owner = {
  get<T>(path: string): Promise<T>;
  post<T = { id: string }>(path: string, body: object): Promise<T>;
};
type Step = [stage: Stage, day: string, reason?: (typeof reasons)[number]];
export async function growth(owner: Owner, wid: string) {
  const base = "/v1/workspaces/" + wid;
  const read = () => owner.get<Desk>(base + "/strategy");
  const { goals, audiences, today } = await read();
  // A second run leaves an existing desk alone.
  if (goals.length || audiences.length) return false;
  const ago = (days: number) => day(today, -days);
  const { campaigns } = await owner.get<Library>(base + "/campaigns");
  const campaign = campaigns.at(-1)?.id ?? null;
  const sales = base + "/sales";
  const customer = async (
    segment: "B2B" | "B2C",
    name: string,
    decision = "",
    due: string | null = null,
  ) => {
    const id = randomUUID();
    await owner.post(sales, {
      action: "create",
      id,
      segment,
      name,
      decision,
      email: null,
      due,
      blocked: false,
    });
    return id;
  };
  const sell = async (
    customer: string,
    [title, ref, value]: [string, string, number],
    opened: string,
    steps: Step[],
    entries: [Entry["kind"], string, number][] = [],
  ) => {
    const { id } = await owner.post(sales, {
      action: "open",
      customer,
      title,
      ref,
      day: opened,
      value,
      currency: "USD",
      campaign,
    });
    for (const [i, [stage, on, reason = null]] of steps.entries())
      await owner.post(sales, {
        action: "advance",
        id,
        revision: i + 1,
        stage,
        day: on,
        reason,
      });
    for (const [i, [kind, on, amount]] of entries.entries())
      await owner.post(sales, {
        action: "record",
        sale: ref,
        ref: ref + "-" + (i + 1),
        kind,
        day: on,
        amount,
        currency: "USD",
      });
  };
  const group = await customer("B2B", "Bayshore Property Group", "Site lead");
  const retail = await customer(
    "B2B",
    "Gulf Retail Parks",
    "Operations manager",
    ago(1),
  );
  const office = await customer("B2B", "Tampa Office Park", "Office manager");
  await sell(
    group,
    ["Yearly car park cleaning", "B2B-101", 1240000],
    ago(48),
    [
      ["Qualified", ago(41)],
      ["Proposal", ago(33)],
      ["Won", ago(20), "Quality"],
    ],
    [["payment", ago(12), 620000]],
  );
  await sell(retail, ["Spring entrance clean", "B2B-102", 480000], ago(18), [
    ["Qualified", ago(14)],
    ["Proposal", ago(9)],
  ]);
  await sell(office, ["Walkway inspection", "B2B-103", 260000], ago(3), [], []);
  for (const [i, [name, first, again]] of (
    [
      ["Example customer 1", 38, 6],
      ["Example customer 2", 16, null],
      ["Example customer 3", 9, null],
    ] as const
  ).entries()) {
    const id = await customer("B2C", name);
    for (const [n, days] of [first, again].entries())
      if (days !== null)
        await sell(
          id,
          ["Driveway cleaning", "B2C-20" + (i + 1) + (n + 1), 18900],
          ago(days),
          [["Ordered", ago(days)]],
          i === 2
            ? [
                ["payment", ago(days), 18900],
                ["refund", ago(days - 2), 4000],
              ]
            : [["payment", ago(days), 18900]],
        );
  }
  const rows = Array.from({ length: 14 }, (_, i): Cost => {
    const on = ago(14 - i);
    return {
      ref: costRef("Google Ads", on, "Driveway quotes"),
      day: on,
      platform: "Google Ads",
      market: "B2C",
      campaign,
      label: "Driveway quotes",
      currency: "USD",
      amount: 1800 + (i % 4) * 150,
      impressions: 420 + i * 12,
      clicks: 14 + (i % 5),
    };
  });
  const signed = await owner.post<{ expires: number; signature: string }>(
    base + "/economics/preview",
    rows,
  );
  await owner.post(base + "/economics", {
    rows,
    expires: signed.expires,
    signature: signed.signature,
  });
  const strategy = base + "/strategy";
  for (const [market, name, who, problem, objection] of [
    [
      "B2B",
      "Property managers",
      "People who look after several car parks or office sites.",
      "Dirty entrances lead to tenant complaints.",
      "They worry about work during opening hours.",
    ],
    [
      "B2C",
      "Homeowners before a sale",
      "Owners who prepare a house for viewings.",
      "The driveway makes the first impression.",
      "They want to know the price before a visit.",
    ],
  ] as const)
    await owner.post(strategy, {
      action: "audience",
      id: randomUUID(),
      revision: 0,
      market,
      profile: {
        name,
        who,
        problem,
        trigger: "",
        objection,
        channels: "Search, Facebook",
      },
    });
  for (const [market, metric, starts, target] of [
    ["B2B", "net_sales", ago(24), 1500000],
    ["B2C", "repeat_orders", ago(24), 6],
  ] as const)
    await owner.post(strategy, {
      action: "goal",
      id: randomUUID(),
      goal: { market, metric, starts, horizon: 90, target },
    });
  const flows = base + "/journeys";
  const { team } = await owner.get<Overview>(flows);
  const editor = team.find((m) => !m.owner) ?? team[0]!;
  for (const trigger of ["proposal", "welcome"] as const) {
    const id = randomUUID();
    await owner.post(flows, {
      action: "save",
      id,
      revision: 0,
      design: preset(trigger, editor.id),
    });
    await owner.post(flows, { action: "enable", id, revision: 1 });
  }
  const { advice, position } = await read();
  await owner.post(strategy, {
    action: "position",
    revision: 0,
    position: {
      who: "homeowners and property managers in Tampa",
      need: "want clean driveways and entrances",
      what: "a local cleaning team",
      instead: "renting a machine",
      difference: "the same two people do the job and protect the plants",
      proof: position.facts.slice(0, 1).map((f) => f.id),
    },
  });
  const content = emptyBudget();
  content.lines.ads.planned = 40000;
  content.lines.search = { planned: 15000, spent: 9500 };
  content.lines.social = { planned: 10000, spent: 4000 };
  content.lines.local = { planned: 12000, spent: 12000 };
  content.lines.tools = { planned: 4900, spent: 4900 };
  await owner.post(strategy + "/budget", {
    month: today.slice(0, 7),
    revision: 0,
    content,
  });
  if (advice[0])
    await owner.post(strategy, {
      action: "decide",
      key: advice[0].key,
      state: "accepted",
      note: "Agreed in the weekly meeting.",
      task: { assignee: editor.id, due: day(today, 3) },
      review: day(today, 14),
    });
  await owner.post(strategy, {
    action: "briefing",
    revision: 0,
    active: true,
    weekday: 1,
    clock: "08:00",
  });
  await owner.post(base + "/tasks", {
    action: "create",
    id: randomUUID(),
    title: "Collect two photos from the Bayshore job",
    note: "Ask the site lead for permission first.",
    assignee: editor.id,
    due: day(today, 5),
  });
  await owner.post(base + "/ads", {
    action: "save",
    id: randomUUID(),
    revision: 0,
    draft: {
      format: "Google Search",
      name: "Driveway quotes",
      url: "https://harbor-wash.test/quote",
      audience: null,
      headlines: ["Driveway cleaning", "Ask for a quote", "Local Tampa team"],
      texts: [
        "Tell us about your driveway and pick a visit time.",
        "Clear steps from the quote form to the visit.",
      ],
      daily: 2000,
      days: 14,
    },
  });
  const reports = base + "/client-reports";
  await owner.post(reports, {
    action: "brand",
    revision: 0,
    brand: { name: "Demo Agency", accent: "#0b6b57", contact: "" },
  });
  const { reports: list } = await owner.post<ReportDesk>(reports, {
    action: "create",
    title: "First month",
    from: ago(27),
    to: today,
    note: "The first posts are live and quote requests are being counted.",
    sales: false,
  });
  await owner.post(reports, {
    action: "publish",
    id: list[0]!.id,
    revision: 1,
  });
  return true;
}
