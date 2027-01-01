import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Leads } from "../apps/api/leads";
import { redis } from "../apps/api/limits";
import { Reputation } from "../apps/api/reputation";
import { shift } from "../packages/contracts/customer-sources";
import type { Desk } from "../packages/contracts/leads";
import { day } from "../packages/contracts/planner";
import { db } from "../packages/db";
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
  owner = randomUUID(),
  editor = randomUUID(),
  stranger = randomUUID();
const leads = documented(new Leads()),
  reviews = documented(new Reputation());
const code = (e: { status?: number }) => e.status ?? e;
const as = <T>(who: string, run: () => T) => {
  fixture.actor = who;
  return run();
};
// Honolulu is behind UTC the whole year, so month ends differ.
const zone = "Pacific/Honolulu",
  today = new Date(Date.now() - 10 * 3600000).toISOString().slice(0, 10),
  month = today.slice(0, 7),
  last = shift(month, -1);
const read = (m?: string, who = owner) =>
  as(who, () => leads.sources(req, wid, m ? { month: m } : {}));
const write = (input: object, who = owner) =>
  as(who, () => leads.write(req, wid, input)) as Promise<Desk>;
const call = (part: object = {}) => ({
  action: "add",
  day: today,
  name: "Dana Reed",
  phone: "(555) 010-2030",
  email: null,
  service: "Roof repair",
  area: "",
  message: "",
  heard: "friend",
  ...part,
});
let links: string[];
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [[owner, editor, stranger]],
  );
  const org = (
    await admin.query(
      "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
      [owner],
    )
  ).rows[0].id;
  await admin.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Harbor Roofing',$2,'en-US',now(),$3)",
    [wid, zone, org],
  );
  for (const [id, role] of [
    [owner, "owner"],
    [editor, "editor"],
  ])
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3)",
      [wid, id, role],
    );
  links = await publishedPosts(
    admin,
    wid,
    (await website(admin, wid)).campaign,
  );
});
afterAll(async () => {
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
});
it("is empty before the first request, and only for the owner", async () => {
  expect(await read()).toMatchObject({
    month,
    current: true,
    first: null,
    total: { asked: 0, won: 0, value: 0, waiting: 0, unpriced: 0 },
    sources: [],
    posts: [],
    adSpend: null,
    typicalMinutes: null,
    reviewsAsked: 0,
  });
  expect(await read(undefined, editor).catch(code)).toBe(403);
  expect(await read(undefined, stranger).catch(code)).toBe(404);
  expect(await write(call(), editor).catch(code)).toBe(403);
  expect(await read("2026-13").catch(code)).toBe(400);
  // The future has nothing to show.
  expect((await read(shift(month, 3))).month).toBe(month);
});
it("adds a call as answered, once, and not for a far or later day", async () => {
  const saved = await write(call());
  expect(saved.counts).toMatchObject({ new: 0, answered: 1 });
  expect(saved.items[0]).toMatchObject({
    name: "Dana Reed",
    state: "answered",
    manual: true,
    heard: "friend",
    post: null,
  });
  // A call does not change the answer time of the form, and nobody is reminded.
  expect(saved.typicalMinutes).toBeNull();
  expect(
    (
      await admin.query(
        "SELECT (SELECT count(*) FROM automation_queue WHERE workspace_id=$1 AND kind='lead')::int AS queue, (SELECT count(*) FROM notices WHERE workspace_id=$1 AND kind LIKE 'lead%')::int AS notices, (SELECT count(*) FROM conversion_events WHERE workspace_id=$1)::int AS events",
        [wid],
      )
    ).rows[0],
  ).toEqual({ queue: 0, notices: 0, events: 0 });
  expect(await write(call()).catch(code)).toBe(409);
  expect(await write(call({ day: day(today, 1) })).catch(code)).toBe(400);
  expect(await write(call({ day: day(today, -32) })).catch(code)).toBe(400);
  const past = await write(
    call({ day: day(today, -31), name: "Walk-in", phone: null }),
  );
  expect(past.items[0]).toMatchObject({ phone: null, email: null });
  expect(
    new Date(past.items[0]!.received).toLocaleString("en-CA", {
      timeZone: zone,
      dateStyle: "short",
    }),
  ).toBe(day(today, -31));
  await admin.query("DELETE FROM quote_requests WHERE workspace_id=$1", [wid]);
});
it("counts a month in the time zone of the business", async () => {
  const add = (
    at: string,
    state: string,
    heard: string | null,
    value: number | null = null,
    more: { link?: string; answered?: number; manual?: boolean } = {},
  ) =>
    admin.query(
      `INSERT INTO quote_requests(workspace_id,state,name,phone,service,heard,digest,value,received_at,answered_at,closed_at,link_id,manual)
       VALUES($1,$2,'Demo','5550102030','Roof repair',$3,$4,$5,$6::timestamptz,CASE WHEN $2::text='new' THEN NULL ELSE $6::timestamptz+make_interval(mins=>$7) END,CASE WHEN $2::text IN ('won','lost') THEN now() END,$8,$9)`,
      [
        wid,
        state,
        heard,
        randomUUID(),
        value,
        at,
        more.answered ?? 30,
        more.link ?? null,
        !!more.manual,
      ],
    );
  const start = last + "-01T10:00:00Z",
    // The last minute of the month in Honolulu is already the next month in UTC.
    end = month + "-01T09:59:00Z";
  await add(start, "won", "google", 50000, { link: links[0]!, answered: 10 });
  await add(end, "won", "google", null, { link: links[0]!, answered: 20 });
  await add(end, "lost", "friend", null, { answered: 90 });
  await add(start, "won", "friend", 20000, { manual: true, answered: 0 });
  await add(start, "new", null);
  await add(start, "spam", "ad");
  await add(month + "-01T10:00:00Z", "answered", "ad");
  await add(last + "-01T09:59:00Z", "won", "seen", 7000);
  await admin.query(
    "INSERT INTO ad_costs(workspace_id,ref,day,platform,label,amount,market,currency) VALUES($1,'a',$2,'Google Ads','Roof',12345,'B2C','USD'),($1,'b',$3,'Google Ads','Roof',500,'B2C','USD')",
    [wid, last + "-15", month + "-01"],
  );
  const report = await read(last);
  expect(report).toMatchObject({
    month: last,
    current: false,
    first: shift(last, -1),
    total: { asked: 5, won: 3, value: 70000, unpriced: 1, waiting: 1 },
    before: { asked: 1, won: 1, value: 7000 },
    sources: [
      { source: "google", asked: 2, won: 2, value: 50000, unpriced: 1 },
      { source: "friend", asked: 2, won: 1, value: 20000, unpriced: 0 },
      { source: null, asked: 1, won: 0 },
    ],
    posts: [{ channel: "LinkedIn", asked: 2, won: 2, value: 50000 }],
    adSpend: 12345,
    // 10, 20 and 90 minutes. The call in between does not count.
    typicalMinutes: 20,
    reviewsAsked: 0,
  });
  expect(report.advice.map((a) => a.page)).toEqual([
    "leads",
    "economics",
    "reputation",
  ]);
  expect(await read()).toMatchObject({
    total: { asked: 1, won: 0 },
    before: { asked: 5 },
    sources: [{ source: "ad", asked: 1 }],
    adSpend: 500,
  });
  // No name or number leaves with the counts.
  expect(JSON.stringify(report)).not.toMatch(/Demo|555/);
});
it("counts the reviews asked in the month, without refusals", async () => {
  await as(owner, () =>
    reviews.write(req, wid, {
      action: "setup",
      revision: 0,
      link: "https://g.page/r/demo/review",
      message: "Hi {name}, how was it? {link}",
    }),
  );
  const { rows } = await admin.query(
    "SELECT id FROM quote_requests WHERE workspace_id=$1 AND state='won' ORDER BY received_at LIMIT 2",
    [wid],
  );
  for (const [i, state] of ["asked", "refused"].entries())
    await admin.query(
      "INSERT INTO review_asks(workspace_id,request,state) VALUES($1,$2,$3)",
      [wid, rows[i].id, state],
    );
  expect((await read()).reviewsAsked).toBe(1);
});
it("marks a call as won and offers a review only with a way to ask", async () => {
  const add = async (part: object) => {
    const { items } = await write(call(part));
    const lead = items[0]!;
    return (
      await write({
        action: "move",
        id: lead.id,
        revision: lead.revision,
        state: "won",
        value: 90000,
      })
    ).items[0]!;
  };
  const known = await add({ name: "Lee Park", phone: "(555) 010-7070" }),
    nobody = await add({ name: "Walk-in", phone: null });
  const { people } = await as(owner, () => reviews.read(req, wid));
  expect(people.some((p) => p.request === known.id)).toBe(true);
  expect(people.some((p) => p.request === nobody.id)).toBe(false);
});
