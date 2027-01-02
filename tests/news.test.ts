import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";
import { CustomerMail } from "../apps/api/customer-mail";
import { Leads, QuoteForm } from "../apps/api/leads";
import { redis } from "../apps/api/limits";
import { StopEmails } from "../apps/api/stop-emails";
import { processTask } from "../apps/worker/automation";
import { expo } from "../apps/worker/push";
import type { EmailInput } from "../packages/contracts/email";
import { db, transaction } from "../packages/db";
import {
  EmailError,
  sendMail,
  type Envelope,
} from "../packages/providers/mail";
import { documented } from "./documented";
const fixture = vi.hoisted(() => ({ actor: "" }));
vi.mock("../apps/api/identity", () => ({
  origin: "http://127.0.0.1:3000",
  visitor: () => "news",
  principal: async () => ({
    id: fixture.actor,
    name: "Olive Owner",
    email: fixture.actor + "@example.test",
    createdAt: new Date(),
    twoFactorEnabled: true,
    checkWrite: true,
  }),
}));
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const owner = randomUUID(),
  editor = randomUUID(),
  rival = randomUUID(),
  wid = randomUUID(),
  foreign = randomUUID(),
  req = {} as Request,
  day = 86400000;
const mail = documented(new CustomerMail()),
  stops = documented(new StopEmails()),
  leads = documented(new Leads()),
  form = documented(new QuoteForm());
const code = (e: { status?: number }) => e.status ?? e;
const as = <T>(who: string, run: () => T) => {
  fixture.actor = who;
  return run();
};
const read = (who = owner, w = wid) => as(who, () => mail.read(req, w));
const write = (body: object, who = owner, w = wid) =>
  as(who, () => mail.write(req, w, body));
const rows = async (sql: string, values: unknown[] = [wid]) =>
  (await admin.query(sql, values)).rows;
const iso = (ago: number) =>
  new Date(Date.now() - ago * day).toISOString().slice(0, 10);
const who = {} as Record<string, string>;
// A customer of one market, with a won job if a number of days is given.
async function customer(name: string, won?: number, w = wid) {
  const id = randomUUID();
  await admin.query(
    "INSERT INTO sales_customers(id,workspace_id,segment,name,decision,email) VALUES($1,$2,'B2C',$3,'',$4)",
    [id, w, name, name.split(" ")[0]!.toLowerCase() + "@example.test"],
  );
  if (won !== undefined)
    await admin.query(
      "INSERT INTO sales_deals(workspace_id,customer,ref,title,value,history) VALUES($1,$2,$3,'Job',100,$4)",
      [
        w,
        id,
        "REF-" + id.slice(0, 8),
        JSON.stringify([{ stage: "Ordered", day: iso(won), reason: null }]),
      ],
    );
  who[name] = id;
  return id;
}
const letter = (over: object = {}) => ({
  kind: "own",
  audience: "all",
  subject: "Hello {name}",
  body: "Hi {name},\n\nwe are open again on Monday.",
  button: null,
  ...over,
});
const draft = async (over: object = {}) => {
  const id = randomUUID();
  const desk = await write({
    action: "save",
    id,
    revision: 0,
    letter: letter(over),
  });
  return desk.letters.find((l) => l.id === id)!;
};
type Sent = {
  mail: EmailInput;
  stop?: string;
  sender: { name?: string; reply?: string };
};
let sent: Sent[] = [];
const letters = async (mail: EmailInput, as: Envelope = {}) => {
  sent.push({
    mail,
    stop: as.unsubscribe,
    sender: { name: as.from, reply: as.replyTo },
  });
  return { status: "sent", id: "x", live: false } as const;
};
async function work(id: string, send: typeof letters = letters) {
  const token = randomUUID();
  const [row] = await rows(
    "UPDATE automation_queue SET lease_token=$3,lease_until=now()+interval '1 minute' WHERE workspace_id=$1 AND kind='news' AND subject=$2 RETURNING id",
    [wid, id, token],
  );
  if (!row) return false;
  await processTask(
    { id: row.id, workspace: wid, kind: "news", subject: id, token },
    sendMail,
    Date.now(),
    expo,
    send,
  );
  return true;
}
const finish = async (id: string, send = letters) => {
  for (let i = 0; i < 8 && (await work(id, send)); i++);
  return (await read()).letters.find((l) => l.id === id)!;
};
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [[owner, editor, rival]],
  );
  for (const [payer, id] of [
    [owner, wid],
    [rival, foreign],
  ]) {
    const [org] = await rows(
      "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
      [payer],
    );
    await admin.query(
      "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id,service) VALUES($1,'Harbor Wash','UTC','en-US',now(),$2,'Driveway cleaning')",
      [id, org.id],
    );
  }
  for (const [user, id, role] of [
    [owner, wid, "owner"],
    [editor, wid, "editor"],
    [rival, foreign, "owner"],
  ])
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3)",
      [id, user, role],
    );
  await customer("Ana Recent", 10);
  await customer("Ben Away", 400);
  await customer("Cal Silent", 20);
  await customer("Dee Blocked", 20);
  await admin.query("UPDATE sales_customers SET blocked=true WHERE id=$1", [
    who["Dee Blocked"],
  ]);
  await customer("Zoe Foreign", 1, foreign);
});
beforeEach(() => {
  sent = [];
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await redis.del("news-test:" + wid, "stop-emails:news");
});
afterAll(async () => {
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
});
const address = "1 Ocean Dr\nAustin, TX 78701";
it("keeps the page with the owner and asks for the sender first", async () => {
  const desk = await read();
  expect(desk).toMatchObject({
    business: "Harbor Wash",
    service: "Driveway cleaning",
    sending: "local",
    setup: null,
    letters: [],
  });
  // A purchase alone is no consent.
  expect(Object.fromEntries(desk.people.map((p) => [p.name, p.state]))).toEqual(
    {
      "Ana Recent": "none",
      "Ben Away": "none",
      "Cal Silent": "none",
      "Dee Blocked": "blocked",
    },
  );
  expect(desk.audiences.all).toEqual({ ready: 0, resting: 0 });
  expect(await read(editor).catch(code)).toBe(403);
  expect(await read(rival).catch(code)).toBe(404);
  const one = await draft();
  const send = { action: "send", id: one.id, revision: 1, people: 1 };
  expect(await write(send).catch((e) => e.message)).toContain("sender");
  expect(
    await write({ action: "test", id: one.id, revision: 1 }).catch(code),
  ).toBe(409);
  const setup = { name: "Harbor Wash", reply: "me@example.test", address };
  await write({ action: "setup", revision: 0, setup });
  expect(await write({ action: "setup", revision: 0, setup }).catch(code)).toBe(
    409,
  );
  expect(
    await write({ action: "setup", revision: 1, setup }, editor).catch(code),
  ).toBe(403);
  expect(
    await write({
      action: "setup",
      revision: 1,
      setup: { ...setup, address: "x" },
    }).catch(code),
  ).toBe(400);
  await write({ action: "delete", id: one.id, revision: 1 });
  expect((await read()).letters).toEqual([]);
});
it("records who agreed and how", async () => {
  const agree = (name: string, how = "phone") =>
    write({ action: "agree", customer: who[name], how });
  await agree("Ana Recent");
  const desk = await agree("Ben Away", "person");
  expect(desk.people.find((p) => p.name === "Ana Recent")).toMatchObject({
    state: "agreed",
    how: "phone",
    lastJob: iso(10),
  });
  expect(desk.audiences).toEqual({
    all: { ready: 2, resting: 0 },
    recent: { ready: 1, resting: 0 },
    away: { ready: 1, resting: 0 },
  });
  expect(await agree("Dee Blocked").catch(code)).toBe(409);
  expect(await agree("Zoe Foreign").catch(code)).toBe(404);
  // "form" is only written by the form itself.
  expect(await agree("Cal Silent", "form").catch(code)).toBe(400);
  await write({ action: "withdraw", customer: who["Ben Away"] });
  expect((await read()).audiences.all.ready).toBe(1);
  await agree("Ben Away", "paper");
  // Another address never agreed.
  await admin.query(
    "UPDATE sales_customers SET email='new@example.test' WHERE id=$1",
    [who["Ben Away"]],
  );
  expect((await read()).people.find((p) => p.name === "Ben Away")!.state).toBe(
    "none",
  );
  await admin.query(
    "UPDATE sales_customers SET email='ben@example.test' WHERE id=$1",
    [who["Ben Away"]],
  );
  expect((await read()).audiences.all.ready).toBe(2);
});
it("sends a test only to the owner", async () => {
  const one = await draft();
  const subject = "Test: Hello Olive";
  await write({ action: "test", id: one.id, revision: 1 });
  const inbox = "http://127.0.0.1:58025/api/v1/";
  const { messages } = await (
    await fetch(
      inbox +
        "search?query=" +
        encodeURIComponent("to:" + owner + "@example.test"),
    )
  ).json();
  expect(messages).toHaveLength(1);
  const copy = await (await fetch(inbox + "message/" + messages[0].ID)).json();
  expect(copy).toMatchObject({
    Subject: subject,
    From: { Name: "Harbor Wash" },
    ReplyTo: [{ Address: "me@example.test" }],
  });
  expect(copy.Text).toContain("Austin, TX 78701");
  expect(
    await write({ action: "test", id: one.id, revision: 9 }).catch(code),
  ).toBe(409);
  await write({ action: "delete", id: one.id, revision: 1 });
});
let first = "";
it("sends one email to each person, with the sender and a way to stop", async () => {
  const one = await draft();
  first = one.id;
  const go = { action: "send", id: one.id, revision: 1 };
  expect(await write({ ...go, people: 3 }).catch((e) => e.message)).toContain(
    "2 people would get it now",
  );
  expect(await write({ ...go, people: 2 }, editor).catch(code)).toBe(403);
  expect(await write({ ...go, people: 2 }, rival).catch(code)).toBe(404);
  const desk = await write({ ...go, people: 2 });
  expect(desk.letters[0]).toMatchObject({ state: "sending", waiting: 2 });
  expect(await write({ ...go, people: 2 }).catch(code)).toBe(409);
  // One email at a time.
  const two = await draft();
  expect(
    await write({ action: "send", id: two.id, revision: 1, people: 2 }).catch(
      (e) => e.message,
    ),
  ).toContain("still going out");
  const after = await finish(one.id);
  expect(after).toMatchObject({ state: "sent", sent: 2, waiting: 0 });
  expect(sent.map((s) => s.mail.to).sort()).toEqual([
    "ana@example.test",
    "ben@example.test",
  ]);
  const ana = sent.find((s) => s.mail.to === "ana@example.test")!;
  expect(ana.mail.subject).toBe("Hello Ana");
  expect(ana.sender).toMatchObject({
    name: "Harbor Wash",
    reply: "me@example.test",
  });
  expect(ana.stop).toContain("/v1/stop-emails?kind=news&");
  expect(ana.mail.text).toContain("/stop-emails#kind=news&");
  expect(ana.mail.text).toContain(address);
  // Both had an email a moment ago, so the next one waits two weeks.
  expect((await read()).audiences.all).toEqual({ ready: 0, resting: 2 });
  expect(
    await write({ action: "send", id: two.id, revision: 1, people: 2 }).catch(
      code,
    ),
  ).toBe(409);
  await write({ action: "delete", id: two.id, revision: 1 });
  await admin.query(
    "UPDATE news_sends SET sent_at=now()-interval '15 days' WHERE workspace_id=$1",
    [wid],
  );
});
it("never writes again to somebody who pressed stop", async () => {
  const one = await draft({ subject: "Second" });
  await write({ action: "send", id: one.id, revision: 1, people: 2 });
  const [consent] = await rows(
    "SELECT id,stop_token FROM news_consents WHERE workspace_id=$1 AND customer=$2",
    [wid, who["Ana Recent"]],
  );
  const link = {
    kind: "news",
    workspace: wid,
    id: consent.id,
    token: consent.stop_token,
  };
  for (const bad of [
    { ...link, token: "0".repeat(64) },
    { ...link, workspace: foreign },
    { ...link, kind: "report" },
    { ...link, id: randomUUID() },
  ])
    expect(await stops.stop(req, bad, {}).catch(code)).toBe(404);
  // After the list was made, and before her email left.
  expect(await stops.stop(req, {}, link)).toEqual({ status: "stopped" });
  expect(await stops.stop(req, link, {})).toEqual({ status: "stopped" });
  const after = await finish(one.id);
  expect(after).toMatchObject({ state: "sent", sent: 1, skipped: 1 });
  expect(sent.map((s) => s.mail.to)).toEqual(["ben@example.test"]);
  expect(
    await write({
      action: "agree",
      customer: who["Ana Recent"],
      how: "person",
    }).catch((e) => e.message),
  ).toContain("stopped your emails");
  // The stop outlives the customer and a new profile with the same address.
  await admin.query(
    "UPDATE sales_customers SET email=NULL,erased=true,blocked=true,name='Removed profile' WHERE id=$1",
    [who["Ana Recent"]],
  );
  await customer("Ana Recent", 1);
  const desk = await read();
  expect(desk.people.find((p) => p.name === "Ana Recent")!.state).toBe(
    "stopped",
  );
  await expect(
    transaction(owner, wid, (tx) =>
      tx.news_stops.deleteMany({ where: { workspace_id: wid } }),
    ),
  ).rejects.toThrow();
});
const wait = async (id: string) => {
  const [row] = await rows(
    "SELECT extract(epoch FROM next_at-now())/60 AS m FROM automation_queue WHERE workspace_id=$1 AND kind='news' AND subject=$2",
    [wid, id],
  );
  return Math.round(Number(row.m));
};
it("tries again, gives up on one address and pauses when nobody can get it", async () => {
  await admin.query(
    "UPDATE news_sends SET sent_at=now()-interval '15 days' WHERE workspace_id=$1 AND sent_at IS NOT NULL",
    [wid],
  );
  await write({ action: "agree", customer: who["Cal Silent"], how: "email" });
  const one = await draft({ subject: "Third" });
  await write({ action: "send", id: one.id, revision: 1, people: 2 });
  let tries = 0;
  const shaky: typeof letters = async (mail, as) => {
    if (mail.to === "cal@example.test") {
      tries++;
      throw new EmailError("refused", "busy", true);
    }
    return letters(mail, as);
  };
  // The mail service may only need a rest, so the letter waits longer each time.
  const waits: number[] = [];
  while (tries < 4) {
    await work(one.id, shaky);
    if (tries > waits.length) waits.push(await wait(one.id));
  }
  expect(waits).toEqual([10, 60, 360, 1440]);
  // The other person did not have to wait for the one that is refused.
  expect((await read()).letters.find((l) => l.id === one.id)).toMatchObject({
    state: "sending",
    sent: 1,
    waiting: 1,
  });
  expect(await finish(one.id, shaky)).toMatchObject({
    state: "sent",
    sent: 1,
    failed: 1,
  });
  expect(tries).toBe(5);
  await admin.query(
    "UPDATE news_sends SET sent_at=now()-interval '15 days' WHERE workspace_id=$1 AND sent_at IS NOT NULL",
    [wid],
  );
  await admin.query("DELETE FROM notices WHERE workspace_id=$1", [wid]);
  const two = await draft({ subject: "Fourth" });
  await write({ action: "send", id: two.id, revision: 1, people: 2 });
  const locked: typeof letters = async () => {
    throw new EmailError("login", "no");
  };
  const paused = await finish(two.id, locked);
  expect(paused).toMatchObject({
    state: "paused",
    waiting: 2,
    sent: 0,
    issue: "The mail server refused the login.",
  });
  expect(
    await rows("SELECT title FROM notices WHERE workspace_id=$1"),
  ).toHaveLength(1);
  const going = await write({
    action: "resume",
    id: two.id,
    revision: paused.revision,
  });
  const on = going.letters.find((l) => l.id === two.id)!;
  expect(on.state).toBe("sending");
  const off = await write({
    action: "cancel",
    id: two.id,
    revision: on.revision,
  });
  expect(off.letters.find((l) => l.id === two.id)).toMatchObject({
    state: "cancelled",
    skipped: 2,
    waiting: 0,
  });
  expect(await work(two.id)).toBe(false);
  expect(sent.map((s) => s.mail.subject)).toEqual(["Third"]);
});
it("never sends a real address anything while the switch is off", async () => {
  vi.stubEnv("SMTP_LIVE", "true");
  await admin.query(
    "UPDATE sales_customers SET email='cal@real-business.com' WHERE id=$1",
    [who["Cal Silent"]],
  );
  await write({ action: "agree", customer: who["Cal Silent"], how: "email" });
  const one = await draft({ subject: "Fifth" });
  await write({ action: "send", id: one.id, revision: 1, people: 2 });
  expect(await finish(one.id)).toMatchObject({ sent: 1, skipped: 1 });
  expect(sent.map((s) => s.mail.to)).toEqual(["ben@example.test"]);
  await admin.query(
    "UPDATE news_sends SET sent_at=now()-interval '15 days' WHERE workspace_id=$1 AND sent_at IS NOT NULL",
    [wid],
  );
  const two = await draft({ subject: "Sixth" });
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("DEMO_ENABLED", "false");
  expect((await read()).sending).toBe("off");
  const go = { action: "send", id: two.id, revision: 1, people: 2 };
  expect(await write(go).catch((e) => e.message)).toContain("turned off");
  vi.stubEnv("CUSTOMER_MAIL_LIVE", "true");
  expect((await read()).sending).toBe("live");
  await write(go);
  // Turned off again while it goes out.
  vi.stubEnv("CUSTOMER_MAIL_LIVE", "false");
  sent = [];
  expect(await finish(two.id)).toMatchObject({ state: "paused", waiting: 2 });
  expect(sent).toEqual([]);
  vi.unstubAllEnvs();
  const now = (await read()).letters.find((l) => l.id === two.id)!;
  await write({ action: "cancel", id: two.id, revision: now.revision });
});
it("leaves room for other emails in every hour", async () => {
  const lately = async () =>
    (
      await rows(
        "SELECT count(*)::int AS n FROM news_sends WHERE state='sent' AND sent_at>now()-interval '1 hour'",
        [],
      )
    )[0].n as number;
  const before = await lately();
  expect((await read()).hourly).toBeNull();
  const one = await draft({ subject: "Seventh" });
  await write({ action: "send", id: one.id, revision: 1, people: 2 });
  vi.stubEnv("CUSTOMER_MAIL_LIVE", "true");
  vi.stubEnv("CUSTOMER_MAIL_HOURLY", String(before + 1));
  sent = [];
  expect((await read()).hourly).toBe(before + 1);
  await work(one.id);
  expect(sent).toHaveLength(1);
  // The second person waits for the next hour. Nothing is lost.
  await work(one.id);
  expect(sent).toHaveLength(1);
  expect(await wait(one.id)).toBe(5);
  await admin.query(
    "UPDATE news_sends SET sent_at=now()-interval '2 hours' WHERE workspace_id=$1 AND sent_at IS NOT NULL",
    [wid],
  );
  expect(await finish(one.id)).toMatchObject({ state: "sent", sent: 2 });
  expect(new Set(sent.map((s) => s.mail.to)).size).toBe(2);
  // A setting that makes no sense does not open the gate.
  vi.stubEnv("CUSTOMER_MAIL_HOURLY", "many");
  expect((await read()).hourly).toBe(40);
  vi.unstubAllEnvs();
  await admin.query(
    "UPDATE news_sends SET sent_at=now()-interval '15 days' WHERE workspace_id=$1 AND sent_at IS NOT NULL",
    [wid],
  );
});
it("lets people agree in the quote form and keeps it with the customer", async () => {
  await as(owner, () =>
    leads.write(req, wid, {
      action: "form",
      revision: 0,
      active: true,
      setup: {
        intro: "",
        services: ["Gutters"],
        thanks: "Thanks",
        call: null,
        photo: false,
      },
    }),
  );
  const [{ key }] = await rows(
    "SELECT key FROM quote_forms WHERE workspace_id=$1",
  );
  const page = await form.read(key);
  expect(page.news).toBe(true);
  const ask = (name: string, news: boolean, email: string | null) =>
    form.send(req, key, {
      token: page.token,
      name,
      email,
      phone: email ? null : "5125550101",
      service: "Gutters",
      area: "",
      message: name,
      heard: null,
      photo: null,
      company_site: "",
      utm: null,
      news,
    });
  await ask("Eve Yes", true, "eve@example.test");
  await ask("Fay No", false, "fay@example.test");
  // Without an address there is nothing to agree to.
  await ask("Gil Phone", true, null);
  await admin.query(
    "UPDATE quote_requests SET state='new' WHERE workspace_id=$1",
    [wid],
  );
  const list = await as(owner, () => leads.read(req, wid, { state: "new" }));
  const agreed = Object.fromEntries(list.items.map((l) => [l.name, l.news]));
  expect(agreed).toEqual({
    "Eve Yes": true,
    "Fay No": false,
    "Gil Phone": false,
  });
  for (const l of list.items)
    await as(owner, () =>
      leads.write(req, wid, {
        action: "customer",
        id: l.id,
        revision: l.revision,
        segment: "B2C",
      }),
    );
  const { people } = await read();
  expect(people.find((p) => p.name === "Eve Yes")).toMatchObject({
    state: "agreed",
    how: "form",
  });
  expect(people.find((p) => p.name === "Fay No")!.state).toBe("none");
  expect(
    (await rows("SELECT news FROM quote_requests WHERE workspace_id=$1"))
      .length,
  ).toBe(3);
});
it("keeps every table with its workspace", async () => {
  const count = (actor: string, w: string) =>
    transaction(actor, w, async (tx) => [
      await tx.news_setup.count(),
      await tx.news_consents.count(),
      await tx.news_stops.count(),
      await tx.news_letters.count(),
      await tx.news_sends.count(),
    ]);
  expect((await count(owner, wid)).every((n) => n > 0)).toBe(true);
  expect(await count(editor, wid)).toEqual([0, 0, 0, 0, 0]);
  expect(await count(rival, foreign)).toEqual([0, 0, 0, 0, 0]);
  expect(first).not.toBe("");
});
