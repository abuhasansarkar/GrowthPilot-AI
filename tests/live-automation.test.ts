import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { Request } from "express";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
// The settings of a real server, before any module reads them. Every email and
// every receiver is recorded here. Nothing leaves this computer.
const fixture = vi.hoisted(() => {
  const on = {
    APP_ENV: "production",
    DEMO_ENABLED: "false",
    LIVE_PUBLISH_ENABLED: "true",
    APP_URL: "https://app.growthpilot-fixture.com",
    FOLLOWUP_LIVE: "true",
    CRM_LIVE: "true",
  };
  for (const [k, v] of Object.entries(on)) vi.stubEnv(k, v);
  return { on, actor: "" };
});
vi.mock("../apps/api/identity", () => ({
  origin: "https://app.growthpilot-fixture.com",
  googleReady: false,
  visitor: () => "1",
  identityHandler: async () => undefined,
  principal: async (req: Request) => ({
    id: fixture.actor,
    email: fixture.actor + "@growthpilot-fixture.com",
    sessionId: "session",
    createdAt: new Date(),
    twoFactorEnabled: true,
    checkWrite: req.method !== "GET",
  }),
}));
import { AppInfo } from "../apps/api/app-info";
import { ClientPilot } from "../apps/api/client-pilot";
import { Crm } from "../apps/api/crm";
import { Followups } from "../apps/api/followups";
import { InboxApi } from "../apps/api/inbox";
import { FormLink, Insights, SiteEvents } from "../apps/api/insights";
import { redis } from "../apps/api/limits";
import { configure } from "../apps/api/setup";
import { WeeklyReports } from "../apps/api/weekly-reports";
import { claimTasks, processTask } from "../apps/worker/automation";
import { crmTask } from "../apps/worker/crm";
import { maintain } from "../apps/worker/maintain";
import { initial } from "../packages/contracts/followups";
import { db } from "../packages/db";
import { dailySignups } from "../packages/db/followups";
import type { Destination } from "../packages/providers/crm";
import { sign } from "../packages/providers/events";
import { features } from "../packages/providers/features";
import { EmailError, type Envelope } from "../packages/providers/mail";
@Module({
  controllers: [
    AppInfo,
    ClientPilot,
    Crm,
    Followups,
    FormLink,
    InboxApi,
    Insights,
    SiteEvents,
    WeeklyReports,
  ],
})
class LiveModule {}
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const owner = randomUUID(),
  editor = randomUUID(),
  rival = randomUUID(),
  other = randomUUID();
// Each test gets its own business, so no test waits for another one.
let w = "",
  app: NestExpressApplication;
const all = async (sql: string, values: unknown[] = []) =>
  (await admin.query(sql, values)).rows;
const one = async (sql: string, values: unknown[] = []) =>
  (await all(sql, values))[0];
async function business(id: string, payer: string) {
  const org = await one(
    "INSERT INTO organizations(payer) VALUES($1) ON CONFLICT (payer) DO UPDATE SET payer=excluded.payer RETURNING id",
    [payer],
  );
  await admin.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,E'Harbor\\nWash','UTC','en-US',now(),$2)",
    [id, org.id],
  );
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
    [id, payer],
  );
}
type Sent = { to: string; subject: string; text: string; as: Envelope };
const sent: Sent[] = [];
const mail = async (
  to: string,
  subject: string,
  text: string,
  as: Envelope = {},
) => {
  sent.push({ to, subject, text, as });
};
beforeAll(async () => {
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  vi.stubEnv("TOKEN_KEY", randomBytes(32).toString("base64"));
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Live',id||'@growthpilot-fixture.com',true,true FROM unnest($1::text[]) id`,
    [[owner, editor, rival]],
  );
  await business(other, rival);
  app = await NestFactory.create<NestExpressApplication>(LiveModule, {
    logger: false,
    rawBody: true,
  });
  configure(app);
  await app.init();
});
beforeEach(async () => {
  for (const [k, v] of Object.entries(fixture.on)) vi.stubEnv(k, v);
  sent.length = 0;
  fixture.actor = owner;
  w = randomUUID();
  await business(w, owner);
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'editor')",
    [w, editor],
  );
});
afterAll(async () => {
  await app.close();
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
  vi.unstubAllEnvs();
});
const api = () => request(app.getHttpServer());
const at = (path: string) => "/v1/workspaces/" + w + "/" + path;
const read = async (path: string) =>
  (await api().get(at(path)).expect(200)).body;
const sender = {
  replyTo: "quotes@harbor-wash-fixture.com",
  address: "12 Bay Street, Tampa, FL 33602",
};
const start = (over: object = {}) =>
  api()
    .post(at("followups"))
    .send({
      action: "save",
      revision: 0,
      active: true,
      steps: initial,
      sender,
      ...over,
    });
const person = () => randomUUID() + "@customer-fixture.com";
async function formAddress() {
  const { body } = await api()
    .post(at("insights/key"))
    .send({ replace: false });
  return new URL(body.form).pathname;
}
async function ask(email: string, over: object = {}) {
  return api()
    .post(await formAddress())
    .send({
      name: "Ana",
      followup_email: email,
      followup_consent: "yes",
      entry: randomUUID(),
      ...over,
    });
}
const contact = async (email: string) =>
  (await read("followups")).contacts.find(
    (c: { email: string }) => c.email === email,
  );
// Makes the next step due, so a test never waits for the clock.
async function work(send: typeof mail = mail, now = Date.now()) {
  await admin.query(
    "UPDATE automation_queue SET next_at=now(),lease_until=NULL WHERE workspace_id=$1 AND kind='followup'",
    [w],
  );
  const tasks = (await claimTasks(w)).filter((t) => t.kind === "followup");
  for (const task of tasks) await processTask(task, send as never, now);
  return tasks.length;
}
const pathOf = (text: string, action: string) => {
  const link = [...text.matchAll(/https:\/\/\S+/g)]
    .map(([url]) => new URL(url))
    .find((u) => u.hash.includes("action=" + action))!;
  expect(link.origin + link.pathname).toBe(
    "https://app.growthpilot-fixture.com/email-preferences",
  );
  return Object.fromEntries(new URLSearchParams(link.hash.slice(1)));
};
const agree = (text: string) =>
  api().post("/v1/email-choice").send(pathOf(text, "confirm"));
async function joined(steps = initial) {
  await start({ steps }).expect(201);
  const email = person();
  await ask(email);
  await work();
  await agree(sent[0]!.text).expect(201);
  return email;
}
it("offers each part only with its own switch and never offers a demo part", async () => {
  const demo = { APP_ENV: "local", DEMO_ENABLED: "true" };
  const none = { followups: false, crm: false, inbox: false, pilot: false };
  expect(features(demo)).toEqual({
    followups: true,
    crm: true,
    reports: true,
    inbox: true,
    pilot: true,
  });
  expect(features({ APP_ENV: "production" })).toEqual({
    ...none,
    reports: true,
  });
  expect(features({ APP_ENV: "production", CRM_LIVE: "true" })).toEqual({
    ...none,
    reports: true,
  });
  // A server never becomes a demo, and a demo never takes the live switches.
  expect(features({ ...demo, APP_ENV: "production" })).toEqual({
    ...none,
    reports: false,
  });
  const { body } = await api().get("/v1/app").expect(200);
  expect(body.features).toEqual({
    ...none,
    followups: true,
    crm: true,
    reports: true,
  });
  await api().get(at("inbox")).expect(404);
  await api().get(at("client-pilot")).expect(404);
  await api().post("/v1/crm-receiver").send({}).expect(404);
});
it("sends nothing before the business says who writes", async () => {
  expect(await read("followups")).toMatchObject({
    live: true,
    active: false,
    sender: null,
    contacts: [],
    next: null,
  });
  const refused = await start({ sender: undefined }).expect(400);
  expect(refused.body.message).toMatch(/postal address/);
  await start({ sender: { ...sender, replyTo: "a@example.test" } }).expect(400);
  await start({ sender: { ...sender, address: "Tampa\nFlorida, USA" } }).expect(
    400,
  );
  // Saving a draft is fine.
  await start({ sender: undefined, active: false }).expect(201);
  await start({ revision: 1 }).expect(201);
  expect(await read("followups")).toMatchObject({ active: true, sender });
  // Changing the words later keeps the sender.
  await start({ revision: 2, sender: undefined }).expect(201);
  expect((await read("followups")).sender).toEqual(sender);
});
it("follows one customer from the form to the unsubscribe button", async () => {
  await start().expect(201);
  const email = person();
  expect((await ask(email.toUpperCase())).body).toEqual({ status: "accepted" });
  const first = await contact(email);
  expect(first).toMatchObject({ status: "pending", confirmed: false });
  await work();
  expect(sent).toHaveLength(1);
  const [confirm] = sent;
  expect(confirm).toMatchObject({
    to: email,
    subject: "Confirm quote emails from Harbor Wash",
    as: { from: "Harbor Wash via GrowthPilot", replyTo: sender.replyTo },
  });
  expect(confirm!.text).toContain(sender.address);
  // Without an answer nothing else goes out.
  await work();
  expect(sent).toHaveLength(1);
  await agree(confirm!.text).expect(201);
  await work();
  expect(sent[1]).toMatchObject({ to: email, subject: initial[0]!.subject });
  expect(await contact(email)).toMatchObject({ status: "queued", sent: 1 });
  // Opening the address shows a page. Only a POST ends the emails.
  const button = new URL(sent[1]!.as.unsubscribe!);
  expect(button.protocol).toBe("https:");
  const page = await api().get(button.pathname).expect(303);
  expect(page.headers.location).toMatch(/\/email-preferences#.*unsubscribe/);
  expect((await contact(email)).status).toBe("queued");
  await api()
    .post(button.pathname.slice(0, -4) + "0000")
    .type("form")
    .send("List-Unsubscribe=One-Click")
    .expect(404);
  await api().post(button.pathname).expect(400);
  // RFC 8058 prefers multipart and allows the short form. A file is neither.
  await api()
    .post(button.pathname)
    .attach("List-Unsubscribe", Buffer.from("One-Click"), "a.txt")
    .expect(400);
  await api()
    .post(button.pathname)
    .field("List-Unsubscribe", "One-Click")
    .expect(200);
  expect((await contact(email)).status).toBe("unsubscribed");
  // A repeated request is no error.
  await api()
    .post(button.pathname)
    .type("form")
    .send("List-Unsubscribe=One-Click")
    .expect(200);
  expect((await contact(email)).status).toBe("unsubscribed");
  await work(mail, Date.now() + 86400001);
  expect(sent).toHaveLength(2);
  // The same person can send the form again, but gets no emails.
  expect((await ask(email)).body).toEqual({ status: "accepted" });
  await work();
  expect(sent).toHaveLength(2);
});
it("takes an address only together with its consent and counts every request", async () => {
  await start().expect(201);
  const blocked = person();
  await admin.query(
    "INSERT INTO sales_customers(id,workspace_id,segment,name,decision,email,blocked) VALUES(gen_random_uuid(),$1,'B2C','Ana','',$2,true)",
    [w, blocked],
  );
  for (const body of [
    { followup_consent: "no" },
    { followup_consent: undefined },
    { followup_email: "a@example.test" },
    { followup_email: "a@customer-fixture.com, b@customer-fixture.com" },
    { followup_email: { $ne: "" } },
    { followup_email: blocked },
  ])
    expect((await ask(person(), body)).body).toEqual({ status: "accepted" });
  expect((await read("followups")).contacts).toEqual([]);
  const count = await one(
    "SELECT count(*)::int n FROM conversion_events WHERE workspace_id=$1",
    [w],
  );
  expect(count.n).toBe(6);
  const email = person();
  // Form tools write the names of the fields in their own way.
  await api()
    .post(await formAddress())
    .type("form")
    .send({
      "Followup Email": email,
      "Followup-Consent": "on",
      other: "private-note",
    })
    .expect(200);
  expect(await contact(email)).toBeTruthy();
  expect(
    JSON.stringify(
      await all("SELECT * FROM followup_contacts WHERE workspace_id=$1", [w]),
    ),
  ).not.toContain("private-note");
});
it("accepts a signup in a signed event and refuses it without the signature", async () => {
  await start().expect(201);
  const { body: keys } = await api()
    .post(at("insights/key"))
    .send({ replace: false });
  const email = person();
  const send = (body: object, key = keys.key) => {
    const raw = JSON.stringify(body);
    return api()
      .post("/v1/events/" + w)
      .set("Content-Type", "application/json")
      .set("x-growthpilot-signature", sign(key, raw))
      .send(raw);
  };
  const event = {
    id: "form-" + randomUUID(),
    at: new Date().toISOString(),
    type: "form_success",
    consent: false,
  };
  const body = { event, signup: { email, optIn: true } };
  await send(body, "wrong").expect(401);
  expect((await send(body).expect(200)).body).toEqual({
    status: "accepted",
    enrollment: "pending",
  });
  expect((await send(body).expect(200)).body).toEqual({ status: "duplicate" });
  await send({ ...body, signup: { email, optIn: false } }).expect(400);
  await send({ ...body, event: { ...event, type: "click" } }).expect(400);
});
it("forgets an address that nobody confirmed and lets the person ask again", async () => {
  await start().expect(201);
  const email = person();
  await ask(email);
  await work();
  await work(mail, Date.now() + 86401000);
  const [row] = (await read("followups")).contacts;
  expect(row).toMatchObject({ status: "expired", sent: 0 });
  expect(row.email).toMatch(/^removed-.*@removed\.invalid$/);
  expect(
    JSON.stringify(
      await all("SELECT * FROM followup_contacts WHERE workspace_id=$1", [w]),
    ),
  ).not.toContain(email);
  await agree(sent[0]!.text).expect(409);
  await ask(email);
  expect((await contact(email)).status).toBe("pending");
});
it("repeats only what was certainly not accepted, five times at most", async () => {
  await start().expect(201);
  const fail = (code: "unreachable" | "refused", retryable: boolean) => {
    let tries = 0;
    const send = async () => {
      tries++;
      throw new EmailError(code, "No", retryable);
    };
    return { send, tries: () => tries };
  };
  const busy = fail("unreachable", true);
  await ask(person());
  const waits = [];
  for (let i = 0, now = Date.now(); i < 6; i++) {
    await work(busy.send, now);
    const due = Date.parse((await read("followups")).contacts[0].due);
    waits.push(Math.round((due - now) / 60000));
    now = Math.max(now, due);
  }
  expect(busy.tries()).toBe(5);
  expect(waits.slice(0, 4)).toEqual([1, 5, 30, 120]);
  expect((await read("followups")).contacts[0]).toMatchObject({
    status: "failed",
    email: expect.stringMatching(/^removed-/),
  });
  // An address that does not exist is not tried again.
  const wrong = fail("refused", false);
  await ask(person());
  await work(wrong.send);
  await work(wrong.send);
  expect(wrong.tries()).toBe(1);
  // A lost answer could mean that the email arrived.
  const lost = fail("unreachable", false),
    email = person();
  await ask(email);
  await work(lost.send);
  await work(lost.send);
  expect(lost.tries()).toBe(1);
  expect((await contact(email)).status).toBe("uncertain");
});
it("accepts a yes although the mail server never answered", async () => {
  await start().expect(201);
  const email = person();
  await ask(email);
  await work(async (...message) => {
    await mail(...message);
    throw new EmailError("unreachable", "No answer", false);
  });
  expect((await contact(email)).status).toBe("uncertain");
  await agree(sent[0]!.text).expect(201);
  expect(await contact(email)).toMatchObject({
    status: "queued",
    confirmed: true,
  });
  await work();
  expect(sent[1]).toMatchObject({ to: email, subject: initial[0]!.subject });
});
it("keeps no address without a yes for longer than a day", async () => {
  await start().expect(201);
  const lost = person(),
    stopped = person(),
    left = person(),
    agreed = person(),
    young = person();
  await ask(lost);
  await work(async (...message) => {
    await mail(...message);
    throw new EmailError("unreachable", "No answer", false);
  });
  for (const email of [stopped, left, agreed, young]) {
    await ask(email);
    await work();
  }
  const { id, revision } = await contact(stopped);
  await api()
    .post(at("followups"))
    .send({ action: "stop", id, revision })
    .expect(201);
  const text = (email: string) => sent.find((m) => m.to === email)!.text;
  await api()
    .post("/v1/email-choice")
    .send(pathOf(text(left), "unsubscribe"))
    .expect(201);
  await agree(text(agreed)).expect(201);
  await admin.query(
    "UPDATE followup_contacts SET requested_at=requested_at-interval '25 hours' WHERE workspace_id=$1 AND email<>$2",
    [w, young],
  );
  // Nobody has to switch the emails on for this.
  vi.stubEnv("FOLLOWUP_LIVE", "false");
  await maintain();
  vi.stubEnv("FOLLOWUP_LIVE", "true");
  const rows = await all(
    "SELECT email,status,history FROM followup_contacts WHERE workspace_id=$1",
    [w],
  );
  const kept = rows
    .map((r) => r.email)
    .filter((e) => !e.startsWith("removed-"));
  expect(kept.sort()).toEqual([left, agreed, young].sort());
  for (const email of [lost, stopped])
    expect(JSON.stringify(rows)).not.toContain(email);
  expect(
    rows
      .filter((r) => r.email.startsWith("removed-"))
      .map((r) => r.status)
      .sort(),
  ).toEqual(["expired", "stopped"]);
  await agree(text(lost)).expect(409);
  expect((await contact(young)).status).toBe("confirm");
});
it("removes a person on request and never writes to them again", async () => {
  const email = await joined();
  await admin.query(
    "INSERT INTO sales_customers(id,workspace_id,segment,name,decision,email) VALUES(gen_random_uuid(),$1,'B2C','Ana','',$2)",
    [w, email],
  );
  const { id, revision } = await contact(email);
  const erase = (over: object = {}) =>
    api()
      .post(at("followups"))
      .send({ action: "erase", id, revision, ...over });
  await erase({ revision: revision + 1 }).expect(409);
  await erase().expect(201);
  const rows = await all(
    "SELECT * FROM followup_contacts WHERE workspace_id=$1",
    [w],
  );
  expect(JSON.stringify(rows)).not.toContain(email);
  expect(await work()).toBe(0);
  const profile = await one(
    "SELECT blocked FROM sales_customers WHERE workspace_id=$1",
    [w],
  );
  expect(profile.blocked).toBe(true);
  // The profile still says no, so the form cannot bring the emails back.
  await ask(email);
  expect((await read("followups")).contacts).toHaveLength(1);
});
it("limits new signups a day and shows older people page by page", async () => {
  await start().expect(201);
  await admin.query(
    `WITH e AS (INSERT INTO conversion_events(workspace_id,source_event_id,type,digest,occurred_at,consent,simulated)
      SELECT $1,'old-'||n,'form_success','x',now(),false,false FROM generate_series(1,$2::int) n RETURNING source_event_id)
     INSERT INTO followup_contacts(workspace_id,source_event_id,email,actor,version,steps,status,requested_at)
      SELECT $1,source_event_id,source_event_id||'@customer-fixture.com',$3,1,$4,'confirm',now()-interval '1 hour' FROM e`,
    [w, dailySignups - 1, owner, JSON.stringify(initial)],
  );
  const last = person();
  await ask(last);
  expect(await contact(last)).toBeTruthy();
  const late = person();
  expect((await ask(late)).body).toEqual({ status: "accepted" });
  const first = await read("followups");
  expect(first.contacts).toHaveLength(100);
  const second = await read("followups?before=" + first.next);
  expect(second.contacts).toHaveLength(100);
  expect(second.next).toBeNull();
  const seen = [...first.contacts, ...second.contacts].map((c) => c.email);
  expect(new Set(seen).size).toBe(dailySignups);
  expect(seen).not.toContain(late);
  const found = await read("followups?find=OLD-150@");
  expect(found.contacts.map((c: { email: string }) => c.email)).toEqual([
    "old-150@customer-fixture.com",
  ]);
  await api()
    .get(at("followups?before=" + randomUUID()))
    .expect(404);
});
it("stays with the owner and pauses when the server switches it off", async () => {
  const email = await joined();
  for (const [actor, status] of [
    [editor, 403],
    [rival, 404],
  ] as const) {
    fixture.actor = actor;
    for (const path of ["followups", "crm", "weekly-reports"])
      await api().get(at(path)).expect(status);
    await start().expect(status);
  }
  fixture.actor = owner;
  vi.stubEnv("FOLLOWUP_LIVE", "false");
  await api().get(at("followups")).expect(404);
  await api().get(at("crm")).expect(404);
  await work();
  expect(sent).toHaveLength(1);
  // Nobody waits for a switch to leave.
  await api()
    .post("/v1/email-choice")
    .send(pathOf(sent[0]!.text, "unsubscribe"))
    .expect(201);
  vi.stubEnv("FOLLOWUP_LIVE", "true");
  expect((await contact(email)).status).toBe("unsubscribed");
  vi.stubEnv("OUTBOUND_PAUSED", "true");
  const next = person();
  await ask(next);
  await work();
  expect(sent).toHaveLength(1);
  vi.stubEnv("OUTBOUND_PAUSED", "false");
  await work();
  expect(sent).toHaveLength(2);
});
it("connects the receiver of a customer only after it accepted a test", async () => {
  const email = await joined();
  const act = (body: object) => api().post(at("crm")).send(body);
  const revision = async () => (await read("crm")).revision;
  expect(await read("crm")).toMatchObject({
    live: true,
    url: null,
    tested: false,
    destination: "",
  });
  await act({ action: "test", revision: 0 }).expect(400);
  for (const url of [
    "http://hooks.crm-fixture.com/in",
    "https://127.0.0.1/in",
    "https://[::1]/in",
    "https://localhost/in",
    "https://crm.internal/in",
    "https://user:pass@hooks.crm-fixture.com/in",
    "https://hooks.crm-fixture.com:8443/in",
    "nonsense",
  ])
    await act({ action: "connect", revision: 0, url }).expect(400);
  const url = "https://hooks.crm-fixture.com/in";
  await act({ action: "connect", revision: 0, url }).expect(201);
  await act({ action: "connect", revision: await revision(), url }).expect(409);
  const askKey = async (replace: boolean) =>
    (
      await api()
        .post(at("crm/key"))
        .send({ replace, revision: await revision() })
        .expect(201)
    ).body.key;
  const key = await askKey(false);
  expect(key).toMatch(/^[a-f0-9]{64}$/);
  expect(
    JSON.stringify(
      await all("SELECT * FROM crm_links WHERE workspace_id=$1", [w]),
    ),
  ).not.toContain(key);
  const got: { event: { type: string }; to: Destination }[] = [];
  const deliver = async (answer: "accepted" | "temporary" | "rejected") => {
    await admin.query(
      "UPDATE automation_queue SET next_at=now(),lease_until=NULL WHERE workspace_id=$1 AND kind='crm'",
      [w],
    );
    const tasks = (await claimTasks(w)).filter((t) => t.kind === "crm");
    for (const t of tasks)
      await crmTask(t, async (event, to) => {
        got.push({ event, to });
        return answer;
      });
    return tasks.length;
  };
  const enable = async () =>
    act({ action: "configure", active: true, revision: await revision() });
  expect((await enable()).status).toBe(409);
  await act({ action: "test", revision: await revision() }).expect(201);
  // The owner waits for a test, so it is not repeated in the background.
  await deliver("temporary");
  expect(await deliver("accepted")).toBe(0);
  expect((await read("crm")).events[0]).toMatchObject({ status: "failed" });
  await admin.query(
    "UPDATE crm_events SET created_at=now()-interval '11 seconds' WHERE workspace_id=$1",
    [w],
  );
  await admin.query(
    "UPDATE crm_links SET connected_at=now()-interval '1 minute' WHERE workspace_id=$1",
    [w],
  );
  await act({ action: "test", revision: await revision() }).expect(201);
  await deliver("accepted");
  expect(await read("crm")).toMatchObject({ tested: true, url });
  expect((await enable()).status).toBe(201);
  const { id, revision: version } = await contact(email);
  await api()
    .post(at("followups"))
    .send({ action: "stage", stage: "won", id, revision: version })
    .expect(201);
  await deliver("accepted");
  expect(got.at(-1)).toMatchObject({
    event: { type: "contact.upsert", email, stage: "won" },
    to: { url, key, live: true },
  });
  const fresh = await askKey(true);
  expect(fresh).not.toBe(key);
  // Another receiver starts again: own key, own test, no old updates.
  const moved = "https://hooks.other-crm-fixture.com/in";
  await act({
    action: "connect",
    revision: await revision(),
    url: moved,
  }).expect(201);
  const now = await read("crm");
  expect(now).toMatchObject({ url: moved, tested: false, active: false });
  expect(now.contacts.map((c: { email: string }) => c.email)).toEqual([email]);
  expect(await askKey(false)).not.toBe(fresh);
  await act({ action: "test", revision: await revision() }).expect(409);
  await admin.query(
    "UPDATE crm_events SET created_at=created_at-interval '1 minute' WHERE workspace_id=$1",
    [w],
  );
  await act({ action: "test", revision: await revision() }).expect(201);
  await deliver("accepted");
  expect((await enable()).status).toBe(201);
  await act({ action: "sync", id, revision: await revision() }).expect(201);
  await deliver("accepted");
  expect(got.at(-1)).toMatchObject({
    event: { type: "contact.upsert", email },
    to: { url: moved },
  });
  // Leaving reaches the receiver without the address, and may not get lost.
  await api()
    .post("/v1/email-choice")
    .send(pathOf(sent[0]!.text, "unsubscribe"))
    .expect(201);
  const back = { action: "connect", url, revision: await revision() };
  await act(back).expect(409);
  await deliver("accepted");
  expect(got.at(-1)!.event).toMatchObject({
    type: "contact.withdraw",
    contactId: id,
  });
  expect(got.at(-1)!.event).not.toHaveProperty("email");
  await act(back).expect(201);
});
it("writes weekly totals of real requests without follow-ups or a CRM", async () => {
  vi.stubEnv("FOLLOWUP_LIVE", "false");
  vi.stubEnv("CRM_LIVE", "false");
  await admin.query(
    "INSERT INTO conversion_events(workspace_id,source_event_id,type,digest,occurred_at,consent,simulated) VALUES($1,'real','form_success','x',now(),false,false),($1,'demo','form_success','x',now(),false,true)",
    [w],
  );
  const weekday = new Date(Date.now() + 86400000).getUTCDay();
  await api()
    .post(at("weekly-reports"))
    .send({ active: true, revision: 0, weekday, clock: "09:00" })
    .expect(201);
  const view = await read("weekly-reports");
  const counts = { quotes: 1, confirmations: 0, withdrawals: 0, updates: 0 };
  const due = Date.parse(view.next);
  await admin.query(
    "UPDATE automation_queue SET next_at=now() WHERE workspace_id=$1 AND kind='report'",
    [w],
  );
  const [task] = (await claimTasks(w)).filter((t) => t.kind === "report");
  await processTask(task!, mail as never, due);
  const { history } = await read("weekly-reports");
  expect(history).toHaveLength(1);
  expect(history[0].counts).toEqual(counts);
  expect(sent).toHaveLength(0);
});
