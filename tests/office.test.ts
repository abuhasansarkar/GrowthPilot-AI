import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Pool } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db, transaction } from "../packages/db";
import { redis } from "../apps/api/limits";
import { Strategy } from "../apps/api/strategy";
import * as replies from "../packages/contracts/publishing-responses";
import { BrandHub } from "../apps/api/hub";
import { Planner } from "../apps/api/planner";
import { Reviews } from "../apps/api/reviews";
import { Insights } from "../apps/api/insights";
import { Calendar } from "../apps/api/calendar";
import { Tasks } from "../apps/api/tasks";
import { AdPreviews, EconomicsApi } from "../apps/api/economics";
import { ClientReports, ReportsHub } from "../apps/api/client-reports";
import { Sales } from "../apps/api/sales";
import { Journeys } from "../apps/api/journeys";
import { Billing } from "../apps/api/billing";
import { Agency } from "../apps/api/agency";
import { Tools } from "../apps/api/tools";
import { Workspaces } from "../apps/api/workspaces";
import * as shape from "../packages/contracts/responses";
import { processTask, type Task } from "../apps/worker/automation";
import { growthArchive } from "../packages/contracts/growth-archive";
import {
  assignedTasks,
  journeyBoard,
  preset,
} from "../packages/contracts/journeys";
import { day } from "../packages/contracts/planner";
import { emptyBudget } from "../packages/contracts/budget";
import { desk } from "../packages/contracts/strategy";
import { readCosts, economics } from "../packages/contracts/economics";
import {
  taskPage,
  portfolio,
  reportDesk,
  taskBoard,
} from "../packages/contracts/office";
import { read } from "../packages/db/sales-book";
import { documented } from "./documented";
import { publishedPosts, siteEvent, website } from "./helpers";
const fixture = vi.hoisted(() => ({ actor: "", ip: "1" }));
vi.mock("../apps/api/identity", () => ({
  origin: "http://127.0.0.1:3000",
  visitor: () => fixture.ip,
  principal: async () => ({
    id: fixture.actor,
    createdAt: new Date(),
    twoFactorEnabled: true,
    checkWrite: true,
  }),
}));
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const req = {} as Request,
  today = new Date().toISOString().slice(0, 10);
const people = ["owner", "editor", "reviewer", "viewer", "rival"] as const;
const user = Object.fromEntries(people.map((p) => [p, randomUUID()])) as Record<
  (typeof people)[number],
  string
>;
const wid = randomUUID(),
  second = randomUUID(),
  foreign = randomUUID();
const seats: Record<string, string> = {};
let campaign: string;
let links: string[];
const as = <T>(who: (typeof people)[number], run: () => T) => {
  fixture.actor = user[who];
  return run();
};
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [Object.values(user)],
  );
  for (const [payer, list] of [
    [user.owner, [wid, second]],
    [user.rival, [foreign]],
  ] as const) {
    const org = (
      await admin.query(
        "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
        [payer],
      )
    ).rows[0].id;
    for (const id of list) {
      await admin.query(
        "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id,cta) VALUES($1,$2,'UTC','en-US',now(),$3,'/quote')",
        [id, id === wid ? "Harbor Studio" : "Client " + id.slice(0, 4), org],
      );
      await admin.query(
        "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
        [id, payer],
      );
    }
  }
  for (const role of ["editor", "reviewer", "viewer"] as const)
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3)",
      [wid, user[role], role],
    );
  for (const m of (
    await admin.query("SELECT id,role FROM memberships WHERE workspace_id=$1", [
      wid,
    ])
  ).rows)
    seats[m.role] = m.id;
  campaign = (await website(admin, wid)).campaign;
  links = await publishedPosts(admin, wid, campaign);
  const event = (
    type: "click" | "form_success",
    visitor: string,
    link: string | null,
    hours: number,
  ) => siteEvent(admin, wid, type, visitor, link, hours);
  // One lead touched both posts, one visitor saw one post, one lead has no click.
  await event("click", "v1", links[0]!, 30);
  await event("click", "v1", links[1]!, 29);
  await event("form_success", "v1", links[1]!, 28);
  await event("click", "v2", links[0]!, 27);
  await event("form_success", "v3", null, 26);
});
afterAll(async () => {
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
});
const strategy = documented(new Strategy()),
  tasks = documented(new Tasks()),
  money = documented(new EconomicsApi()),
  ads = documented(new AdPreviews()),
  reports = documented(new ClientReports()),
  hub = documented(new ReportsHub());
const goal = {
  market: "B2B",
  metric: "leads",
  starts: today,
  horizon: 30,
  target: 10,
};
it("checks published response shapes after HTTP serialization", async () => {
  const wire = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
  const brand = documented(new BrandHub()),
    dates = { from: today, to: today };
  try {
    await as("owner", async () => {
      replies.brand.parse(wire(await brand.read(req, wid)));
      replies.campaigns.parse(
        wire(await documented(new Planner()).list(req, second)),
      );
      replies.reviews.parse(
        wire(await documented(new Reviews()).read(req, second)),
      );
      replies.insights.parse(
        wire(await documented(new Insights()).read(req, wid, dates)),
      );
      replies.calendar.parse(
        wire(await documented(new Calendar()).read(req, second, dates)),
      );
      replies.billing.parse(
        wire(await documented(new Billing()).read(req, second)),
      );
      replies.archive.parse(
        wire(await documented(new Billing()).export(req, second)),
      );
    });
    const safe = replies.brand.parse(
      wire(await as("editor", () => brand.read(req, wid))),
    );
    expect(safe.sites.length).toBeGreaterThan(0);
    for (const site of safe.sites) expect(site).not.toHaveProperty("challenge");
  } finally {
    await brand.onModuleDestroy();
  }
});
it("pages mobile tasks by due date and id and checks revision and seat on updates", async () => {
  const id1 = randomUUID(),
    id2 = randomUUID();
  // Seed directly so this pagination check creates no assignment notices.
  await admin.query(
    "INSERT INTO office_tasks(id,workspace_id,title,note,assignee,due) VALUES ($1,$3,'Mobile check','Private details',$4,$6),($2,$3,'Mobile check','Private details',$5,$6)",
    [id1, id2, wid, seats.owner, seats.editor, today],
  );
  try {
    const first = taskPage.parse(
      await as("owner", () => tasks.open(req, wid, { limit: "1" })),
    );
    expect(first.items.map((t) => t.id)).toEqual([[id1, id2].sort()[0]]);
    expect(first.items[0]).not.toHaveProperty("note");
    const next = await as("owner", () =>
      tasks.open(req, wid, { limit: "1", cursor: first.nextCursor }),
    );
    expect(next.items.map((t) => t.id)).toEqual([[id1, id2].sort()[1]]);
    expect(next.nextCursor).toBeNull();
    const mine = await as("editor", () => tasks.open(req, wid, {}));
    expect(mine.items.map((t) => t.id)).toEqual([id2]);
    for (const bad of [
      { limit: "0" },
      { limit: "51" },
      { cursor: "broken" },
      { limit: "1.5" },
      { cursor: "2026-02-31." + id1 },
    ]) {
      await expect(
        as("owner", () => tasks.open(req, wid, bad)),
      ).rejects.toMatchObject({ status: 400 });
    }
    for (const [who, status] of [
      ["viewer", 403],
      ["reviewer", 403],
      ["rival", 404],
    ] as const)
      await expect(
        as(who, () => tasks.open(req, wid, {})),
      ).rejects.toMatchObject({ status });
    const finish = { action: "finish", revision: 1, id: id2 };
    await expect(
      as("editor", () => tasks.status(req, wid, { ...finish, id: id1 })),
    ).rejects.toMatchObject({ status: 409 });
    const closed = await as("editor", () => tasks.status(req, wid, finish));
    expect(closed).toMatchObject({
      id: id2,
      revision: 2,
      done: expect.any(String),
    });
    await expect(
      as("editor", () => tasks.status(req, wid, finish)),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (await as("editor", () => tasks.open(req, wid, {}))).items,
    ).toHaveLength(0);
    expect(
      await as("editor", () =>
        tasks.status(req, wid, { id: id2, revision: 2, action: "reopen" }),
      ),
    ).toMatchObject({ revision: 3, done: null });
  } finally {
    await admin.query(
      "DELETE FROM office_tasks WHERE workspace_id=$1 AND id=ANY($2::uuid[])",
      [wid, [id1, id2]],
    );
  }
});
it("keeps strategy, costs, ads and the portfolio with the owner", async () => {
  for (const who of ["editor", "reviewer", "viewer"] as const) {
    for (const call of [
      () => strategy.get(req, wid),
      () => strategy.post(req, wid, { action: "goal", id: randomUUID(), goal }),
      () => money.get(req, wid, { from: today, to: today }),
      () => ads.get(req, wid),
      () => documented(new Journeys()).get(req, wid),
      () =>
        reports.post(req, wid, {
          action: "create",
          title: "x",
          from: today,
          to: today,
          note: "",
          sales: false,
        }),
    ])
      await expect(as<unknown>(who, call)).rejects.toMatchObject({
        status: 403,
      });
    expect((await as(who, () => hub.portfolio(req))).clients).toEqual([]);
  }
  for (const call of [
    () => strategy.get(req, wid),
    () => tasks.get(req, wid),
    () => money.get(req, wid, { from: today, to: today }),
    () => reports.get(req, wid),
  ])
    await expect(as<unknown>("rival", call)).rejects.toMatchObject({
      status: 404,
    });
  // The database refuses too, without any controller in between.
  for (const who of ["editor", "reviewer", "viewer", "rival"] as const)
    await expect(
      transaction(user[who], wid, (tx) =>
        tx.goals.createMany({
          data: [
            {
              id: randomUUID(),
              workspace_id: wid,
              market: "B2B",
              metric: "leads",
              starts: today,
              horizon: 30,
              target: 1,
            },
          ],
        }),
      ),
    ).rejects.toThrow(/row-level security/);
});
it("turns evidence into a decision, a task and a measured result", async () => {
  const send = (body: object) =>
    as("owner", () => strategy.post(req, wid, body));
  let d = desk.parse(await as("owner", () => strategy.get(req, wid)));
  expect(d.links.map((l) => l.id).sort()).toEqual([...links].sort());
  const audience = {
    action: "audience",
    id: randomUUID(),
    revision: 0,
    market: "B2B",
    profile: {
      name: "Office managers",
      who: "Run offices",
      problem: "No time",
      trigger: "",
      objection: "",
      channels: "",
    },
  };
  await send(audience);
  await expect(send(audience)).rejects.toMatchObject({ status: 409 });
  await send({ ...audience, revision: 1, market: "B2C" });
  const id = randomUUID();
  d = await send({ action: "goal", id, goal });
  expect(d.goals[0]).toMatchObject({ value: 0, state: "on_pace", baseline: 2 });
  await expect(
    send({ action: "goal", id: randomUUID(), goal }),
  ).rejects.toMatchObject({ status: 409 });
  const advice = d.advice[0]!;
  const accept = {
    action: "decide",
    key: advice.key,
    state: "accepted",
    note: "",
    review: day(today, 14),
    task: { assignee: seats.editor, due: day(today, 2) },
  };
  await expect(
    send({ ...accept, task: { ...accept.task, assignee: seats.viewer } }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(send({ ...accept, review: today })).rejects.toMatchObject({
    status: 400,
  });
  await expect(send({ ...accept, key: "invented" })).rejects.toMatchObject({
    status: 409,
  });
  d = await send(accept);
  expect(d.advice.some((a) => a.key === advice.key)).toBe(false);
  expect(d.decisions[0]).toMatchObject({ state: "accepted", advice });
  await expect(send(accept)).rejects.toMatchObject({ status: 409 });
  const decision = d.decisions[0]!;
  const outcome = {
    action: "outcome",
    id: decision.id,
    revision: 1,
    outcome: "worked",
    note: "Done",
  };
  await expect(send(outcome)).rejects.toMatchObject({ status: 409 });
  await admin.query("UPDATE decisions SET review_on=$2 WHERE id=$1", [
    decision.id,
    today,
  ]);
  d = await send(outcome);
  expect(d.decisions[0]).toMatchObject({ outcome: "worked", note: "Done" });
  d = await send({
    action: "score",
    id: decision.id,
    revision: 2,
    score: { specific: 5, factual: 5, useful: 4 },
  });
  expect(d.gate).toMatchObject({ scored: 1, passed: false });
  expect(d.model).toBe(false);
  await expect(
    as("owner", () => strategy.advise(req, wid, {})),
  ).rejects.toMatchObject({ status: 403 });
  // The assigned editor was told, sees the task and nothing else.
  const note = await admin.query(
    "SELECT title FROM notices WHERE workspace_id=$1 AND user_id=$2 AND kind='task'",
    [wid, user.editor],
  );
  expect(note.rowCount).toBe(1);
});
it("compares two posts with visitors who saw one of them", async () => {
  const design = {
    name: "Hook",
    hypothesis: "Questions work",
    a: links[0]!,
    b: links[1]!,
    starts: today,
    ends: day(today, 13),
    minimum: 30,
  };
  const send = (body: object) =>
    as("owner", () => strategy.post(req, wid, body));
  const id = randomUUID();
  await expect(
    send({
      action: "experiment",
      id,
      design: { ...design, starts: day(today, -1) },
    }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    send({ action: "experiment", id, design: { ...design, a: randomUUID() } }),
  ).rejects.toMatchObject({ status: 400 });
  await send({ action: "experiment", id, design });
  await expect(
    send({ action: "experiment", id: randomUUID(), design }),
  ).rejects.toMatchObject({ status: 409 });
  // Move the start back to cover the fixture. Visitor v1 saw both posts.
  await admin.query(
    "UPDATE experiments SET design=jsonb_set(design,'{starts}',to_jsonb($2::text)) WHERE id=$1",
    [id, day(today, -5)],
  );
  let test = (await as("owner", () => strategy.get(req, wid))).experiments[0]!;
  expect([test.a.visitors, test.b.visitors]).toEqual([1, 0]);
  expect(test).toMatchObject({ verdict: "waiting", rates: [null, null] });
  await send({ action: "experiment_close", id, revision: 1, note: "Stopped" });
  await admin.query(
    "INSERT INTO conversion_events(workspace_id,source_event_id,type,digest,occurred_at,consent,visitor,link_id) VALUES($1,$2,'click','x',now(),true,'late',$3)",
    [wid, randomUUID(), links[0]],
  );
  test = (await as("owner", () => strategy.get(req, wid))).experiments[0]!;
  expect(test.a.visitors).toBe(1);
  expect(test.closed?.note).toBe("Stopped");
});
it("shows an editor only assigned tasks and guards each change", async () => {
  const post = (who: "owner" | "editor" | "viewer", body: object) =>
    as(who, () => tasks.post(req, wid, body));
  const create = {
    action: "create",
    id: randomUUID(),
    title: "Owner only",
    note: "",
    assignee: seats.owner,
    due: today,
  };
  const board = taskBoard.parse(await post("owner", create));
  expect(board.open).toHaveLength(2);
  const mine = taskBoard.parse(await as("editor", () => tasks.get(req, wid)));
  expect(mine).toMatchObject({ owner: false });
  expect(mine.open).toHaveLength(1);
  expect(mine.team.map((t) => t.id)).toEqual([seats.editor]);
  await expect(post("editor", create)).rejects.toMatchObject({ status: 403 });
  await expect(
    post("editor", { action: "finish", id: create.id, revision: 1 }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(as("viewer", () => tasks.get(req, wid))).rejects.toMatchObject({
    status: 403,
  });
  const task = mine.open[0]!;
  const done = await post("editor", {
    action: "finish",
    id: task.id,
    revision: 1,
  });
  expect(done.done[0]?.id).toBe(task.id);
  await expect(
    post("owner", {
      action: "move",
      id: task.id,
      revision: 1,
      due: today,
      assignee: seats.owner,
    }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    post("owner", { ...create, id: randomUUID(), due: day(today, -1) }),
  ).rejects.toMatchObject({ status: 400 });
});
const claim = async (kind: "briefing" | "journey"): Promise<Task> => {
  const token = randomUUID();
  const { rows } = await admin.query(
    "UPDATE automation_queue SET lease_token=$2,lease_until=now()+interval '1 minute' WHERE workspace_id=$1 AND kind=$3 RETURNING id,subject",
    [wid, token, kind],
  );
  return { ...rows[0], workspace: wid, kind, token };
};
it("creates one brief per day and stops when the owner changes", async () => {
  await as("owner", () =>
    strategy.post(req, wid, {
      action: "briefing",
      revision: 0,
      active: true,
      weekday: 1,
      clock: "08:00",
    }),
  );
  const task = await claim("briefing");
  await processTask(task, {} as never);
  await processTask(await claim("briefing"), {} as never);
  let d = await as("owner", () => strategy.get(req, wid));
  expect(d.history).toHaveLength(1);
  expect(new Date(d.plan.next!).getUTCDay()).toBe(1);
  // A lost lease writes nothing.
  await admin.query("DELETE FROM briefings WHERE workspace_id=$1", [wid]);
  await processTask(task, {} as never);
  expect((await as("owner", () => strategy.get(req, wid))).history).toEqual([]);
  await admin.query(
    "UPDATE briefing_plans SET actor='someone' WHERE workspace_id=$1",
    [wid],
  );
  await processTask(await claim("briefing"), {} as never);
  d = await as("owner", () => strategy.get(req, wid));
  expect(d.plan).toMatchObject({ active: false, next: null });
  expect(d.plan.issue).toMatch(/Owner access changed/);
});
it("imports costs once, shows restatements and never double counts", async () => {
  const file = (first: string) =>
    readCosts(
      "Day,Campaign,Currency,Cost,Impressions,Clicks\n" +
        [
          day(today, -1) + ",Spring,USD," + first + ",900,20",
          today + ",Spring,USD,5,100,2",
        ].join("\n"),
      { platform: "LinkedIn Ads", market: "B2B", campaign },
    ).rows;
  const preview = (rows: unknown) =>
    as("owner", () => money.preview(req, wid, rows));
  const one = await preview(file("10.50"));
  expect(one).toMatchObject({ added: 2, same: 0, changed: [], total: 1550 });
  const save = (p: typeof one, rows = p.rows) =>
    as("owner", () =>
      money.save(req, wid, {
        rows,
        expires: p.expires,
        signature: p.signature,
      }),
    );
  await expect(
    save(
      one,
      one.rows.map((r) => ({ ...r, amount: 1 })),
    ),
  ).rejects.toMatchObject({ status: 409 });
  expect(await save(one)).toEqual({ added: 2, changed: 0 });
  expect(await save(one)).toEqual({ added: 0, changed: 0 });
  const two = await preview(file("12"));
  expect(two).toMatchObject({ added: 0, same: 1 });
  expect(two.changed).toEqual([
    expect.objectContaining({ before: 1050, after: 1200 }),
  ]);
  await save(two);
  // One sale in each market. The ad cost was for business customers only.
  for (const [segment, ref, amount] of [
    ["B2B", "ECO-1", 900],
    ["B2C", "ECO-2", 500000],
  ] as const) {
    const id = randomUUID();
    await admin.query(
      "INSERT INTO sales_customers(id,workspace_id,segment,name,decision) VALUES($1,$2,$3,'Example','')",
      [id, wid, segment],
    );
    await admin.query(
      "INSERT INTO sales_deals(workspace_id,customer,ref,title,value,campaign,history) VALUES($1,$2,$3,'Sample',$4,$5,$6)",
      [
        wid,
        id,
        ref,
        amount,
        campaign,
        JSON.stringify([
          {
            stage: segment === "B2B" ? "Won" : "Ordered",
            day: today,
            reason: null,
          },
        ]),
      ],
    );
    await admin.query(
      "INSERT INTO sales_entries(workspace_id,ref,sale,day,currency,kind,amount) VALUES($1,$2,$3,$4,'USD','payment',$5)",
      [wid, ref + "-P", ref, today, amount],
    );
  }
  const view = economics.parse(
    await as("owner", () =>
      money.get(req, wid, { from: day(today, -6), to: today }),
    ),
  );
  expect(view.total.net).toBe(500900);
  expect(view.campaigns[0]).toMatchObject({
    markets: ["B2B"],
    customers: 1,
    net: 900,
    other: 500000,
    advice: expect.stringMatching(/Too little data/),
  });
  expect(view.total).toMatchObject({ spend: 1700, leads: 2, unknown: 1 });
  // One known lead touched two channels. Each model still adds up to one.
  for (const model of ["first", "last", "linear"] as const)
    expect(view.channels.reduce((n, c) => n + c[model], 0)).toBeCloseTo(1, 10);
  expect(view.channels.find((c) => c.name === "LinkedIn")).toMatchObject({
    first: 1,
    last: 0,
    linear: 0.5,
  });
  expect(view.campaigns[0]).toMatchObject({
    spend: 1700,
    leads: 1,
    id: campaign,
  });
  expect(view.campaigns[0]!.title).not.toBe(campaign);
  expect(view.months.at(-1)!.saved).toBeNull();
  await expect(
    preview(file("1").map((r) => ({ ...r, campaign: randomUUID() }))),
  ).rejects.toMatchObject({ status: 400 });
  // The Sales CRM shows the same readable campaign name.
  const book = await transaction(user.owner, wid, (tx) => read(tx, wid));
  expect(book.campaigns[0]!.title).toBe(view.campaigns[0]!.title);
});
it("binds ad approval to the exact text and the approved facts", async () => {
  await admin.query(
    "UPDATE sites SET verified_at=now() WHERE workspace_id=$1",
    [wid],
  );
  const post = (body: object) => as("owner", () => ads.post(req, wid, body));
  const { sites } = await as("owner", () => ads.get(req, wid));
  const id = randomUUID();
  const draft = {
    format: "Meta feed",
    name: "Spring",
    url: sites[0] + "/quote",
    audience: null,
    headlines: ["Ask for a quote"],
    texts: ["Tell us what you need."],
    daily: 1000,
    days: 7,
  };
  const save = { action: "save", id, revision: 0, draft };
  await expect(
    post({ ...save, draft: { ...draft, url: "https://elsewhere.test/" } }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    post({ ...save, draft: { ...draft, texts: ["Voted best in town"] } }),
  ).rejects.toMatchObject({ status: 400 });
  let view = await post(save);
  expect(view.ads[0]!.approved).toBeNull();
  const all = { creative: true, targeting: true, claims: true, spend: true };
  await expect(
    post({
      action: "approve",
      id,
      revision: 1,
      signoff: { ...all, spend: false },
    }),
  ).rejects.toMatchObject({ status: 400 });
  view = await post({ action: "approve", id, revision: 1, signoff: all });
  expect(view.ads[0]!.approved).toBeTruthy();
  view = await post({
    ...save,
    revision: 2,
    draft: { ...draft, texts: ["New text."] },
  });
  expect(view.ads[0]!.approved).toBeNull();
  view = await post({ action: "approve", id, revision: 3, signoff: all });
  await admin.query(
    "UPDATE brand_facts SET state='rejected' WHERE id=(SELECT id FROM brand_facts WHERE workspace_id=$1 AND state='approved' LIMIT 1)",
    [wid],
  );
  view = await as("owner", () => ads.get(req, wid));
  expect(view.ads[0]!.approved).toBeNull();
});
it("shares a report until it expires, is revoked or is withdrawn", async () => {
  const post = (body: object) =>
    as("owner", () => reports.post(req, wid, body));
  await expect(
    post({
      action: "brand",
      revision: 0,
      brand: { name: "Agency", accent: "#ffee00", contact: "" },
    }),
  ).rejects.toMatchObject({ status: 400 });
  await post({
    action: "brand",
    revision: 0,
    brand: {
      name: "North Agency",
      accent: "#1f3a5f",
      contact: "hello@example.test",
    },
  });
  const image = await sharp({
    create: { width: 900, height: 300, channels: 3, background: "#224466" },
  })
    .png()
    .toBuffer();
  await as("owner", () => reports.logo(req, wid, { buffer: image }));
  await expect(
    as("owner", () =>
      reports.logo(req, wid, { buffer: Buffer.from("<svg/>") }),
    ),
  ).rejects.toMatchObject({ status: 400 });
  const plain = await post({
    action: "create",
    title: "Without sales",
    from: today,
    to: today,
    note: "",
    sales: false,
  });
  expect(plain.reports[0]!.content.sales).toBeNull();
  let d = reportDesk.parse(
    await post({
      action: "create",
      title: "June",
      from: day(today, -6),
      to: today,
      note: "Good month",
      sales: true,
    }),
  );
  const r = d.reports[0]!;
  expect(r.content).toMatchObject({
    leads: 2,
    unknown: 1,
    sales: [
      { market: "B2B", net: 900 },
      { market: "B2C", net: 500000 },
    ],
    simulated: true,
    brand: { name: "North Agency" },
  });
  expect(r.logo).toMatch(/^data:image\/png/);
  expect((await as("reviewer", () => reports.get(req, wid))).reports).toEqual(
    [],
  );
  await expect(
    post({ action: "share", id: r.id, days: 7 }),
  ).rejects.toMatchObject({ status: 409 });
  await post({ action: "publish", id: r.id, revision: 1 });
  const seen = await as("viewer", () => reports.get(req, wid));
  expect(seen).toMatchObject({ owner: false, link: null });
  expect(seen.reports[0]!.shares).toEqual([]);
  const open = async (days = 7) => {
    d = await post({ action: "share", id: r.id, days });
    const url = new URL(d.link!);
    expect(url.search).toBe("");
    return Object.fromEntries(new URLSearchParams(url.hash.slice(1)));
  };
  const link = await open();
  const saved = await admin.query(
    "SELECT digest FROM report_shares WHERE report=$1",
    [r.id],
  );
  expect(JSON.stringify(saved.rows)).not.toContain(link.token);
  const visit = (body: object) => hub.shared(req, body);
  expect((await visit(link)).content.title).toBe("June");
  const gone = { status: 404 };
  await expect(visit({ ...link, token: "0".repeat(64) })).rejects.toMatchObject(
    gone,
  );
  await expect(visit({ ...link, workspace: foreign })).rejects.toMatchObject(
    gone,
  );
  await expect(
    visit({ ...link, workspace: randomUUID() }),
  ).rejects.toMatchObject(gone);
  await admin.query(
    "UPDATE report_shares SET expires_at=now()-interval '1 second' WHERE report=$1",
    [r.id],
  );
  await expect(visit(link)).rejects.toMatchObject(gone);
  const next = await open();
  expect((await visit(next)).content.note).toBe("Good month");
  const live = d.reports[0]!.shares.find(
    (s) => !s.revoked && new Date(s.expires) > new Date(),
  )!;
  await expect(
    as("rival", () => reports.revoke(req, wid, { id: live.id })),
  ).rejects.toMatchObject(gone);
  await expect(
    as("editor", () => reports.revoke(req, wid, { id: live.id })),
  ).rejects.toMatchObject({ status: 403 });
  await as("owner", () => reports.revoke(req, wid, { id: live.id }));
  await expect(visit(next)).rejects.toMatchObject(gone);
  const last = await open();
  await post({ action: "withdraw", id: r.id, revision: 2 });
  await expect(visit(last)).rejects.toMatchObject(gone);
  expect((await as("viewer", () => reports.get(req, wid))).reports).toEqual([]);
  // The limit counts per visitor address.
  fixture.ip = randomUUID();
  const statuses = await Promise.all(
    Array.from({ length: 62 }, () =>
      visit(last).catch((e: { status: number }) => e.status),
    ),
  );
  expect(statuses.filter((s) => s === 429)).toHaveLength(2);
});
it("lists two agencies apart in the portfolio", async () => {
  const mine = portfolio.parse(await as("owner", () => hub.portfolio(req)));
  expect(mine.clients.map((c) => c.id).sort()).toEqual([wid, second].sort());
  expect(mine.clients.find((c) => c.id === wid)).toMatchObject({
    leads: 2,
    // The costs of this month. On its first day the 12.00 of yesterday belong
    // to the month before.
    spend: today.endsWith("-01") ? 500 : 1700,
  });
  expect(mine.clients.find((c) => c.id === second)).toMatchObject({
    leads: null,
    spend: null,
  });
  const theirs = await as("rival", () => hub.portfolio(req));
  expect(theirs.clients.map((c) => c.id)).toEqual([foreign]);
});
it("asks the model only after 20 good ratings and rejects invented numbers", async () => {
  const advise = () => strategy.advise(req, second, {});
  const answer = (summary: string, key = "A1") =>
    Response.json({
      status: "completed",
      usage: { input_tokens: 42, output_tokens: 16 },
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({
                summary,
                priorities: [{ key, reason: "It comes first." }],
              }),
            },
          ],
        },
      ],
    });
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => answer("Start with the first step."),
  );
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("MARKETING_AI_LIVE", "true");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("AI_DAILY_CENTS", "1000");
  try {
    fixture.actor = user.owner;
    const { advice } = await strategy.get(req, second);
    expect(advice.length).toBeGreaterThan(0);
    await expect(advise()).rejects.toMatchObject({ status: 403 });
    await admin.query(
      `INSERT INTO decisions(workspace_id,key,actor,advice,state,score) SELECT $1,'rated-'||n,$2,$3,'dismissed',$4 FROM generate_series(1,20) n`,
      [second, user.owner, advice[0], { specific: 5, factual: 5, useful: 5 }],
    );
    await expect(
      as("rival", () => strategy.advise(req, second, {})),
    ).rejects.toMatchObject({ status: 404 });
    expect(fetch).not.toHaveBeenCalled();
    fixture.actor = user.owner;
    expect(await advise()).toEqual({
      summary: "Start with the first step.",
      priorities: [{ key: advice[0]!.key, reason: "It comes first." }],
    });
    const sent = JSON.parse(fetch.mock.calls[0]![1].body as string);
    expect(sent.store).toBe(false);
    expect(sent.input).not.toContain(second);
    expect(sent.input).not.toContain(user.owner);
    fetch.mockResolvedValueOnce(answer("Sales will reach 98765."));
    await expect(advise()).rejects.toMatchObject({ status: 400 });
    fetch.mockResolvedValueOnce(answer("Start here.", "A8"));
    await expect(advise()).rejects.toMatchObject({ status: 400 });
    fetch.mockRejectedValueOnce(Error("offline"));
    await expect(advise()).rejects.toMatchObject({ status: 503 });
    const log = await admin.query(
      "SELECT target FROM access_events WHERE workspace_id=$1 AND action='strategy_advise' ORDER BY created_at",
      [second],
    );
    expect(log.rows.map((r) => JSON.parse(r.target).ok)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
it("exports sales and strategy records without secrets", async () => {
  const billing = documented(new Billing());
  for (const who of ["editor", "reviewer", "viewer"] as const)
    await expect(as(who, () => billing.growth(req, wid))).rejects.toMatchObject(
      { status: 403 },
    );
  await expect(
    as("rival", () => billing.growth(req, wid)),
  ).rejects.toMatchObject({ status: 404 });
  await admin.query(
    "INSERT INTO briefings(workspace_id,day,content) VALUES($1,$2,'{}')",
    [wid, today],
  );
  await admin.query(
    "INSERT INTO positions(workspace_id,content) VALUES($1,$2)",
    [
      wid,
      {
        who: "offices",
        need: "want less work",
        what: "a studio",
        instead: "doing it alone",
        difference: "one person answers",
        proof: [],
      },
    ],
  );
  await admin.query(
    "INSERT INTO budget_plans(workspace_id,month,content) VALUES($1,'2026-01',$2)",
    [wid, emptyBudget()],
  );
  await admin.query(
    "INSERT INTO quarter_reviews(workspace_id,quarter,content) VALUES($1,'2026-Q1',$2)",
    [wid, { keep: "Calls", stop: "", start: "" }],
  );
  const file = await as("owner", () => billing.growth(req, wid));
  expect(growthArchive.parse(JSON.parse(JSON.stringify(file)))).toEqual(file);
  for (const name of [
    "sales_customers",
    "sales_deals",
    "sales_entries",
    "goals",
    "decisions",
    "office_tasks",
    "briefings",
    "positions",
    "budget_plans",
    "quarter_reviews",
    "experiments",
    "ad_costs",
    "ad_previews",
    "report_brands",
    "client_reports",
    "report_shares",
  ] as const)
    expect(file.tables[name].length, name).toBeGreaterThan(0);
  const { rows } = await admin.query(
    "SELECT digest FROM report_shares WHERE workspace_id=$1",
    [wid],
  );
  const text = JSON.stringify(file);
  for (const { digest } of rows) expect(text).not.toContain(digest);
  for (const id of Object.values(user)) expect(text).not.toContain(id);
  const other = await as("rival", () => billing.growth(req, foreign));
  expect(Object.values(other.tables).flat()).toEqual([]);
});
it("answers every role in the documented shape", async () => {
  const app = documented(new Workspaces()),
    tools = documented(new Tools()),
    agency = documented(new Agency());
  const json = (value: unknown) => JSON.parse(JSON.stringify(value));
  const idea = {
    action: "create",
    title: "Response check",
    note: "",
    tags: ["demo"],
  };
  shape.created.parse(await as("owner", () => tools.change(req, wid, idea)));
  for (const who of ["owner", "editor", "reviewer", "viewer"] as const) {
    fixture.actor = user[who];
    const list = shape.workspaceList.parse(json(await app.list(req)));
    expect(list.find((w) => w.id === wid)!.role).toBe(who);
    const detail = shape.workspaceDetail.parse(
      json(await app.detail(req, wid)),
    );
    expect(detail.members.length).toBe(who === "owner" ? 4 : 0);
    shape.overview.parse(json(await tools.overview(req, wid)));
    shape.found.parse(json(await tools.search(req, wid, "response")));
    shape.notices.parse(json(await agency.notices(req, wid, {})));
  }
  fixture.actor = user.owner;
  const log = shape.activity.parse(json(await tools.activity(req, wid, {})));
  expect(log.items.length).toBeGreaterThan(0);
  expect(shape.ideas.parse(json(await tools.ideas(req, wid)))).toHaveLength(1);
  shape.done.parse(await agency.settle(req, wid, { action: "read" }));
});
it("gives an editor the workflow task without the customer and stops for a new owner", async () => {
  const flows = documented(new Journeys()),
    id = randomUUID();
  const post = async (body: object) =>
    journeyBoard.parse(await as("owner", () => flows.post(req, wid, body)));
  const proposal = async (ref: string) => {
    const customer = randomUUID();
    await admin.query(
      "INSERT INTO sales_customers(id,workspace_id,segment,name,decision) VALUES($1,$2,'B2B','Secret Client','Lead')",
      [customer, wid],
    );
    await admin.query(
      "INSERT INTO sales_deals(workspace_id,customer,ref,title,value,history) VALUES($1,$2,$3,'Secret deal',5000,$4)",
      [
        wid,
        customer,
        ref,
        JSON.stringify([
          { stage: "Proposal", day: day(today, -9), reason: null },
        ]),
      ],
    );
  };
  await proposal("FLOW-1");
  const design = { ...preset("proposal", seats.editor!), approval: false };
  for (const who of ["editor", "reviewer", "viewer"] as const)
    await expect(as(who, () => flows.get(req, wid))).rejects.toMatchObject({
      status: 403,
    });
  await expect(as("rival", () => flows.get(req, wid))).rejects.toMatchObject({
    status: 404,
  });
  await post({ action: "save", id, revision: 0, design });
  await post({ action: "enable", id, revision: 1 });
  await processTask(await claim("journey"), {} as never);
  await expect(
    as("reviewer", () => flows.mine(req, wid)),
  ).rejects.toMatchObject({ status: 403 });
  const mine = assignedTasks.parse(
    JSON.parse(JSON.stringify(await as("editor", () => flows.mine(req, wid)))),
  );
  expect(mine).toEqual([
    expect.objectContaining({ trigger: "proposal", task: design.task }),
  ]);
  expect(JSON.stringify(mine)).not.toMatch(/Secret|FLOW/);
  const { revision, id: run } = mine[0]!;
  expect(
    await as("editor", () => flows.finish(req, wid, { id: run, revision })),
  ).toEqual([]);
  await expect(
    as("editor", () => flows.finish(req, wid, { id: run, revision })),
  ).rejects.toMatchObject({ status: 409 });
  // The next check notices that somebody else owns the workflow now.
  await proposal("FLOW-2");
  await post({ action: "retry" });
  await processTask(await claim("journey"), {} as never);
  await admin.query("UPDATE journeys SET actor=$2 WHERE id=$1", [
    id,
    user.rival,
  ]);
  await post({ action: "retry" });
  await processTask(await claim("journey"), {} as never);
  const board = journeyBoard.parse(
    await as("owner", () => flows.get(req, wid)),
  );
  expect(board.flows.find((f) => f.id === id)!.active).toBe(false);
  expect(
    board.runs
      .filter((r) => r.flow === id)
      .map((r) => [r.ref, r.state])
      .sort(),
  ).toEqual([
    ["FLOW-1", "done"],
    ["FLOW-2", "cancelled"],
  ]);
  expect(await as("editor", () => flows.mine(req, wid))).toEqual([]);
});
it("stops the workflows with a message when the plan has ended", async () => {
  const flows = documented(new Journeys()),
    id = randomUUID();
  const post = (body: object) => as("owner", () => flows.post(req, wid, body));
  const design = { ...preset("proposal", seats.editor!), approval: false };
  await post({ action: "save", id, revision: 0, design });
  await post({ action: "enable", id, revision: 1 });
  const age = (days: number) =>
    admin.query(
      "UPDATE workspaces SET created_at=now()-make_interval(days=>$2) WHERE workspace_id=$1",
      [wid, days],
    );
  await age(8);
  const task = await claim("journey");
  await processTask(task, {} as never);
  await age(0);
  const board = journeyBoard.parse(
    await as("owner", () => flows.get(req, wid)),
  );
  expect(board.flows.find((f) => f.id === id)!.active).toBe(false);
  const { rows } = await admin.query(
    "SELECT title FROM notices WHERE workspace_id=$1 AND kind='automation' AND title LIKE 'Workflows stopped%'",
    [wid],
  );
  expect(rows).toEqual([
    {
      title:
        "Workflows stopped. The plan has ended. Choose one in Billing, then turn the workflows on again.",
    },
  ]);
});
it("immediately retires an editor's active workflows even without another sale", async () => {
  const flows = documented(new Journeys()),
    id = randomUUID();
  const clientId = randomUUID();
  await admin.query(
    "INSERT INTO sales_customers(id,workspace_id,segment,name,decision) VALUES($1,$2,'B2B','Role change example','Lead')",
    [clientId, wid],
  );
  await admin.query(
    "INSERT INTO sales_deals(workspace_id,customer,ref,title,value,history) VALUES($1,$2,'ROLE-CHANGE','Proposal',5000,$3)",
    [
      wid,
      clientId,
      JSON.stringify([
        { stage: "Proposal", day: day(today, -9), reason: null },
      ]),
    ],
  );
  const auth = (body: object) => as("owner", () => flows.post(req, wid, body));
  await auth({
    action: "save",
    id,
    revision: 0,
    design: { ...preset("proposal", seats.editor!), approval: false },
  });
  await auth({ action: "enable", id, revision: 1 });
  await processTask(await claim("journey"), {} as never);
  const snapshot = async () =>
    journeyBoard.parse(await as("owner", () => flows.get(req, wid)));
  const before = await snapshot();
  expect(before.runs.some((r) => r.flow === id && r.state === "assigned")).toBe(
    true,
  );
  const spaces = documented(new Workspaces());
  try {
    await as("owner", () =>
      spaces.access(req, wid, {
        action: "role",
        id: seats.editor,
        role: "viewer",
      }),
    );
    const after = await snapshot();
    expect(after.flows.find((f) => f.id === id)?.active).toBe(false);
    expect(
      after.runs
        .filter((r) => r.flow === id)
        .every((r) => r.state === "cancelled"),
    ).toBe(true);
  } finally {
    await as("owner", () =>
      spaces.access(req, wid, {
        action: "role",
        id: seats.editor,
        role: "editor",
      }),
    );
  }
});
it("cancels existing tasks on opt-out even while their workflow is paused", async () => {
  const flows = documented(new Journeys()),
    id = randomUUID(),
    cust = randomUUID();
  const auth = (body: object) => as("owner", () => flows.post(req, wid, body));
  const crm = documented(new Sales());
  const profile = {
    id: cust,
    name: "Redwood",
    decision: "Director",
    email: null,
    due: null,
    blocked: false,
  };
  const submit = (body: object) => as("owner", () => crm.post(req, wid, body));
  await submit({ ...profile, action: "create", segment: "B2B" });
  await submit({
    action: "open",
    customer: cust,
    ref: "HOLD",
    day: day(today, -2),
    title: "Account",
    value: 3500,
    currency: "USD",
    campaign: null,
  });
  await auth({
    action: "save",
    id,
    revision: 0,
    design: preset("lead", seats.owner!),
  });
  await auth({ action: "enable", id, revision: 1 });
  await processTask(await claim("journey"), {} as never);
  const paused = journeyBoard.parse(
    await auth({ action: "pause", id, revision: 2 }),
  );
  expect(
    paused.runs.find((r) => r.flow === id && r.ref === "HOLD")?.state,
  ).toBe("review");
  await submit({ ...profile, action: "edit", revision: 1, blocked: true });
  const after = journeyBoard.parse(
    await as("owner", () => flows.get(req, wid)),
  );
  expect(after.runs.find((r) => r.flow === id && r.ref === "HOLD")?.state).toBe(
    "cancelled",
  );
});
it("releases a single consumer review after quiet hours, respects the weekly cap and cancels both on refund", async () => {
  const flows = documented(new Journeys()),
    crm = documented(new Sales()),
    cust = randomUUID(),
    dayOfSale = day(today, -3);
  const submit = (body: object) => as("owner", () => crm.post(req, wid, body));
  const flow = (body: object) => as("owner", () => flows.post(req, wid, body));
  const currentRuns = async () =>
    journeyBoard
      .parse(await as("owner", () => flows.get(req, wid)))
      .runs.filter((r) => r.ref === "RETURN-TEST");
  await submit({
    action: "create",
    id: cust,
    name: "Sample buyer",
    segment: "B2C",
    email: null,
    due: null,
    blocked: false,
    decision: "",
  });
  const { id } = await submit({
    action: "open",
    ref: "RETURN-TEST",
    customer: cust,
    day: dayOfSale,
    title: "Sample",
    value: 1000,
    currency: "USD",
    campaign: null,
  });
  await submit({
    action: "advance",
    id,
    revision: 1,
    stage: "Ordered",
    day: dayOfSale,
    reason: null,
  });
  const payment = {
    action: "record",
    sale: "RETURN-TEST",
    currency: "USD",
    day: dayOfSale,
    amount: 1000,
  };
  await submit({ ...payment, ref: "CHECKOUT", kind: "payment" });
  for (const t of ["welcome", "reorder"] as const) {
    const key = randomUUID();
    await flow({
      action: "save",
      id: key,
      revision: 0,
      design: {
        ...preset(t, seats.owner!),
        days: 0,
        branches: [
          {
            atLeast: t === "welcome" ? 1000 : 800,
            task: "Prepare order care instructions",
          },
        ],
      },
    });
    await flow({ action: "enable", id: key, revision: 1 });
  }
  const morning = Date.parse(today + "T09:00:00Z");
  const early = await claim("journey");
  await processTask(early, {} as never, morning - 60000);
  expect((await currentRuns()).map((r) => r.state)).toEqual([
    "waiting",
    "waiting",
  ]);
  await processTask(early, {} as never, morning);
  expect((await currentRuns()).every((r) => r.state === "waiting")).toBe(true);
  await processTask(await claim("journey"), {} as never, morning);
  const open = await currentRuns();
  expect(open.map((r) => r.state)).toEqual(["review", "waiting"]);
  expect(open.map((r) => r.task)).toEqual([
    "Prepare order care instructions",
    "Prepare order care instructions",
  ]);
  expect(Date.parse(open[1]!.due)).toBe(morning + 7 * 86400000);
  // A partial refund can select a different branch without voiding the purchase.
  await submit({ ...payment, ref: "ADJUST", kind: "refund", amount: 1 });
  await processTask(await claim("journey"), {} as never, morning + 30000);
  const afterChange = await currentRuns();
  expect(afterChange).toHaveLength(2);
  expect(afterChange.find((r) => r.trigger === "welcome")?.state).toBe(
    "cancelled",
  );
  expect(afterChange.find((r) => r.trigger === "reorder")?.state).not.toBe(
    "cancelled",
  );
  await submit({ ...payment, ref: "CREDIT", kind: "refund", amount: 999 });
  await processTask(await claim("journey"), {} as never, morning + 60000);
  expect((await currentRuns()).map((r) => r.state)).toEqual([
    "cancelled",
    "cancelled",
  ]);
});
