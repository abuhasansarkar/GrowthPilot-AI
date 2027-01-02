import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { redis } from "../apps/api/limits";
import { Planner } from "../apps/api/planner";
import { Strategy } from "../apps/api/strategy";
import { emptyBudget, type BudgetView } from "../packages/contracts/budget";
import { shift } from "../packages/contracts/customer-sources";
import { day } from "../packages/contracts/planner";
import {
  monthsOf,
  moveQuarter,
  quarterOf,
  spanOf,
  type QuarterView,
} from "../packages/contracts/quarter";
import type { Desk } from "../packages/contracts/strategy";
import { db, transaction } from "../packages/db";
import { documented } from "./documented";
import { publishedPosts, website } from "./helpers";
const fixture = vi.hoisted(() => ({ actor: "" }));
vi.mock("../apps/api/identity", () => ({
  origin: "http://127.0.0.1:3000",
  visitor: () => "1",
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
  wid = randomUUID(),
  foreign = randomUUID(),
  user = {
    owner: randomUUID(),
    editor: randomUUID(),
    reviewer: randomUUID(),
    viewer: randomUUID(),
    rival: randomUUID(),
  };
type Who = keyof typeof user;
const as = <T>(who: Who, run: () => T) => {
  fixture.actor = user[who];
  return run();
};
// Honolulu is behind UTC the whole year, so the ends of months differ.
const zone = "Pacific/Honolulu",
  today = new Date(Date.now() - 10 * 3600000).toISOString().slice(0, 10),
  month = today.slice(0, 7),
  ended = moveQuarter(quarterOf(today), -1);
const strategy = documented(new Strategy());
const read = (who: Who = "owner") =>
  as(who, () => strategy.get(req, wid)) as Promise<Desk>;
const send = (body: object, who: Who = "owner") =>
  as(who, () => strategy.post(req, wid, body)) as Promise<Desk>;
const budget = (m?: string, who: Who = "owner") =>
  as(who, () =>
    strategy.budget(req, wid, m ? { month: m } : {}),
  ) as Promise<BudgetView>;
const spend = (body: object, who: Who = "owner") =>
  as(who, () => strategy.saveBudget(req, wid, body)) as Promise<BudgetView>;
const review = (quarter?: string, who: Who = "owner") =>
  as(who, () =>
    strategy.review(req, wid, quarter ? { quarter } : {}),
  ) as Promise<QuarterView>;
const write = (body: object, who: Who = "owner") =>
  as(who, () => strategy.saveReview(req, wid, body)) as Promise<QuarterView>;
// Noon in Honolulu.
const noon = (d: string) => d + "T22:00:00Z";
const ask = (
  received: string,
  state: string,
  heard: string | null,
  value: number | null = null,
  closed = received,
) =>
  admin.query(
    "INSERT INTO quote_requests(workspace_id,state,name,phone,service,digest,heard,value,received_at,answered_at,closed_at) VALUES($1,$2,'Sam','(555) 010-2030','Driveway cleaning',$3,$4,$5,$6,$7,$8)",
    [
      wid,
      state,
      randomUUID(),
      heard,
      value,
      received,
      state === "new" ? null : received,
      ["won", "lost"].includes(state) ? closed : null,
    ],
  );
let campaign: string, fact: string;
const words = {
  who: "homeowners in Tampa",
  need: "want a clean driveway",
  what: "a local cleaning team",
  instead: "renting a machine",
  difference: "the same two people protect the plants",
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
  for (const [payer, id] of [
    [user.owner, wid],
    [user.rival, foreign],
  ]) {
    const org = (
      await admin.query(
        "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
        [payer],
      )
    ).rows[0].id;
    await admin.query(
      "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id,cta) VALUES($1,'Harbor Wash',$2,'en-US',now(),$3,'/quote')",
      [id, zone, org],
    );
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
      [id, payer],
    );
  }
  for (const role of ["editor", "reviewer", "viewer"] as const)
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3)",
      [wid, user[role], role],
    );
  campaign = (await website(admin, wid)).campaign;
  await publishedPosts(admin, wid, campaign);
  fact = (
    await admin.query(
      "SELECT id FROM brand_facts WHERE workspace_id=$1 AND field='offer' AND state='approved'",
      [wid],
    )
  ).rows[0].id;
});
afterAll(async () => {
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
});
it("keeps the plan of a business with its owner", async () => {
  const content = emptyBudget();
  content.lines.local.planned = 100;
  const body = { month, revision: 0, content };
  const answer = {
    quarter: ended,
    revision: 0,
    content: { keep: "x", stop: "", start: "" },
  };
  for (const [who, status] of [
    ["editor", 403],
    ["reviewer", 403],
    ["viewer", 403],
    ["rival", 404],
  ] as const)
    for (const call of [
      () => budget(undefined, who),
      () => spend(body, who),
      () => review(undefined, who),
      () => write(answer, who),
      () =>
        send(
          {
            action: "position",
            revision: 0,
            position: { ...words, proof: [] },
          },
          who,
        ),
    ])
      await expect(call(), who).rejects.toMatchObject({ status });
  // The database refuses too. An editor may read the positioning only.
  for (const who of ["editor", "reviewer", "viewer", "rival"] as const)
    for (const run of [
      (tx: Parameters<Parameters<typeof transaction>[2]>[0]) =>
        tx.positions.createMany({ data: [{ workspace_id: wid, content: {} }] }),
      (tx: Parameters<Parameters<typeof transaction>[2]>[0]) =>
        tx.budget_plans.createMany({
          data: [{ workspace_id: wid, month, content: {} }],
        }),
      (tx: Parameters<Parameters<typeof transaction>[2]>[0]) =>
        tx.quarter_reviews.createMany({
          data: [{ workspace_id: wid, quarter: ended, content: {} }],
        }),
    ])
      await expect(transaction(user[who], wid, run)).rejects.toThrow(
        /row-level security/,
      );
});
it("saves the positioning with approved proof and gives it to the writers", async () => {
  const save = (revision: number, more: object = {}) =>
    send({
      action: "position",
      revision,
      position: { ...words, proof: [fact], ...more },
    });
  let d = await read();
  expect(d.position).toMatchObject({ revision: 0, statement: null });
  expect(d.position.facts.map((f) => f.id)).toContain(fact);
  expect(d.advice.some((a) => a.key.startsWith("no_position"))).toBe(true);
  await expect(
    save(0, { difference: "an award winning team" }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(save(0, { proof: [randomUUID()] })).rejects.toMatchObject({
    status: 400,
  });
  d = await save(0);
  expect(d.position).toMatchObject({
    revision: 1,
    lost: 0,
    statement:
      "For homeowners in Tampa who want a clean driveway, Harbor Wash is a local cleaning team. Unlike renting a machine, the same two people protect the plants.",
  });
  expect(d.position.proof).toHaveLength(1);
  expect(d.advice.some((a) => a.key.startsWith("no_position"))).toBe(false);
  await expect(save(0)).rejects.toMatchObject({ status: 409 });
  // Two people press save at the same moment. One of them is told.
  const both = await Promise.allSettled([save(1), save(1)]);
  expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  // The editor's assistant knows the sentence.
  const answer = await as("editor", () =>
    documented(new Planner()).assist(req, wid, campaign, {
      revision: 1,
      mode: "local",
      focus: "educate",
      task: { kind: "strategy" },
    }),
  );
  expect(answer.memory.position).toBe(d.position.statement);
  const seen = (who: Who) =>
    transaction(user[who], wid, (tx) => tx.positions.count());
  expect(await seen("editor")).toBe(1);
  expect(await seen("viewer")).toBe(0);
  // A fact that somebody rejects later is no proof any more.
  await admin.query("UPDATE brand_facts SET state='rejected' WHERE id=$1", [
    fact,
  ]);
  d = await read();
  expect(d.position).toMatchObject({ lost: 1, proof: [] });
  expect(d.advice.some((a) => a.key.startsWith("proof_lost"))).toBe(true);
  await admin.query("UPDATE brand_facts SET state='approved' WHERE id=$1", [
    fact,
  ]);
});
it("sets the cost of each way beside the people it brought", async () => {
  const now = new Date().toISOString();
  await ask(now, "won", "google", 50000);
  await ask(now, "answered", "google");
  await ask(now, "won", "seen");
  await ask(now, "new", null);
  await ask(now, "spam", "google");
  const content = emptyBudget();
  content.lines.search = { planned: 20000, spent: 10000 };
  content.lines.local = { planned: 5000, spent: null };
  content.lines.ads = { planned: 30000, spent: 99 };
  content.lines.tools.spent = 2900;
  let b = await spend({ month, revision: 0, content });
  const line = (key: string) => b.lines.find((l) => l.key === key)!;
  expect(line("search")).toMatchObject({
    asked: 2,
    won: 1,
    value: 50000,
    perRequest: 5000,
    perJob: 10000,
  });
  expect(line("local")).toMatchObject({ asked: 1, perRequest: null });
  expect(b.elsewhere).toMatchObject({ asked: 1, won: 0 });
  expect(b.total).toMatchObject({
    planned: 55000,
    spent: 12999,
    asked: 4,
    won: 2,
    unpriced: 1,
    perRequest: 3250,
  });
  // The imported report takes the place of the typed ad cost.
  await admin.query(
    "INSERT INTO ad_costs(workspace_id,ref,day,platform,market,label,currency,amount) VALUES($1,'cost-1',$2,'Google Ads','B2C','Quotes','USD',7000)",
    [wid, today],
  );
  b = await budget();
  expect(line("ads")).toMatchObject({ spent: 7000, imported: true });
  expect(b.total.spent).toBe(19900);
  await expect(spend({ month, revision: 0, content })).rejects.toMatchObject({
    status: 409,
  });
  b = await spend({ month, revision: 1, content });
  expect(b.revision).toBe(2);
  // The next month starts from this plan and has no results yet.
  const next = await budget(shift(month, 1));
  expect(next).toMatchObject({ revision: 0, total: { asked: 0, spent: null } });
  expect(next.before).toMatchObject({ search: 20000, people: null });
  await expect(budget(shift(month, 4))).rejects.toMatchObject({ status: 400 });
  const d = await read();
  expect(d.demand).toMatchObject({
    asked: 4,
    won: 2,
    value: 50000,
    unpriced: 1,
    waiting: 1,
    spent: 19900,
  });
});
it("raises what customers need on the desk and lets the owner accept it", async () => {
  const keys = (d: Desk) => d.advice.map((a) => a.key.split(":")[0]);
  expect(keys(await read())).not.toContain("requests_waiting");
  await admin.query(
    "UPDATE quote_requests SET received_at=now()-interval '49 hours' WHERE workspace_id=$1 AND state='new'",
    [wid],
  );
  let d = await read();
  const waiting = d.advice.find((a) => a.key.startsWith("requests_waiting"))!;
  expect(waiting.evidence).toEqual([
    { label: "Waiting for an answer", value: "1" },
    { label: "Longest wait", value: "2 days" },
  ]);
  d = await send({
    action: "decide",
    key: waiting.key,
    state: "accepted",
    note: "",
    review: day(today, 14),
    task: null,
  });
  expect(d.decisions[0]!.baseline).not.toBeNull();
  expect(keys(d)).not.toContain("requests_waiting");
  d = await send({
    action: "goal",
    id: randomUUID(),
    goal: {
      market: "B2C",
      metric: "requests_won",
      starts: today,
      horizon: 30,
      target: 10,
    },
  });
  expect(d.goals[0]).toMatchObject({ value: 2, state: "on_pace" });
  // It may have moved into the last quarter, which has a test of its own.
  await admin.query(
    "DELETE FROM quote_requests WHERE workspace_id=$1 AND state='new'",
    [wid],
  );
  // More is spent than planned.
  await admin.query("UPDATE ad_costs SET amount=90000 WHERE workspace_id=$1", [
    wid,
  ]);
  expect(keys(await read())).toContain("plan_over");
});
it("looks back at a quarter and keeps what the owner changes", async () => {
  const { from, to } = spanOf(ended),
    [first, , last] = monthsOf(ended) as [string, string, string];
  // The evening of the last day is already the next day in UTC.
  await ask(day(to, 1) + "T05:00:00Z", "won", "friend", 40000);
  await ask(noon(from), "lost", "friend");
  await ask(day(from, 0) + "T05:00:00Z", "won", "google", 99);
  const figures = {
    budget: null,
    target: null,
    spend: 3000,
    sales: 90000,
    refunds: 1000,
    cost: null,
    customers: 2,
    first: null,
    second: null,
    third: null,
    last: null,
  };
  await admin.query(
    "INSERT INTO monthly_outcomes(workspace_id,month,segment,figures) VALUES($1,$2,'B2C',$3)",
    [wid, first, figures],
  );
  const content = emptyBudget();
  content.lines.social.spent = 4000;
  // Saved figures come first in the first month, the budget in the last one.
  for (const m of [first, last])
    await spend({ month: m, revision: 0, content });
  const goal = randomUUID();
  await admin.query(
    "INSERT INTO goals(id,workspace_id,market,metric,starts,horizon,target,closed) VALUES($1,$2,'B2C','requests',$3,30,5,true)",
    [goal, wid, from],
  );
  let q = await review(ended);
  expect(q).toMatchObject({
    quarter: ended,
    current: false,
    revision: 0,
    content: null,
    total: { net: 89000, spend: 7000, customers: 2, asked: 2, won: 1 },
  });
  expect(q.months.map((m) => m.spend)).toEqual([3000, null, 4000]);
  expect(q.before).toMatchObject({ asked: 1, won: 1, net: null });
  expect(q.sources).toEqual([
    { source: "friend", asked: 2, won: 1, value: 40000 },
  ]);
  expect(q.goals).toMatchObject([
    { id: goal, state: "missed", value: 1, closed: true },
  ]);
  const body = {
    quarter: ended,
    revision: 0,
    content: { keep: "Recommendations", stop: "", start: "Yard signs" },
  };
  q = await write(body);
  expect(q).toMatchObject({ revision: 1, content: body.content });
  await expect(write(body)).rejects.toMatchObject({ status: 409 });
  await expect(
    write({ ...body, quarter: moveQuarter(ended, 2) }),
  ).rejects.toMatchObject({ status: 400 });
  const now = await review();
  expect(now).toMatchObject({ quarter: quarterOf(today), current: true });
  expect(now.decisions).toMatchObject({ accepted: 1, open: 1 });
  expect(now.months.at(-1)!.month).toBe(month);
  const other = (await as("rival", () =>
    strategy.review(req, foreign, {}),
  )) as QuarterView;
  expect(other).toMatchObject({ first: null, sources: [], goals: [] });
});
