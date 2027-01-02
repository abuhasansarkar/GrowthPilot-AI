import "dotenv/config";
import { randomUUID } from "node:crypto";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { AppModule } from "../apps/api/app";
import { claimTasks, processTask } from "../apps/worker/automation";
import { configure } from "../apps/api/setup";
import type { Allowance, View } from "../packages/contracts/billing";
import type { Overview } from "../packages/contracts/tools";
import { syncStripe } from "../infra/stripe";
import type { Event, State } from "../packages/contracts/billing";
import { StripeServer } from "./stripe-server";
// The real API over HTTP against a small Stripe on this computer.
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const day = 86400000;
let app: NestExpressApplication, stripe: StripeServer;
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
  vi.stubEnv("TRUST_PROXY", "true");
  app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    rawBody: true,
  });
  configure(app);
  await app.init();
});
beforeEach(async () => {
  stripe?.stop();
  stripe = await new StripeServer().start();
  for (const [name, value] of Object.entries({
    BILLING_LIVE: "true",
    BILLING_PROVIDER: "stripe",
    STRIPE_API: stripe.url,
    STRIPE_SECRET_KEY: stripe.key,
    STRIPE_WEBHOOK_SECRET: stripe.secret,
    STRIPE_PRICE_SOLO: "price_solo",
    STRIPE_PRICE_AGENCY: "price_agency",
  }))
    vi.stubEnv(name, value);
});
afterAll(async () => {
  stripe.stop();
  await app.close();
  await admin.end();
  vi.unstubAllEnvs();
});
let visitors = 0;
function call(verb: "get" | "post", path: string, token = "") {
  const req = request(app.getHttpServer())
    [verb](path)
    .set("X-Forwarded-For", "203.0.113." + (++visitors % 250));
  return token ? req.set("Authorization", "Bearer " + token) : req;
}
async function owner() {
  const email = randomUUID() + "@example.test",
    password = randomUUID();
  await call("post", "/api/auth/sign-up/email")
    .send({ name: "Ana", email, password })
    .expect(200);
  await admin.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1', [
    email,
  ]);
  const { body } = await call("post", "/v1/sessions")
    .send({
      email,
      password,
      device: { name: "Phone", platform: "ios", version: "1.0.0" },
    })
    .expect(201);
  const made = await call("post", "/v1/workspaces", body.token)
    .send({
      name: "Harbor Wash",
      city: "Tampa",
      service: "",
      cta: "",
      timezone: "UTC",
      locale: "en-US",
    })
    .expect(201);
  const id = (made.body.workspace_id ?? made.body.id) as string,
    root = "/v1/workspaces/" + id + "/billing",
    token = body.token as string;
  // Without quiet hours. With them the emails of this file wait until the morning
  // when it runs at night.
  await admin.query(
    `INSERT INTO notification_preferences(workspace_id,user_id,mode,digest,quiet_start,quiet_end,timezone) SELECT $1,id,'instant','09:00','00:00','00:00','UTC' FROM "user" WHERE email=$2`,
    [id, email],
  );
  return {
    id,
    email,
    token,
    post: (path = "", data?: object) =>
      call("post", root + path, token).send(data),
    overview: async () =>
      (
        await call("get", "/v1/workspaces/" + id + "/overview", token).expect(
          200,
        )
      ).body as Overview,
    async view() {
      return (await call("get", root, token).expect(200)).body as View & {
        online: boolean;
        sandbox: boolean;
        partner: string;
        test: boolean;
      };
    },
  };
}
const send = (event: object, signature?: string) => {
  const body = JSON.stringify(event);
  return call("post", "/v1/billing/stripe")
    .set("Content-Type", "application/json")
    .set("Stripe-Signature", signature ?? stripe.sign(body))
    .send(body);
};
// Delivers what waits, the newest first if a test asks for it.
async function deliver(backwards = false) {
  const waiting = stripe.outbox.splice(0);
  if (backwards) waiting.reverse();
  const results: string[] = [];
  for (const event of waiting)
    results.push((await send(event).expect(200)).body.result);
  return results;
}
type Owner = Awaited<ReturnType<typeof owner>>;
async function subscribe(who: Owner, plan = "solo", today = false) {
  const { body } = await who
    .post("/checkout", { plan, ...(today && { today }) })
    .expect(201);
  return stripe.complete(new URL(body.url).pathname.split("/")[2]!);
}
const plan = async (who: Owner) => (await who.view()).state;
it("keeps the trial free and takes the first payment after seven days", async () => {
  const ana = await owner();
  const before = await ana.view();
  expect(before).toMatchObject({
    online: true,
    sandbox: false,
    partner: "Stripe",
    test: true,
    subscribed: false,
    linked: false,
    state: { plan: "trial", status: "trial" },
  });
  expect(before.state.end - before.state.start).toBe(7 * day);
  const { body } = await ana.post("/checkout", { plan: "solo" }).expect(201);
  const session = [...stripe.sessions.values()].at(-1)!;
  expect(body.url).toBe(stripe.url + "/pay/" + session.id);
  expect(session).toMatchObject({ free: 7, metadata: { workspace: ana.id } });
  // Coming back from the page alone changes nothing.
  expect(await plan(ana)).toMatchObject({ plan: "trial", next: null });
  const sub = stripe.complete(session.id);
  expect(await deliver()).toEqual(["applied", "ignored"]);
  const chosen = await ana.view();
  expect(chosen).toMatchObject({
    subscribed: true,
    linked: true,
    invoices: [],
    state: { plan: "trial", status: "trial", next: "solo", cycle: "trial" },
  });
  // The trial is over. For about an hour the payment is only planned.
  stripe.renew(sub);
  await deliver();
  expect(await plan(ana)).toMatchObject({ plan: "trial", next: "solo" });
  stripe.settle(sub);
  await deliver();
  const paid = await ana.view();
  expect(paid).toMatchObject({
    subscribed: true,
    used: 0,
    state: { plan: "solo", status: "active", next: null },
    invoices: [{ amount: 4900, description: "solo confirm" }],
  });
  expect(paid.state.end - paid.state.start).toBe(30 * day);
  stripe.renew(sub);
  stripe.settle(sub);
  await deliver();
  const renewed = await ana.view();
  expect(renewed.invoices.map((i) => i.description)).toEqual([
    "solo renew",
    "solo confirm",
  ]);
  expect(renewed.state.cycle).not.toBe(paid.state.cycle);
});
it("reaches the same plan from late, repeated and mixed messages", async () => {
  const ana = await owner(),
    sub = await subscribe(ana, "agency");
  stripe.renew(sub);
  stripe.settle(sub);
  const all = [...stripe.outbox];
  await deliver(true);
  const state = await plan(ana);
  expect(state).toMatchObject({ plan: "agency", status: "active" });
  // Every message once more, several at the same moment.
  const again = await Promise.all(all.map((e) => send(e).expect(200)));
  expect(again.map((r) => r.body.result)).not.toContain("applied");
  expect(await plan(ana)).toEqual(state);
  expect((await ana.view()).invoices).toHaveLength(1);
});
it("reads again when the plan changed while Stripe answered", async () => {
  const ana = await owner(),
    sub = await subscribe(ana);
  const [chosen] = stripe.outbox.splice(0);
  // The answer about the trial leaves Stripe, but arrives after the payment.
  // The first answer only tells which workspace it is about.
  const kept = new Promise<() => void>((done) => {
    stripe.hold = (first) => {
      stripe.hold = done;
      first();
    };
  });
  const slow = send(chosen!).then((r) => r);
  const release = await kept;
  stripe.renew(sub);
  stripe.settle(sub);
  await deliver();
  const paid = await plan(ana);
  expect(paid).toMatchObject({ plan: "solo", status: "active" });
  release();
  expect((await slow).body.result).toBe("ignored");
  expect(await plan(ana)).toEqual(paid);
});
it("refuses forged, old and foreign messages", async () => {
  const ana = await owner();
  await subscribe(ana);
  const [event] = stripe.outbox.splice(0);
  const body = JSON.stringify(event);
  await send(event!, stripe.sign(body, "whsec_other")).expect(403);
  await send(event!, stripe.sign(body, stripe.secret, 1700000000)).expect(403);
  await send(event!, "").expect(403);
  await send(
    { ...event, type: "customer.subscription.deleted" },
    stripe.sign(body),
  ).expect(403);
  expect((await ana.view()).subscribed).toBe(false);
  const quiet = async (over: object) =>
    (await send({ ...event, ...over }).expect(200)).body.result;
  expect(await quiet({ livemode: true })).toBe("ignored");
  expect(await quiet({ type: "product.created" })).toBe("ignored");
  // Something else that the owner sells from the same account.
  [...stripe.subs.values()][0].metadata = {};
  expect(await quiet({})).toBe("ignored");
  [...stripe.subs.values()][0].metadata = { workspace: randomUUID() };
  expect(await quiet({})).toBe("ignored");
  // Stripe repeats a message that we could not handle.
  stripe.down = true;
  await send(event!).expect(503);
  vi.stubEnv("BILLING_LIVE", "false");
  await send(event!).expect(404);
});
it("never opens a second subscription for one workspace", async () => {
  const ana = await owner();
  const open = async (plan: string) =>
    new URL(
      (await ana.post("/checkout", { plan }).expect(201)).body.url,
    ).pathname.split("/")[2]!;
  const first = await open("solo"),
    second = await open("agency");
  expect(stripe.customers.size).toBe(1);
  expect(stripe.sessions.get(first)!.status).toBe("expired");
  stripe.complete(second);
  // The message is still on its way, so Stripe itself is asked.
  const refused = await ana.post("/checkout", { plan: "solo" }).expect(409);
  expect(refused.body.message).toMatch(/already has a subscription/);
  expect(await plan(ana)).toMatchObject({ plan: "trial", next: "agency" });
  expect(stripe.subs.size).toBe(1);
  const { body } = await ana.post("/portal").expect(201);
  expect(body.url).toContain("/portal/cus_");
});
it("starts the plan today when the owner does not want to wait", async () => {
  const ana = await owner(),
    sub = await subscribe(ana);
  await deliver();
  stripe.cardWorks = false;
  const refused = await ana.post("/start").expect(409);
  expect(refused.body.message).toMatch(/card was refused, so your trial/);
  expect(await plan(ana)).toMatchObject({ plan: "trial", next: "solo" });
  stripe.cardWorks = true;
  expect((await ana.post("/start").expect(201)).body.result).toBe("applied");
  expect(await ana.view()).toMatchObject({
    state: { plan: "solo", status: "active" },
    invoices: [{ amount: 4900 }],
  });
  expect(await deliver()).not.toContain("applied");
  await ana.post("/start").expect(409);
  expect(stripe.subs.get(sub).status).toBe("active");
  // Somebody else skips the trial on the payment page.
  const ben = await owner();
  await subscribe(ben, "agency", true);
  await deliver();
  expect(await plan(ben)).toMatchObject({ plan: "agency", status: "active" });
});
it("gives three days after a failed payment and keeps the old credits", async () => {
  const ana = await owner(),
    sub = await subscribe(ana, "solo", true);
  await deliver();
  const paid = await plan(ana);
  stripe.cardWorks = false;
  stripe.renew(sub);
  stripe.settle(sub);
  await deliver();
  const late = await ana.view();
  expect(late).toMatchObject({
    subscribed: true,
    state: { status: "grace", cycle: paid.cycle },
  });
  expect(late.state.end).toBe(paid.end + 3 * day);
  stripe.cardWorks = true;
  stripe.settle(sub);
  await deliver();
  expect(await plan(ana)).toMatchObject({ status: "active", plan: "solo" });
  // Stripe gives up in the end.
  stripe.cancel(sub, false);
  await deliver();
  const over = await ana.view();
  expect(over.subscribed).toBe(false);
  expect(over.state.status).toBe("cancelled");
});
it("changes, cancels and refunds a plan", async () => {
  const ana = await owner(),
    sub = await subscribe(ana, "solo", true);
  await deliver();
  const solo = await plan(ana);
  stripe.change(sub, "agency");
  await deliver();
  // Used credits stay used. The difference is one more invoice.
  expect(await plan(ana)).toMatchObject({ plan: "agency", cycle: solo.cycle });
  expect((await ana.view()).invoices).toMatchObject([
    { amount: 10000 },
    { amount: 4900 },
  ]);
  // Money back for the difference leaves the plan open.
  stripe.refund(sub, 4000);
  await deliver();
  stripe.refund(sub);
  await deliver();
  const after = await ana.view();
  expect(after.state.status).toBe("active");
  expect(after.invoices.slice(0, 2).map((i) => i.amount)).toEqual([
    -6000, -4000,
  ]);
  expect(new Set(after.invoices.map((i) => i.number)).size).toBe(4);
  stripe.renew(sub);
  stripe.settle(sub);
  stripe.cancel(sub);
  await deliver();
  const ending = await ana.view();
  expect(ending).toMatchObject({
    subscribed: false,
    linked: true,
    readonly: false,
    state: { plan: "agency", status: "cancelled" },
  });
  // It still runs at Stripe, so it is renewed there and not bought again.
  await ana.post("/checkout", { plan: "solo" }).expect(409);
  stripe.refund(sub);
  await deliver();
  expect((await ana.view()).readonly).toBe(true);
  // Later news about the same month do not open it again.
  stripe.change(sub, "agency");
  await deliver();
  expect(await plan(ana)).toMatchObject({ status: "refunded" });
  stripe.cancel(sub, false);
  await deliver();
  // Coming back later starts without another trial.
  const back = await subscribe(ana);
  expect([...stripe.sessions.values()].at(-1)!.free).toBe(0);
  await deliver();
  expect(await ana.view()).toMatchObject({
    subscribed: true,
    state: { plan: "solo", status: "active" },
  });
  expect(back).not.toBe(sub);
  expect(stripe.customers.size).toBe(1);
});
it("stops the renewal before a workspace is deleted", async () => {
  const ana = await owner(),
    sub = await subscribe(ana);
  await deliver();
  const remove = async () =>
    ana.post("", {
      action: "delete",
      sequence: (await ana.view()).state.sequence,
    });
  stripe.down = true;
  expect((await remove()).status).toBe(409);
  expect((await ana.view()).deletion).toBeNull();
  stripe.down = false;
  // A planned change of plan is released first.
  stripe.subs.get(sub).schedule = "sub_sched_1";
  expect((await remove()).status).toBe(201);
  expect(stripe.subs.get(sub)).toMatchObject({
    cancel_at_period_end: true,
    schedule: null,
  });
  await deliver();
  expect(await ana.view()).toMatchObject({
    subscribed: false,
    deletion: expect.any(String),
    state: { status: "trial", next: null },
  });
  // Asking again after the end is no error.
  stripe.cancel(sub, false);
  expect((await remove()).status).toBe(201);
});
it("corrects a plan whose messages never arrived", async () => {
  const ana = await owner(),
    ben = await owner();
  const sub = await subscribe(ana, "agency", true);
  await subscribe(ben);
  stripe.outbox.length = 0;
  expect((await ana.view()).subscribed).toBe(false);
  const pg = await admin.connect(),
    lines = vi.spyOn(console, "log").mockImplementation(() => {});
  // The same two steps as in the operator command.
  const current = async (_: unknown, id: string): Promise<State> =>
    (
      await pg.query(
        "SELECT entitlement FROM subscriptions WHERE workspace_id=$1",
        [id],
      )
    ).rows[0].entitlement;
  const apply = async (_: unknown, e: Event) => {
    await pg.query(
      "INSERT INTO billing_events(workspace_id,event_id,sequence,payload,outcome) VALUES($1,$2,$3,$4,'applied')",
      [e.workspace, e.id, e.state.sequence, e],
    );
    await pg.query(
      "UPDATE subscriptions SET entitlement=$2,provider_state=$3,sequence=$4 WHERE workspace_id=$1",
      [e.workspace, e.state, e, e.state.sequence],
    );
  };
  try {
    expect(await syncStripe(pg, ana.id, current, apply)).toBe(true);
    expect(await ana.view()).toMatchObject({
      subscribed: true,
      state: { plan: "agency", status: "active" },
      invoices: [{ amount: 14900 }],
    });
    // Only the named workspace, and only once.
    expect((await ben.view()).subscribed).toBe(false);
    const { sequence } = await plan(ana);
    await syncStripe(pg, ana.id, current, apply);
    expect((await plan(ana)).sequence).toBe(sequence);
    stripe.cancel(sub, false);
    await syncStripe(pg, ana.id, current, apply);
    expect((await plan(ana)).status).toBe("cancelled");
    expect(lines.mock.calls.join(" ")).not.toContain(ana.email);
  } finally {
    lines.mockRestore();
    pg.release();
  }
});
it("makes a new customer when the old one is gone at Stripe", async () => {
  const ana = await owner();
  await ana.post("/checkout", { plan: "solo" }).expect(201);
  stripe.customers.clear();
  await ana.post("/checkout", { plan: "solo" }).expect(201);
  expect(stripe.customers.size).toBe(1);
  await subscribe(ana);
  await deliver();
  expect((await ana.view()).subscribed).toBe(true);
});
// Runs what waits for one workspace and returns the emails that left.
async function work(id: string) {
  const mails: { subject: string; text: string }[] = [];
  for (let turn = 0; turn < 3; turn++)
    for (const task of await claimTasks(id))
      await processTask(task, async (_to, subject, text) => {
        mails.push({ subject, text });
      });
  return mails;
}
const told = async (id: string) =>
  (
    await admin.query(
      "SELECT kind,title FROM notices WHERE workspace_id=$1 ORDER BY created_at,id",
      [id],
    )
  ).rows as { kind: string; title: string }[];
const due = (id: string) =>
  admin.query(
    "UPDATE automation_queue SET next_at=now() WHERE workspace_id=$1 AND kind='plan'",
    [id],
  );
const aged = (id: string, days: number) =>
  admin.query(
    "UPDATE workspaces SET created_at=now()-make_interval(hours=>$2) WHERE workspace_id=$1",
    [id, Math.round(days * 24)],
  );
it("tells the owner before the trial ends and when it has ended, once each", async () => {
  const ana = await owner();
  const planned = async () =>
    (
      await admin.query(
        "SELECT next_at FROM automation_queue WHERE workspace_id=$1 AND kind='plan'",
        [ana.id],
      )
    ).rows[0]?.next_at as Date | undefined;
  expect(+(await planned())! - Date.now()).toBeGreaterThan(day / 2);
  await due(ana.id);
  expect(await work(ana.id)).toEqual([]);
  // The next look is two days before the end.
  expect(Math.round((+(await planned())! - Date.now()) / day)).toBe(5);
  expect((await ana.overview()).plan).toMatchObject({
    name: "trial",
    days: 7,
    readonly: false,
    renews: false,
  });
  await aged(ana.id, 5.5);
  await due(ana.id);
  const [first, ...more] = await work(ana.id);
  expect(more).toEqual([]);
  expect(first!.text).toContain("Your free trial ends on ");
  expect(first!.text).toContain("/workspace/billing/" + ana.id);
  await due(ana.id);
  expect(await work(ana.id)).toEqual([]);
  expect((await ana.overview()).plan.days).toBe(2);
  await aged(ana.id, 7.1);
  await due(ana.id);
  expect((await work(ana.id))[0]!.text).toContain("Nothing is deleted.");
  expect((await told(ana.id)).map((n) => n.kind)).toEqual([
    "plan_ending",
    "plan_ended",
  ]);
  expect((await ana.overview()).plan).toMatchObject({
    days: 0,
    readonly: true,
  });
  // Nothing is left to say until the plan changes.
  expect(await planned()).toBeUndefined();
  await subscribe(ana, "solo");
  await deliver();
  await work(ana.id);
  expect(await told(ana.id)).toHaveLength(2);
  expect((await ana.overview()).plan).toMatchObject({
    name: "solo",
    readonly: false,
    renews: true,
  });
});
it("tells the owner about a failed payment, a refund and the day a chosen plan starts", async () => {
  const ana = await owner();
  await aged(ana.id, 5.5);
  await subscribe(ana, "solo");
  await deliver();
  await work(ana.id);
  expect((await told(ana.id)).at(-1)!.title).toMatch(
    /^Your free trial ends on \w+ \d+\. The Solo plan starts then for \$49\.00 a month\.$/,
  );
  // The payment of the next month fails now.
  const cora = await owner();
  stripe.now -= 120;
  const paid = await subscribe(cora, "solo", true);
  await deliver();
  await work(cora.id);
  expect(await told(cora.id)).toEqual([]);
  stripe.cardWorks = false;
  stripe.subs.get(paid).items.data[0].current_period_end = stripe.now + 60;
  stripe.renew(paid);
  stripe.settle(paid);
  await deliver();
  const [failed, ...more] = await work(cora.id);
  expect(more).toEqual([]);
  expect(failed!.text).toContain(
    "The last payment did not go through: Update the card in Billing before ",
  );
  expect((await cora.overview()).plan).toMatchObject({
    status: "grace",
    days: 3,
    readonly: false,
  });
  // Stripe tries again and says so each time. The owner hears it once.
  stripe.settle(paid);
  await deliver();
  expect(await work(cora.id)).toEqual([]);
  stripe.cardWorks = true;
  stripe.settle(paid);
  stripe.refund(paid);
  await deliver();
  expect((await work(cora.id))[0]!.text).toContain(
    "Your Solo plan has ended. Nothing is deleted.",
  );
  expect(await told(cora.id)).toHaveLength(2);
  // Somebody who asked to delete the workspace is left alone.
  const ben = await owner();
  await aged(ben.id, 5.5);
  await ben.post("", { action: "delete", sequence: 0 }).expect(201);
  await work(ben.id);
  expect(
    (await told(ben.id)).filter((n) => n.kind.startsWith("plan_")),
  ).toEqual([]);
});
const add = (token: string, name: string) =>
  call("post", "/v1/workspaces", token).send({
    name,
    city: "Austin",
    service: "",
    cta: "",
    timezone: "UTC",
    locale: "en-US",
  });
const allowed = async (token: string) =>
  (await call("get", "/v1/account/allowance", token).expect(200))
    .body as Allowance;
it("keeps an account at one workspace until its paid plan runs", async () => {
  const ana = await owner();
  expect(await allowed(ana.token)).toMatchObject({
    next: "none",
    workspace: { id: ana.id, name: "Harbor Wash" },
  });
  expect((await add(ana.token, "North Studio").expect(403)).body).toMatchObject(
    { code: "plan_needed", retryable: false },
  );
  // A chosen plan is still the free trial, until it starts.
  await subscribe(ana);
  await deliver();
  const waits = await add(ana.token, "North Studio").expect(403);
  expect(waits.body.message).toContain("Start it today in Billing");
  await ana.post("/start").expect(201);
  await deliver();
  expect((await ana.view()).state).toMatchObject({ status: "active" });
  expect(await allowed(ana.token)).toMatchObject({
    next: "plan",
    workspace: null,
  });
  const second = (await add(ana.token, "North Studio").expect(201)).body.id;
  const path = "/v1/workspaces/" + second;
  const overview = async () =>
    (await call("get", path + "/overview", ana.token).expect(200))
      .body as Overview;
  expect((await overview()).plan).toMatchObject({
    name: "trial",
    days: 0,
    readonly: true,
    unstarted: true,
  });
  const idea = () =>
    call("post", path + "/ideas", ana.token).send({
      action: "create",
      title: "Spring offer",
      note: "",
      tags: [],
    });
  const refused = await idea().expect(403);
  expect(refused.body).toMatchObject({ code: "plan_ended" });
  expect(refused.body.message).toContain("It has no plan yet.");
  // Nobody hears that a trial ended which never was.
  await due(second);
  expect(await work(second)).toEqual([]);
  expect(await told(second)).toEqual([]);
  // The second workspace is paid from the first day.
  const { body } = await call("post", path + "/billing/checkout", ana.token)
    .send({ plan: "solo" })
    .expect(201);
  const session = stripe.sessions.get(
    new URL(body.url).pathname.split("/")[2]!,
  )!;
  expect(session).toMatchObject({ metadata: { workspace: second } });
  expect(session.free).toBeFalsy();
  stripe.complete(session.id);
  await deliver();
  expect((await overview()).plan).toMatchObject({
    name: "solo",
    readonly: false,
    unstarted: false,
  });
  await idea().expect(201);
  expect((await ana.view()).state).toMatchObject({ plan: "solo" });
});
it("never gives the trial again, also after the workspace is erased", async () => {
  const ben = await owner();
  await admin.query("SELECT repeat_erasures(ARRAY[$1::uuid])", [ben.id]);
  expect(await allowed(ben.token)).toMatchObject({ next: "plan" });
  const { id } = (await add(ben.token, "Again").expect(201)).body;
  expect(
    (
      await call("get", "/v1/workspaces/" + id + "/overview", ben.token).expect(
        200,
      )
    ).body.plan,
  ).toMatchObject({ readonly: true, unstarted: true });
  expect(await allowed(ben.token)).toMatchObject({
    next: "none",
    workspace: { id },
  });
  await add(ben.token, "And again").expect(403);
});
it("makes one workspace from two requests at the same moment", async () => {
  const eva = await owner();
  await admin.query("SELECT repeat_erasures(ARRAY[$1::uuid])", [eva.id]);
  await admin.query(
    'DELETE FROM trials WHERE user_id=(SELECT id FROM "user" WHERE email=$1)',
    [eva.email],
  );
  expect(await allowed(eva.token)).toMatchObject({ next: "trial" });
  const both = await Promise.all([
    add(eva.token, "Left").then((r) => r.status),
    add(eva.token, "Right").then((r) => r.status),
  ]);
  expect(both.sort()).toEqual([201, 403]);
  // Another account has a trial of its own.
  expect((await (await owner()).view()).state.status).toBe("trial");
});
