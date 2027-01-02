import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Pool } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { Insights } from "../apps/api/insights";
import { Leads, QuoteForm } from "../apps/api/leads";
import { redis } from "../apps/api/limits";
import { Reputation } from "../apps/api/reputation";
import { Sales } from "../apps/api/sales";
import { Tools } from "../apps/api/tools";
import { processTask, type Task } from "../apps/worker/automation";
import type { Desk, PublicForm, Submission } from "../packages/contracts/leads";
import { growthArchive } from "../packages/contracts/growth-archive";
import { firstMessage } from "../packages/contracts/reputation";
import { db, transaction } from "../packages/db";
import { readGrowth } from "../packages/db/growth-archive";
import { cleanRequests, openToken } from "../packages/db/leads";
import { documented } from "./documented";
import { publishedPosts, website } from "./helpers";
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
  hour = 3600000,
  today = new Date().toISOString().slice(0, 10);
const people = ["owner", "editor", "viewer", "rival"] as const;
const user = Object.fromEntries(people.map((p) => [p, randomUUID()])) as Record<
  (typeof people)[number],
  string
>;
const wid = randomUUID(),
  foreign = randomUUID();
const as = <T>(who: (typeof people)[number], run: () => T) => {
  fixture.actor = user[who];
  return run();
};
const forms = documented(new QuoteForm()),
  leads = documented(new Leads()),
  sales = documented(new Sales()),
  tools = documented(new Tools()),
  reviews = documented(new Reputation());
const code = (e: { status?: number }) => e.status ?? e;
let links: string[];
let key: string;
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
  ] as const) {
    const org = (
      await admin.query(
        "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
        [payer],
      )
    ).rows[0].id;
    await admin.query(
      "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id,cta,service) VALUES($1,$2,'UTC','en-US',now(),$3,'/quote','Roof repair')",
      [id, id === wid ? "Harbor Roofing" : "Rival", org],
    );
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
      [id, payer],
    );
  }
  for (const role of ["editor", "viewer"] as const)
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3)",
      [wid, user[role], role],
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
beforeEach(() => {
  // Every test is another visitor, so the limits stay apart.
  fixture.ip = randomUUID();
});
const view = (state = "new", more = {}) =>
  as("owner", () => leads.read(req, wid, { state, ...more }));
const write = (input: object) =>
  as("owner", () => leads.write(req, wid, input)) as Promise<Desk>;
const pass = (address = key, seconds = 30) =>
  openToken(process.env.SESSION_SECRET!, address, Date.now() - seconds * 1000);
const sheet = (part: Partial<Submission> = {}): Submission => ({
  token: pass(),
  name: "Dana Reed",
  email: null,
  phone: "(555) 010-2030",
  service: "Roof repair",
  area: "78701",
  message: "Leak over the porch " + randomUUID(),
  heard: "google",
  photo: null,
  company_site: "",
  utm: null,
  ...part,
});
const send = (part: Partial<Submission> = {}, address = key) =>
  forms.send(req, address, sheet(part));
const latest = async (state = "new") =>
  (await view(state)).items.at(state === "new" ? -1 : 0)!;
const notices = async (kind: string) =>
  (
    await admin.query(
      "SELECT user_id,title FROM notices WHERE workspace_id=$1 AND kind=$2 ORDER BY created_at",
      [wid, kind],
    )
  ).rows as { user_id: string; title: string }[];
// Takes the lease like the worker does.
async function task(kind: Task["kind"], subject: string) {
  const token = randomUUID();
  const { rows } = await admin.query(
    "UPDATE automation_queue SET lease_token=$4,lease_until=now()+interval '1 minute' WHERE workspace_id=$1 AND kind=$2 AND subject=$3 RETURNING id,next_at",
    [wid, kind, subject, token],
  );
  return rows[0]
    ? {
        task: { id: rows[0].id, workspace: wid, kind, subject, token } as Task,
        at: (rows[0].next_at as Date).getTime(),
      }
    : null;
}
it("opens a form with an address that nobody can guess", async () => {
  const before = await view();
  expect(before.form).toMatchObject({ active: false, revision: 0, url: null });
  expect(before.form.setup.services).toEqual(["Roof repair", "Something else"]);
  const saved = await write({
    action: "form",
    revision: 0,
    active: true,
    setup: { ...before.form.setup, call: "(555) 010-9999" },
  });
  expect(saved.form).toMatchObject({ active: true, revision: 1 });
  key = saved.form.url!.split("/").at(-1)!;
  expect(key).toMatch(/^[A-Za-z0-9_-]{22}$/);
  // A second screen with old data cannot overwrite it.
  expect(
    await write({
      action: "form",
      revision: 0,
      active: false,
      setup: before.form.setup,
    }).catch(code),
  ).toBe(409);
  const shown: PublicForm = await forms.read(key);
  expect(shown).toMatchObject({ business: "Harbor Roofing", locale: "en-US" });
  expect(JSON.stringify(shown)).not.toContain(wid);
});
it("answers the same for an unknown, a malformed and a closed form", async () => {
  for (const address of ["a".repeat(22), "x", "'; --", wid])
    expect(await forms.read(address).catch(code)).toBe(404);
  expect(await send({}, "b".repeat(22)).catch(code)).toBe(404);
});
it("keeps a request, tells only the owner and names no person", async () => {
  const link = (
    await admin.query(
      "SELECT code,utm_source,utm_medium,utm_campaign,title FROM tracking_links WHERE id=$1",
      [links[0]],
    )
  ).rows[0];
  expect(
    await send({
      utm: {
        source: link.utm_source,
        medium: link.utm_medium,
        campaign: link.utm_campaign,
        content: link.code,
      },
    }),
  ).toEqual({ status: "received" });
  const desk = await view();
  expect(desk.counts).toMatchObject({ new: 1, spam: 0 });
  expect(desk.items[0]).toMatchObject({
    name: "Dana Reed",
    phone: "(555) 010-2030",
    heard: "google",
    post: { title: link.title },
    photo: false,
    answered: null,
  });
  const told = await notices("lead");
  expect(told).toEqual([{ user_id: user.owner, title: "Roof repair, 78701" }]);
  // Insights counts it for the post, without what the person wrote.
  const events = (
    await admin.query(
      "SELECT type,link_id,consent,simulated,to_jsonb(e)::text AS all FROM conversion_events e WHERE workspace_id=$1",
      [wid],
    )
  ).rows;
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    type: "form_success",
    link_id: links[0],
    consent: true,
    simulated: false,
  });
  expect(events[0].all).not.toContain("Dana");
  const insights = await as("owner", () =>
    documented(new Insights()).read(req, wid, {
      from: today,
      to: today,
    }),
  );
  expect(JSON.stringify(insights)).toContain(link.title);
  expect(JSON.stringify(insights)).not.toContain("Dana");
  expect((await as("owner", () => tools.overview(req, wid))).waiting).toBe(1);
  expect((await as("editor", () => tools.overview(req, wid))).waiting).toBe(
    null,
  );
});
it("counts a pressed twice button once", async () => {
  const same = sheet();
  const before = (await view()).counts.new;
  await Promise.all([
    forms.send(req, key, same),
    forms.send(req, key, { ...same, token: pass() }),
  ]);
  await forms.send(req, key, same);
  expect((await view()).counts.new).toBe(before + 1);
});
it("puts junk aside without waking the owner", async () => {
  const told = (await notices("lead")).length;
  for (const part of [
    { company_site: "https://seo.test" },
    { token: pass(key, 0) },
    { message: "http://a.test http://b.test http://c.test" },
  ])
    expect(await send(part)).toEqual({ status: "received" });
  const spam = await view("spam");
  expect(spam.counts.spam).toBe(3);
  expect((await notices("lead")).length).toBe(told);
  expect(await task("lead", spam.items[0]!.id)).toBeNull();
  // A person who was mistaken for a program gets back in line.
  const lead = spam.items[0]!;
  const saved = await write({
    action: "move",
    id: lead.id,
    revision: lead.revision,
    state: "new",
    value: null,
  });
  expect(saved.items[0]!.state).toBe("new");
  expect(await task("lead", lead.id)).not.toBeNull();
  await write({
    action: "move",
    id: lead.id,
    revision: lead.revision + 1,
    state: "spam",
    value: null,
  });
});
it("refuses an old, a foreign and a forged pass", async () => {
  for (const token of [
    "",
    "x.y",
    pass("c".repeat(22)),
    pass(key, 25 * 3600),
    pass(key, -3600),
    Date.now() + "." + "a".repeat(43),
  ])
    expect(
      await send({ token }).catch((e) => [e.status, e.response.code]),
      token,
    ).toEqual([409, "stale_form"]);
});
it("removes the place from a picture and shows it only to the owner", async () => {
  const photo = await sharp({
    create: { width: 2400, height: 1200, channels: 3, background: "#456" },
  })
    .withExif({
      IFD0: { Copyright: "secret" },
      IFD3: { GPSLatitude: "51/1 30/1 0/1", GPSLatitudeRef: "N" },
    })
    .jpeg()
    .toBuffer();
  expect((await sharp(photo).metadata()).exif).toBeDefined();
  await send({ photo: photo.toString("base64") });
  const lead = await latest();
  expect(lead.photo).toBe(true);
  const read = (who: (typeof people)[number], w = wid) =>
    new Promise<Buffer>((done, refuse) => {
      const res = { type: () => res, send: done };
      as(who, () => leads.photo(req, w, lead.id, res as never)).catch(refuse);
    });
  const meta = await sharp(await read("owner")).metadata();
  expect(meta).toMatchObject({ format: "jpeg", width: 1400, height: 700 });
  expect(meta.exif).toBeUndefined();
  expect(await read("editor").catch(code)).toBe(403);
  // A stranger does not even learn that the workspace exists.
  expect(await read("rival").catch(code)).toBe(404);
  expect(await read("rival", foreign).catch(code)).toBe(404);
  const before = (await view()).counts.new;
  for (const bad of [
    Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"),
    Buffer.from("hello"),
  ])
    expect(
      await send({ photo: bad.toString("base64") }).catch((e) => [
        e.status,
        e.response.field,
      ]),
    ).toEqual([400, "photo"]);
  expect((await view()).counts.new).toBe(before);
});
it("keeps names and numbers away from everybody else", async () => {
  for (const [who, status] of [
    ["editor", 403],
    ["viewer", 403],
    ["rival", 404],
  ] as const) {
    expect(await as(who, () => leads.read(req, wid, {})).catch(code), who).toBe(
      status,
    );
    expect(
      await as(who, () =>
        leads.write(req, wid, { action: "replace", revision: 1 }),
      ).catch(code),
      who,
    ).toBe(status);
  }
  const lead = await latest();
  const theirs = await as("rival", () => leads.read(req, foreign, {}));
  expect(theirs.items).toEqual([]);
  expect(
    await as("rival", () =>
      leads.write(req, foreign, {
        action: "erase",
        id: lead.id,
        revision: lead.revision,
      }),
    ).catch(code),
  ).toBe(404);
  // The database refuses too, even if a route forgot to ask.
  for (const person of [user.editor, user.viewer, user.rival])
    for (const table of ["quote_requests", "quote_forms", "quote_photos"])
      expect(
        await transaction(
          person,
          wid,
          (tx) =>
            tx.$queryRawUnsafe(`SELECT 1 FROM ${table}`) as Promise<unknown[]>,
        ),
      ).toEqual([]);
});
it("follows a request to the won job and counts the answer time once", async () => {
  await send();
  const lead = await latest();
  const move = (state: string, revision: number, value: number | null = null) =>
    write({ action: "move", id: lead.id, revision, state, value });
  const answered = (await move("answered", lead.revision)).items[0]!;
  expect(answered).toMatchObject({ state: "answered", revision: 2 });
  expect(await task("lead", lead.id)).toBeNull();
  expect(await move("lost", 1).catch(code)).toBe(409);
  expect(await move("answered", 2).catch(code)).toBe(409);
  expect(await move("lost", 2, 500).catch(code)).toBe(400);
  const won = (await move("won", 2, 45000)).items[0]!;
  expect(won).toMatchObject({ state: "won", value: 45000 });
  expect(won.answered).toBe(answered.answered);
  expect((await move("won", 3, 52050)).items[0]!.value).toBe(52050);
  const back = (await move("answered", 4)).items[0]!;
  expect(back).toMatchObject({ value: null, answered: answered.answered });
  // Back to waiting means that nobody answered yet, so it reminds again.
  expect((await move("new", 5)).items[0]!.answered).toBeNull();
  expect(await task("lead", lead.id)).not.toBeNull();
  expect((await move("won", 6)).items[0]!.answered).not.toBeNull();
  // A wrong click right after the request came in can be undone as well.
  expect((await move("new", 7)).items[0]).toMatchObject({
    state: "new",
    value: null,
    answered: null,
  });
  expect(await task("lead", lead.id)).not.toBeNull();
  await move("lost", 8);
  expect((await move("new", 9)).items[0]!.state).toBe("new");
  await move("spam", 10);
  expect(await move("won", 11).catch(code)).toBe(409);
  await move("new", 11);
  await move("won", 12);
  expect((await view()).typicalMinutes).toBe(0);
});
it("adds the person to Sales CRM once, with the number", async () => {
  await send({ name: "Lee Park", email: "lee@example.test" });
  const lead = await latest();
  const added = await write({
    action: "customer",
    id: lead.id,
    revision: 1,
    segment: "B2C",
  });
  const customer = added.items[0]!.customer!;
  expect(
    await write({
      action: "customer",
      id: lead.id,
      revision: 2,
      segment: "B2C",
    }).catch(code),
  ).toBe(409);
  // The same address asks again, this time with another number.
  await send({ email: "lee@example.test", phone: "+1 555 010 4444" });
  const again = await latest();
  const joined = await write({
    action: "customer",
    id: again.id,
    revision: 1,
    segment: "B2C",
  });
  expect(joined.items[0]!.customer).toBe(customer);
  const book = await as("owner", () => sales.get(req, wid));
  const saved = book.customers.filter((c) => c.email === "lee@example.test");
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    id: customer,
    name: "Lee Park",
    phone: "(555) 010-2030",
    blocked: false,
  });
  // An older phone app does not know the number and must not remove it.
  const profile = {
    name: "Lee Park",
    decision: "",
    email: "lee@example.test",
    due: null,
    blocked: false,
  };
  const edit = (revision: number, part = {}) =>
    as("owner", () =>
      sales.post(req, wid, {
        action: "edit",
        id: customer,
        revision,
        ...profile,
        ...part,
      }),
    );
  const number = async () =>
    (await as("owner", () => sales.get(req, wid))).customers.find(
      (c) => c.id === customer,
    )!;
  await edit(1);
  expect((await number()).phone).toBe("(555) 010-2030");
  await edit(2, { phone: "555-0100" });
  expect((await number()).phone).toBe("555-0100");
  // Removing the customer also removes what the requests said about them.
  await as("owner", () =>
    sales.post(req, wid, { action: "erase", id: customer, revision: 3 }),
  );
  expect(await number()).toMatchObject({ phone: null, email: null });
  const left = (
    await admin.query(
      "SELECT name,email,phone,message,erased FROM quote_requests WHERE customer=$1",
      [customer],
    )
  ).rows;
  expect(left).toHaveLength(2);
  for (const row of left)
    expect(row).toEqual({
      name: "Removed",
      email: null,
      phone: null,
      message: "",
      erased: true,
    });
});
it("does not contact a person who opted out", async () => {
  const email = randomUUID() + "@example.test";
  await admin.query(
    "INSERT INTO sales_customers(id,workspace_id,segment,name,decision,email,blocked) VALUES(gen_random_uuid(),$1,'B2B','Old','Old',$2,true)",
    [wid, email],
  );
  await send({ email });
  const lead = await latest();
  const { items } = await write({
    action: "customer",
    id: lead.id,
    revision: 1,
    segment: "B2C",
  });
  const { rows } = await admin.query(
    "SELECT blocked FROM sales_customers WHERE id=$1",
    [items[0]!.customer],
  );
  expect(rows[0].blocked).toBe(true);
});
it("erases one request with its picture", async () => {
  const photo = await sharp({
    create: { width: 20, height: 20, channels: 3, background: "#fff" },
  })
    .png()
    .toBuffer();
  await send({ photo: photo.toString("base64") });
  const lead = await latest();
  const { items, counts } = await write({
    action: "erase",
    id: lead.id,
    revision: 1,
  });
  expect(items[0]).toMatchObject({
    name: "Removed",
    phone: null,
    photo: false,
    erased: true,
  });
  expect(counts.new).toBeGreaterThan(0);
  expect(
    await write({
      action: "customer",
      id: lead.id,
      revision: 2,
      segment: "B2C",
    }).catch(code),
  ).toBe(409);
});
it("reminds after an hour, a day and three days, then stops", async () => {
  await send({ service: "Gutters", area: "" });
  const lead = await latest(),
    start = Date.parse(lead.received);
  const run = async (after: number) => {
    const t = await task("lead", lead.id);
    if (!t) return null;
    await processTask(t.task, undefined, start + after);
    return t.at - start;
  };
  const told = async () =>
    (await notices("lead_waiting"))
      .filter((n) => n.title.startsWith("Gutters"))
      .map((n) => n.title);
  // Too early: nothing is said and the task waits.
  expect(await run(hour / 2)).toBe(hour);
  expect(await told()).toEqual([]);
  expect(await run(hour)).toBe(hour);
  expect(await told()).toEqual(["Gutters, for 1 hour"]);
  expect(await run(24 * hour)).toBe(24 * hour);
  expect(await run(72 * hour)).toBe(72 * hour);
  expect(await told()).toEqual([
    "Gutters, for 1 hour",
    "Gutters, for 1 day",
    "Gutters, for 3 days",
  ]);
  expect(await run(100 * hour)).toBeNull();
});
it("tells once after a pause of the worker, and never for an answered one", async () => {
  await send({ service: "Chimney", area: "" });
  const lead = await latest(),
    start = Date.parse(lead.received);
  const first = (await task("lead", lead.id))!;
  await processTask(first.task, undefined, start + 30 * hour);
  expect(
    (await notices("lead_waiting"))
      .filter((n) => n.title.startsWith("Chimney"))
      .map((n) => n.title),
  ).toEqual(["Chimney, for 1 day"]);
  expect((await task("lead", lead.id))!.at).toBe(start + 72 * hour);
  // Answered in the meantime, while an old task is still around.
  await admin.query("UPDATE quote_requests SET state='lost' WHERE id=$1", [
    lead.id,
  ]);
  const late = (await task("lead", lead.id))!;
  await processTask(late.task, undefined, start + 80 * hour);
  expect(
    (await notices("lead_waiting")).filter((n) =>
      n.title.startsWith("Chimney"),
    ),
  ).toHaveLength(1);
  expect(await task("lead", lead.id)).toBeNull();
});
it("mails a request at once, even to someone who reads one email a day", async () => {
  const prefer = (mode: string, quiet: [string, string]) =>
    admin.query(
      "INSERT INTO notification_preferences(workspace_id,user_id,mode,digest,quiet_start,quiet_end,timezone) VALUES($1,$2,$3,'09:00',$4,$5,'UTC') ON CONFLICT(workspace_id,user_id) DO UPDATE SET mode=$3,quiet_start=$4,quiet_end=$5",
      [wid, user.owner, mode, ...quiet],
    );
  const sent: { to: string; text: string; subject: string }[] = [];
  const mail = (async (to: string, subject: string, text: string) => {
    sent.push({ to, subject, text });
  }) as never;
  const unread = async (at: number) => {
    await admin.query("DELETE FROM notices WHERE workspace_id=$1", [wid]);
    await admin.query(
      "INSERT INTO notices(workspace_id,user_id,kind,title) VALUES($1,$2,'approved','A post')",
      [wid, user.owner],
    );
    await send({ service: "Skylight", area: "" });
    await admin.query(
      "UPDATE notices SET created_at=$2 WHERE workspace_id=$1",
      [wid, new Date(at)],
    );
  };
  const now = Date.parse("2030-05-06T14:00:00Z");
  await prefer("daily", ["22:00", "07:00"]);
  await unread(now);
  await processTask((await task("notify", user.owner))!.task, mail, now);
  expect(sent).toHaveLength(1);
  const body = JSON.stringify(sent[0]);
  expect(body).toContain("Skylight");
  expect(body).toContain("/workspace/leads/" + wid);
  expect(body).not.toContain("A post");
  expect(body).not.toContain("Dana");
  expect(body).not.toContain("010-2030");
  // The rest still waits for the daily email.
  await processTask((await task("notify", user.owner))!.task, mail, now);
  expect((await task("notify", user.owner))!.at).toBe(
    Date.parse("2030-05-07T09:00:00Z"),
  );
  expect(
    (
      await admin.query(
        "SELECT kind FROM notices WHERE workspace_id=$1 AND emailed_at IS NULL",
        [wid],
      )
    ).rows,
  ).toEqual([{ kind: "approved" }]);
  // Nothing leaves in the quiet hours. It goes out when they end.
  sent.length = 0;
  const night = Date.parse("2030-05-06T23:30:00Z");
  await unread(night);
  await processTask((await task("notify", user.owner))!.task, mail, night);
  expect(sent).toEqual([]);
  expect((await task("notify", user.owner))!.at).toBe(
    Date.parse("2030-05-07T07:00:00Z"),
  );
  // Somebody who turned email off gets none.
  await prefer("off", ["22:00", "07:00"]);
  await unread(now);
  await processTask((await task("notify", user.owner))!.task, mail, now);
  expect(sent).toEqual([]);
});
it("asks every customer once for a review, and reminds once", async () => {
  const read = () => as("owner", () => reviews.read(req, wid));
  const save = (input: object) =>
    as("owner", () => reviews.write(req, wid, input));
  const link = "https://g.page/r/CQharbor/review";
  const won = async (part: Partial<Submission>) => {
    await send(part);
    const lead = await latest();
    await write({
      action: "move",
      id: lead.id,
      revision: 1,
      state: "won",
      value: null,
    });
    return lead.id;
  };
  const named = async (name: string) =>
    (await read()).people.filter((p) => p.name === name);
  const phone = "(555) 010-7000";
  // The same person with two jobs, written differently.
  const older = await won({ name: "Ana Ruiz", phone, service: "Porch" });
  const newer = await won({
    name: "Ana Ruiz",
    phone: "+1 555 010 7000",
    service: "Chimney cap",
  });
  const ana = await named("Ana Ruiz");
  expect(ana).toHaveLength(1);
  expect(ana[0]).toMatchObject({ request: newer, ask: null });
  // The notice waits three days, and says nothing before there is a link.
  const first = (await task("ask", newer))!;
  expect(first.at).toBeGreaterThan(Date.now() + 71 * hour);
  await processTask(first.task);
  expect(await notices("ask")).toEqual([]);
  const ask = { action: "ask", request: newer, customer: null, refused: false };
  expect(await save(ask).catch(code)).toBe(409);
  for (const wrong of [
    { link: "https://evil.test/review" },
    { message: "Get a discount for a review {link}" },
  ])
    expect(
      await save({
        action: "setup",
        revision: 0,
        link,
        message: firstMessage,
        ...wrong,
      }).catch(code),
    ).toBe(400);
  await save({ action: "setup", revision: 0, link, message: firstMessage });
  expect(
    await save({
      action: "setup",
      revision: 0,
      link,
      message: firstMessage,
    }).catch(code),
  ).toBe(409);
  await processTask((await task("ask", older))!.task);
  // The list shows the newer job of this person, so the older one is silent.
  expect(await notices("ask")).toEqual([]);
  const other = await won({
    name: "Ben Ode",
    phone: "555-010-7111",
    service: "Siding",
    area: "",
  });
  await processTask((await task("ask", other))!.task);
  expect(await notices("ask")).toEqual([
    { user_id: user.owner, title: "Siding" },
  ]);
  const asked = await save(ask);
  expect(asked.asked).toBe(1);
  const mine = asked.people.find((p) => p.request === newer)!.ask!;
  expect(mine).toMatchObject({ state: "asked", reminded: null });
  expect(await save(ask).catch(code)).toBe(409);
  const remind = { action: "remind", id: mine.id, revision: mine.revision };
  expect(await save(remind).catch(code)).toBe(409);
  await admin.query(
    "UPDATE review_asks SET asked_at=now()-interval '7 days' WHERE id=$1",
    [mine.id],
  );
  await save(remind);
  expect((await named("Ana Ruiz"))[0]!.ask!.state).toBe("reminded");
  expect(await save({ ...remind, revision: 2 }).catch(code)).toBe(409);
  await save({ action: "undo", id: mine.id, revision: 2 });
  expect((await named("Ana Ruiz"))[0]!.ask!.state).toBe("asked");
  await save({ action: "undo", id: mine.id, revision: 3 });
  expect((await named("Ana Ruiz"))[0]!.ask).toBeNull();
  // A refusal is not counted as a question.
  await save({ ...ask, refused: true });
  expect((await read()).asked).toBe(0);
  // Somebody who opted out is not in the list, and nobody else may read it.
  const email = randomUUID() + "@example.test";
  await admin.query(
    "INSERT INTO sales_customers(id,workspace_id,segment,name,decision,email,blocked) VALUES(gen_random_uuid(),$1,'B2C','Out','',$2,true)",
    [wid, email],
  );
  await won({ name: "Opted Out", email, phone: null });
  expect(await named("Opted Out")).toEqual([]);
  for (const [who, status] of [
    ["editor", 403],
    ["rival", 404],
  ] as const)
    expect(await as(who, () => reviews.read(req, wid)).catch(code), who).toBe(
      status,
    );
  for (const person of [user.editor, user.rival])
    for (const table of ["review_asks", "review_setup"])
      expect(
        await transaction(
          person,
          wid,
          (tx) =>
            tx.$queryRawUnsafe(`SELECT 1 FROM ${table}`) as Promise<unknown[]>,
        ),
      ).toEqual([]);
  // A job that turns out to be lost leaves the list, together with its notice.
  const gone = await won({ name: "Cy Lost", phone: "555-010-7222" });
  await write({
    action: "move",
    id: gone,
    revision: 2,
    state: "lost",
    value: null,
  });
  expect(await named("Cy Lost")).toEqual([]);
  expect(await task("ask", gone)).toBeNull();
});
it("takes finished sales into the review list", async () => {
  const id = randomUUID();
  const post = (input: object) =>
    as("owner", () => sales.post(req, wid, input));
  await post({
    action: "create",
    id,
    segment: "B2C",
    name: "Kim Sale",
    decision: "",
    email: null,
    phone: "555-010-7333",
    due: null,
    blocked: false,
  });
  const people = async () =>
    (await as("owner", () => reviews.read(req, wid))).people.filter(
      (p) => p.customer === id,
    );
  expect(await people()).toEqual([]);
  await admin.query(
    "INSERT INTO sales_deals(workspace_id,customer,ref,title,value,history) VALUES($1,$2,'K1','New gutters',5000,$3)",
    [
      wid,
      id,
      JSON.stringify([
        { stage: "Ordered", day: today, reason: null },
        { stage: "Fulfilled", day: today, reason: null },
      ]),
    ],
  );
  const [kim] = await people();
  expect(kim).toMatchObject({ job: "New gutters", request: null });
  await as("owner", () =>
    reviews.write(req, wid, {
      action: "ask",
      request: null,
      customer: id,
      refused: false,
    }),
  );
  expect((await people())[0]!.ask!.state).toBe("asked");
});
it("limits one visitor without closing the form for others", async () => {
  const results = [];
  for (let i = 0; i < 22; i++)
    results.push(
      await send({ message: "Number " + i }).then(
        () => 200,
        (e) => e.status,
      ),
    );
  expect(results.filter((s) => s === 429)).toHaveLength(2);
  fixture.ip = randomUUID();
  expect(await send()).toEqual({ status: "received" });
});
it("lists the longest wait first and reads page by page", async () => {
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await view("new", cursor ? { cursor } : {});
    seen.push(...page.items.map((l) => l.received));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  expect(seen).toHaveLength((await view()).counts.new);
  expect(seen).toEqual([...seen].sort());
  expect(await view("new", { cursor: "x" }).catch(code)).toBe(400);
});
it("finds a request by any part of it and gives the owner a list", async () => {
  await send({
    name: "Marta Søgaard",
    phone: "+1 (813) 555-0177",
    service: "Bay window",
    area: "",
    message: "100% of the frame leaks",
  });
  const found = async (find: string) => {
    const page = await view("new", { find });
    expect(page.counts.new).toBe(page.items.length);
    return page.items.map((l) => l.service);
  };
  for (const find of [
    "marta",
    "BAY WIN",
    "frame leaks",
    "8135550177",
    "813-555",
  ])
    expect(await found(find), find).toEqual(["Bay window"]);
  // A percent sign is a letter here, not a wildcard.
  expect(await found("100%")).toEqual(["Bay window"]);
  expect(await found("5%5")).toEqual([]);
  expect(await found("nobody at all")).toEqual([]);
  const list = await as("owner", () => leads.export(req, wid));
  expect(list.split("\r\n")[1]).toMatch(
    /^\d{4}-\d\d-\d\d \d\d:\d\d,Marta Søgaard,'\+1 \(813\) 555-0177,/,
  );
  expect(list).not.toContain(",Spam,");
  for (const who of ["editor", "viewer", "rival"] as const)
    expect([403, 404], who).toContain(
      await as(who, () => leads.export(req, wid)).catch(code),
    );
});
it("exports requests and forgets them in time", async () => {
  const archive = growthArchive.parse(
    await transaction(user.owner, wid, (tx) => readGrowth(tx, wid)),
  );
  expect(archive.tables.quote_requests.length).toBeGreaterThan(5);
  const age = (name: string, days: number) =>
    admin.query(
      "UPDATE quote_requests SET received_at=now()-make_interval(days=>$3) WHERE workspace_id=$1 AND service=$2",
      [wid, name, days],
    );
  await send({ service: "Old", area: "" });
  await send({ service: "Recent", area: "" });
  await send({ service: "Junk", area: "", company_site: "x" });
  await age("Old", 366);
  await age("Recent", 360);
  await age("Junk", 31);
  expect(await cleanRequests()).toBeGreaterThanOrEqual(2);
  const { rows } = await admin.query(
    "SELECT service,name,phone,erased FROM quote_requests WHERE workspace_id=$1 AND service IN ('Old','Recent','Junk') ORDER BY service",
    [wid],
  );
  expect(rows).toEqual([
    { service: "Old", name: "Removed", phone: null, erased: true },
    {
      service: "Recent",
      name: "Dana Reed",
      phone: "(555) 010-2030",
      erased: false,
    },
  ]);
});
it("closes the form and replaces its address", async () => {
  const { form } = await view();
  const replaced = await write({ action: "replace", revision: form.revision });
  const fresh = replaced.form.url!.split("/").at(-1)!;
  expect(fresh).not.toBe(key);
  expect(await forms.read(key).catch(code)).toBe(404);
  expect(await send().catch(code)).toBe(404);
  const closed = await write({
    action: "form",
    revision: replaced.form.revision,
    active: false,
    setup: form.setup,
  });
  expect(closed.form.active).toBe(false);
  expect(await forms.read(fresh).catch(code)).toBe(404);
});
