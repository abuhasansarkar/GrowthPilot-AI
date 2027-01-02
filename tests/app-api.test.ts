import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Pool } from "pg";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { AppModule } from "../apps/api/app";
import { redis } from "../apps/api/limits";
import { configure } from "../apps/api/setup";
import { channels } from "../packages/contracts/planner";
import { db } from "../packages/db";
import { sign } from "../packages/providers/crm";
import { sign as billingSign, trial } from "../packages/providers/billing";
const localKey = vi.hoisted(() => {
  const key = globalThis.crypto.randomUUID();
  vi.stubEnv("SANDBOX_WEBHOOK_SECRET", key);
  return key;
});
import { bucket } from "./bucket";
import { fixturePost, openReviews, website } from "./helpers";
// The API as a phone sees it: no cookies, no Origin header, only a token.
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const log =
  process.env.CONTRACT_LOG ??
  join(mkdtempSync(join(tmpdir(), "gp-contract-")), "answers.log");
const device = { name: "Ana's phone", platform: "ios", version: "1.2.0" };
let app: NestExpressApplication;
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
  vi.stubEnv("CONTRACT_LOG", log);
  // Gives each request its own address, so sign-in limits stay apart.
  vi.stubEnv("TRUST_PROXY", "true");
  app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    rawBody: true,
  });
  configure(app);
  await app.init();
});
afterAll(async () => {
  await app.close();
  await admin.end();
  vi.unstubAllEnvs();
});
let visitors = 0;
type Verb = "get" | "post" | "put" | "patch" | "delete";
function call(verb: Verb, path: string, token = "") {
  const req = request(app.getHttpServer())
    [verb](path)
    .set("X-Forwarded-For", "203.0.113." + (++visitors % 250));
  return token ? req.set("Authorization", "Bearer " + token) : req;
}
async function person(password = randomUUID()) {
  const email = randomUUID() + "@example.test";
  await call("post", "/api/auth/sign-up/email")
    .send({ name: "Ana", email, password })
    .expect(200);
  await admin.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1', [
    email,
  ]);
  return { email, password };
}
const signIn = (who: { email: string; password: string }) =>
  call("post", "/v1/sessions").send({
    email: who.email,
    password: who.password,
    device,
  });
const business = {
  name: "Harbor Wash",
  city: "Tampa",
  service: "",
  cta: "",
  timezone: "UTC",
  locale: "en-US",
};
async function phone() {
  const who = await person();
  const { body } = await signIn(who).expect(201);
  return { ...who, token: body.token as string, id: body.user.id as string };
}
const createWorkspace = (token: string, key?: string, name = "Harbor Wash") => {
  const req = call("post", "/v1/workspaces", token);
  if (key) req.set("Idempotency-Key", key);
  return req.send({ ...business, name });
};
// As if the payment service had confirmed a plan for thirty days.
const paidPlan = (workspace: string) => {
  const state = {
    ...trial(Date.now()),
    end: Date.now() + 30 * 86400000,
    plan: "solo",
    status: "active",
  };
  return admin.query(
    "INSERT INTO subscriptions(workspace_id,entitlement,provider_state) VALUES($1,$2,$3)",
    [workspace, state, { state }],
  );
};
it("signs a phone in with a token and never with a cookie", async () => {
  const who = await person();
  const wrong = await signIn({ ...who, password: "not-the-password" });
  expect(wrong.status).toBe(401);
  expect(wrong.body).toMatchObject({
    statusCode: 401,
    code: "invalid_email_or_password",
    retryable: false,
  });
  const { body, headers } = await signIn(who).expect(201);
  expect(headers).not.toHaveProperty("set-cookie");
  expect(body).toMatchObject({
    challenge: null,
    user: { email: who.email, mfa: false },
  });
  expect(Date.parse(body.expiresAt)).toBeGreaterThan(Date.now() + 6 * 86400000);
  const { body: now } = await call(
    "get",
    "/v1/sessions/current",
    body.token,
  ).expect(200);
  expect(now).toMatchObject({ device, push: false, user: body.user });
  await createWorkspace(body.token).expect(201);
  expect(
    (await call("get", "/v1/workspaces", body.token).expect(200)).body,
  ).toMatchObject([{ name: "Harbor Wash", role: "owner" }]);
  // The database keeps the plain part only. The signature stays with the phone.
  const plain = decodeURIComponent(body.token).split(".")[0]!;
  await call(
    "get",
    "/v1/workspaces",
    plain + "." + "A".repeat(43) + "=",
  ).expect(401);
  await call("get", "/v1/workspaces", body.token.slice(0, -6)).expect(401);
});
it("asks for the authenticator code before it gives a token", async () => {
  const who = await phone();
  const { body: setup } = await call(
    "post",
    "/api/auth/two-factor/enable",
    who.token,
  )
    .send({ password: who.password })
    .expect(200);
  const otp = createOTP(
    base32.decode(new URL(setup.totpURI).searchParams.get("secret")!),
  );
  await call("post", "/api/auth/two-factor/verify-totp", who.token)
    .send({ code: await otp.totp() })
    .expect(200);
  const { body: step } = await signIn(who).expect(201);
  expect(step).toMatchObject({ token: null, user: null });
  // The challenge is not a session.
  await call("get", "/v1/workspaces", step.challenge).expect(401);
  const verify = (code: string, extra = {}) =>
    call("post", "/v1/sessions/verify").send({
      challenge: step.challenge,
      code,
      device,
      ...extra,
    });
  await verify("000000").expect(401);
  await call("post", "/v1/sessions/verify")
    .send({ challenge: "x".repeat(40), code: await otp.totp(), device })
    .expect(401);
  const { body: done } = await verify(await otp.totp()).expect(201);
  expect(done).toMatchObject({ user: { mfa: true }, challenge: null });
  await call("get", "/v1/workspaces", done.token).expect(200);
  const { body: again } = await signIn(who).expect(201);
  const { body: backup } = await call("post", "/v1/sessions/verify")
    .send({
      challenge: again.challenge,
      code: setup.backupCodes[0],
      method: "backup",
      device,
    })
    .expect(201);
  await call("get", "/v1/sessions/current", backup.token).expect(200);
});
it("names the real waiting time after too many sign-ins", async () => {
  const from = "198.51.100." + (1 + Math.floor(Math.random() * 250));
  const attempt = () =>
    request(app.getHttpServer())
      .post("/v1/sessions")
      .set("X-Forwarded-For", from)
      .send({ email: randomUUID() + "@example.test", password: "x", device });
  for (let n = 0; n < 3; n++) await attempt().expect(401);
  const { body, headers } = await attempt().expect(429);
  expect(body).toMatchObject({ code: "rate_limited", retryable: true });
  // The general limit answers 60. Sign-in opens again after ten seconds.
  expect(Number(headers["retry-after"])).toBeGreaterThan(0);
  expect(Number(headers["retry-after"])).toBeLessThanOrEqual(10);
});
it("lets a person without a password continue from the website into the app", async () => {
  const who = await phone();
  const web = await call("post", "/api/auth/sign-in/email")
    .send({ email: who.email, password: who.password })
    .expect(200);
  const Cookie = (web.headers["set-cookie"] as unknown as string[])
    .map((c) => c.split(";")[0])
    .join("; ");
  const Origin = process.env.APP_URL!;
  const verifier = randomUUID() + randomUUID(),
    challenge = createHash("sha256").update(verifier).digest("base64url");
  const agree = (headers: Record<string, string> = { Cookie, Origin }) =>
    call("post", "/v1/sessions/handoff").set(headers).send({ challenge });
  await agree({ Cookie }).expect(403);
  await agree({ Origin }).expect(401);
  await call("post", "/v1/sessions/handoff", who.token)
    .send({ challenge })
    .expect(403);
  const link = async () => {
    const { body } = await agree().expect(201);
    expect(body.url).toMatch(/^growthpilot:\/\/signin\?code=[a-f0-9]{64}$/);
    return new URL(body.url).searchParams.get("code")!;
  };
  const finish = (code: string, proof = verifier) =>
    call("post", "/v1/sessions/browser").send({
      code,
      verifier: proof,
      device: { ...device, name: "Second phone" },
    });
  // Another app that caught the link cannot use it, and the link is gone.
  const caught = await link();
  await finish(caught, randomUUID() + randomUUID()).expect(401);
  await finish(caught).expect(401);
  const code = await link(),
    { body } = await finish(code).expect(201);
  expect(body.user.email).toBe(who.email);
  await finish(code).expect(401);
  expect(
    (await call("get", "/v1/sessions/current", body.token).expect(200)).body
      .device.name,
  ).toBe("Second phone");
  await call("delete", "/v1/sessions/current", body.token).expect(200);
  await call("get", "/v1/sessions/current", body.token).expect(401);
  // Signing out on the website also ends a link that is still on its way.
  const late = await link();
  await call("post", "/api/auth/sign-out").set({ Cookie, Origin }).expect(200);
  await finish(late).expect(401);
});
it("lists the devices of one person and signs a single one out", async () => {
  const who = await phone(),
    other = await phone();
  const { body: second } = await signIn(who).expect(201);
  const web = await call("post", "/api/auth/sign-in/email")
    .set("User-Agent", "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537")
    .send({ email: who.email, password: who.password })
    .expect(200);
  expect(web.headers["set-cookie"]).toBeTruthy();
  const { body: list } = await call("get", "/v1/sessions", who.token).expect(
    200,
  );
  expect(list).toHaveLength(3);
  expect(list.filter((s: { current: boolean }) => s.current)).toMatchObject([
    { app: true, name: device.name },
  ]);
  expect(list).toContainEqual(
    expect.objectContaining({ app: false, name: "Chrome on Windows" }),
  );
  expect(JSON.stringify(list)).not.toContain("token");
  const { rows } = await admin.query(
    'SELECT s.id FROM "session" s JOIN app_devices d ON d.session_id=s.id WHERE d.user_id=$1',
    [other.id],
  );
  await call("delete", "/v1/sessions/" + rows[0].id, who.token).expect(404);
  const mine = list.find(
    (s: { app: boolean; current: boolean }) => s.app && !s.current,
  );
  await call("delete", "/v1/sessions/" + mine.id, who.token).expect(200);
  await call("get", "/v1/sessions/current", second.token).expect(401);
  await call("delete", "/v1/sessions/current", who.token).expect(200);
  await call("get", "/v1/sessions/current", who.token).expect(401);
  await call("get", "/v1/sessions/current", other.token).expect(200);
  expect(
    (await admin.query("SELECT 1 FROM app_devices WHERE user_id=$1", [who.id]))
      .rowCount,
  ).toBe(0);
});
it("keeps the origin rule for every request that carries a cookie", async () => {
  const who = await phone();
  const web = await call("post", "/api/auth/sign-in/email")
    .send({ email: who.email, password: who.password })
    .expect(200);
  const cookie = (web.headers["set-cookie"] as unknown as string[])
    .map((c) => c.split(";")[0])
    .join("; ");
  const write = (headers: Record<string, string>) =>
    call("post", "/v1/workspaces").set(headers).send(business);
  await write({ Cookie: cookie }).expect(403);
  await write({ Cookie: cookie, Origin: "https://evil.example" }).expect(403);
  await call("post", "/api/auth/sign-out")
    .set({ Cookie: cookie, Origin: "https://evil.example" })
    .send({})
    .expect(403);
  await call("post", "/api/auth/revoke-other-sessions")
    .set({ Cookie: cookie })
    .send({})
    .expect(403);
  // A wrong token does not fall back to the cookie.
  await write({ Cookie: cookie, Authorization: "Bearer " + "x".repeat(60) });
  await call("get", "/v1/workspaces")
    .set({ Cookie: cookie, Authorization: "Bearer " + "x".repeat(60) })
    .expect(401);
  await write({ Cookie: cookie, Origin: process.env.APP_URL! }).expect(201);
});
it("names the reason of a refusal in one shape", async () => {
  const none = await call("get", "/v1/workspaces").expect(401);
  expect(none.body).toEqual({
    statusCode: 401,
    code: "sign_in_required",
    retryable: false,
    message: "Unauthorized",
  });
  const { token } = await phone();
  const bad = await call("post", "/v1/workspaces", token)
    .send({ name: "", city: "Tampa" })
    .expect(400);
  expect(bad.body).toMatchObject({
    code: "invalid_fields",
    fields: expect.arrayContaining(["name", "timezone"]),
  });
  expect(
    (await call("get", "/v1/nothing-here", token).expect(404)).body,
  ).toMatchObject({ code: "not_found", retryable: false });
  const broken = await call("post", "/v1/workspaces", token)
    .set("Content-Type", "application/json")
    .send("{")
    .expect(400);
  expect(broken.body).toMatchObject({ code: "invalid_request" });
});
it("answers a repeated write once more without doing it again", async () => {
  const { token } = await phone(),
    other = await phone(),
    key = randomUUID();
  const first = await createWorkspace(token, key).expect(201);
  const again = await createWorkspace(token, key).expect(201);
  expect(again.body).toEqual(first.body);
  expect(again.headers["idempotency-replayed"]).toBe("true");
  expect(first.headers).not.toHaveProperty("idempotency-replayed");
  const count = async (t: string) =>
    (await call("get", "/v1/workspaces", t).expect(200)).body.length;
  expect(await count(token)).toBe(1);
  expect(
    (await createWorkspace(token, key, "Another").expect(409)).body,
  ).toMatchObject({ code: "idempotency_mismatch", retryable: false });
  // Keys of two people never meet.
  await createWorkspace(other.token, key).expect(201);
  expect(await count(other.token)).toBe(1);
  expect(
    (await createWorkspace(token, "short").expect(400)).body,
  ).toMatchObject({ code: "invalid_idempotency_key" });
  // A refused request leaves its key free.
  const next = randomUUID();
  // The trial covers one workspace. More of them need a paid plan.
  expect(
    (await createWorkspace(token, next, "Second").expect(403)).body,
  ).toMatchObject({ code: "plan_needed", retryable: false });
  await paidPlan(first.body.id);
  await createWorkspace(token, next, "").expect(400);
  await createWorkspace(token, next, "Second").expect(201);
  expect(await count(token)).toBe(2);
  // Two taps at the same moment create one workspace.
  const both = await Promise.all(
    [1, 2].map(() => createWorkspace(token, key + "x", "Third")),
  );
  expect(both.map((r) => r.status).sort()).toEqual(
    both.some((r) => r.status === 409) ? [201, 409] : [201, 201],
  );
  expect(await count(token)).toBe(3);
  for (const k of await redis.keys("once:*"))
    expect(await redis.get(k)).not.toContain(first.body.id);
});
it("never keeps a sign-in answer", async () => {
  const who = await person(),
    key = randomUUID();
  const send = () => signIn(who).set("Idempotency-Key", key).expect(201);
  expect((await send()).body.token).not.toBe((await send()).body.token);
});
// One owner with a workspace, a client who decides, and posts that wait.
async function agency() {
  const boss = await phone(),
    client = await phone();
  const { body } = await createWorkspace(boss.token).expect(201);
  const wid = body.id as string,
    at = "/v1/workspaces/" + wid;
  const { rows } = await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'reviewer') RETURNING id",
    [wid, client.id],
  );
  const { campaign } = await website(admin, wid);
  return { boss, client, wid, at, seat: rows[0].id as string, campaign };
}
it("gives the first screen in one short answer", async () => {
  const { boss, client, wid, at, seat, campaign } = await agency();
  const [first] = await openReviews(admin, wid, campaign, seat, [
    fixturePost("Facebook", 0),
    fixturePost("LinkedIn", 1),
  ]);
  await admin.query("UPDATE reviews SET state='approved' WHERE id=$1", [first]);
  await admin.query(
    "INSERT INTO publications(workspace_id,review_id,actor,status,local,timezone,due_utc) VALUES($1,$2,$3,'scheduled','2030-01-31T09:00','UTC','2030-01-31T09:00Z')",
    [wid, first, boss.id],
  );
  const { body: mine } = await call("get", at + "/home", boss.token).expect(
    200,
  );
  expect(mine).toMatchObject({
    name: "Harbor Wash",
    role: "owner",
    readOnly: false,
    waiting: 0,
    tasks: { today: 0, overdue: 0 },
    next: [{ review: first, title: "Post 1", status: "scheduled" }],
  });
  const { body: theirs } = await call("get", at + "/home", client.token).expect(
    200,
  );
  expect(theirs).toMatchObject({
    role: "reviewer",
    waiting: 1,
    tasks: null,
    leads: null,
    issues: [],
  });
  const range = (from: string, to: string) =>
    call("get", at + "/schedule?from=" + from + "&to=" + to, boss.token);
  expect((await range("2030-01-31", "2030-01-31").expect(200)).body).toEqual({
    items: mine.next,
  });
  expect((await range("2030-02-01", "2030-02-28").expect(200)).body).toEqual({
    items: [],
  });
  await range("2030-01-01", "2030-04-01").expect(400);
  await range("2030-02-01", "2030-01-01").expect(400);
  await call("get", at + "/home", (await phone()).token).expect(404);
});
it("pages through approvals and offers only what this person may do", async () => {
  const { boss, client, wid, at, seat, campaign } = await agency();
  const ids = await openReviews(
    admin,
    wid,
    campaign,
    seat,
    [0, 1, 2, 3, 4].map((n) => fixturePost("Facebook", n)),
  );
  // All five share one time, so the ID has to keep their order.
  await admin.query(
    "UPDATE reviews SET updated_at=now() WHERE workspace_id=$1",
    [wid],
  );
  const page = async (cursor = "", view = "waiting", token = client.token) =>
    (
      await call(
        "get",
        at +
          "/approvals?limit=2&view=" +
          view +
          (cursor ? "&cursor=" + cursor : ""),
        token,
      ).expect(200)
    ).body;
  const first = await page();
  expect(first.items).toHaveLength(2);
  expect(first.items[0]).toMatchObject({
    version: 1,
    state: "in_review",
    channel: "Facebook",
    image: false,
    comments: 0,
    planned: expect.stringMatching(/^2027-01-0\dT09:00$/),
  });
  // A decision on the last item must not repeat or skip the next ones.
  const last = first.items[1].id;
  const decide = (id: string, action: string, version: number, extra = {}) =>
    call("post", at + "/reviews", client.token).send({
      id,
      version,
      action,
      ...extra,
    });
  await decide(last, "approve", 1).expect(201);
  const second = await page(first.nextCursor),
    third = await page(second.nextCursor);
  expect(third.nextCursor).toBeNull();
  const seen = [...first.items, ...second.items, ...third.items].map(
    (r: { id: string }) => r.id,
  );
  expect([...seen].sort()).toEqual([...ids].sort());
  expect((await page("", "decided")).items).toMatchObject([
    { id: last, state: "approved" },
  ]);
  expect((await page("", "waiting", boss.token)).items).toEqual([]);
  const open = async (id: string, token = client.token) =>
    (await call("get", at + "/approvals/" + id, token).expect(200)).body;
  expect((await open(last)).actions).toEqual(["revoke"]);
  const id = seen[0]!;
  expect(await open(id)).toMatchObject({
    image: null,
    caption: "A fixture post.",
    actions: ["approve", "changes_requested", "reject", "comment"],
  });
  // The owner did not get this item for a decision.
  expect((await open(id, boss.token)).actions).toEqual(["comment"]);
  await decide(id, "comment", 1, { text: "Change the title" }).expect(201);
  const talked = await open(id);
  expect(talked).toMatchObject({
    version: 2,
    actions: ["changes_requested", "reject", "comment", "resolve"],
    comments: [{ by: "You", text: "Change the title", open: true }],
  });
  const stale = await decide(id, "approve", 1).expect(409);
  expect(stale.body).toMatchObject({ code: "conflict", retryable: false });
  await call("get", at + "/approvals/" + id, (await phone()).token).expect(404);
  await call("get", at + "/approvals?cursor=1.2", client.token).expect(400);
  await call("get", at + "/approvals?limit=51", client.token).expect(400);
});
it("keeps the comment that comes with a decision", async () => {
  const { boss, client, wid, at, seat, campaign } = await agency();
  const ids = await openReviews(
    admin,
    wid,
    campaign,
    seat,
    [0, 1, 2, 3].map((n) => fixturePost("Facebook", n)),
  );
  const decide = (id: string, action: string, version: number, extra = {}) =>
    call("post", at + "/reviews", client.token).send({
      id,
      version,
      action,
      ...extra,
    });
  const open = async (id: string) =>
    (await call("get", at + "/approvals/" + id, boss.token).expect(200)).body;
  const [changed, rejected, answered, plain] = ids as [
    string,
    string,
    string,
    string,
  ];
  await decide(changed, "changes_requested", 1, {
    text: " Use the new logo ",
  }).expect(201);
  expect(await open(changed)).toMatchObject({
    version: 2,
    state: "changes_requested",
    comments: [{ text: "Use the new logo", open: true }],
  });
  await decide(rejected, "reject", 1, { text: "Wrong season" }).expect(201);
  expect(await open(rejected)).toMatchObject({
    state: "rejected",
    comments: [{ text: "Wrong season" }],
  });
  // The text can also answer an open comment. A closed one takes no answer.
  await decide(answered, "comment", 1, { text: "Is the price right?" }).expect(
    201,
  );
  const parent = (await open(answered)).comments[0].id as string;
  await decide(answered, "changes_requested", 2, {
    text: "No, it is 80",
    parent: randomUUID(),
  }).expect(409);
  await decide(answered, "changes_requested", 2, {
    text: "No, it is 80",
    parent,
  }).expect(201);
  expect((await open(answered)).comments).toMatchObject([
    { text: "Is the price right?", parent: null },
    { text: "No, it is 80", parent },
  ]);
  // Nothing typed, nothing added.
  await decide(plain, "reject", 1, { text: "  " }).expect(201);
  expect((await open(plain)).comments).toEqual([]);
  // The team hears of the decision once, and not of a second comment.
  const { rows } = await admin.query(
    "SELECT kind,count(*)::int AS n FROM notices WHERE workspace_id=$1 AND user_id=$2 AND review_id=ANY($3::uuid[]) GROUP BY kind ORDER BY kind",
    [wid, boss.id, [changed, rejected]],
  );
  expect(rows).toEqual([
    { kind: "changes_requested", n: 1 },
    { kind: "rejected", n: 1 },
  ]);
});
it("hides an item that was sent to somebody else", async () => {
  const { client, wid, at, campaign } = await agency();
  const { rows } = await admin.query(
    "SELECT id FROM memberships WHERE workspace_id=$1 AND role='owner'",
    [wid],
  );
  const [id] = await openReviews(admin, wid, campaign, rows[0].id, [
    fixturePost("Facebook", 0),
  ]);
  await call("get", at + "/approvals/" + id, client.token).expect(404);
  expect(
    (await call("get", at + "/approvals", client.token).expect(200)).body.items,
  ).toEqual([]);
});
it("sends a small picture for a small screen", async () => {
  const { client, wid, at, seat, campaign, boss } = await agency();
  const photo = await sharp({
    create: { width: 1300, height: 1300, channels: 3, background: "#3b82f6" },
  })
    .png()
    .toBuffer();
  const { rows } = await admin.query(
    "INSERT INTO studio_assets(workspace_id,campaign_id,author,rights,image) VALUES($1,$2,$3,true,$4) RETURNING id",
    [wid, campaign, boss.id, photo],
  );
  const asset = rows[0].id as string;
  const [id] = await openReviews(admin, wid, campaign, seat, [
    {
      ...fixturePost("Facebook", 0),
      assetIds: [asset],
      graphic: {
        photo: asset,
        logo: null,
        color: "#112233",
        alt: "A blue square",
        x: 50,
        y: 50,
        zoom: 1,
        layout: "square",
      },
    },
  ]);
  const { body } = await call(
    "get",
    at + "/approvals/" + id,
    client.token,
  ).expect(200);
  const studio = at + "/campaigns/" + campaign + "/studio";
  const text = await call("get", studio + "/demo/cta", boss.token).expect(200);
  expect(text.headers["content-type"]).toContain("text/plain");
  expect(text.text).toContain("Local demo preview");
  const rendered = await call("post", studio + "/render", boss.token)
    .send({
      photo: asset,
      logo: null,
      color: "#112233",
      alt: "A blue square",
      x: 50,
      y: 50,
      zoom: 1,
      layout: "square",
    })
    .expect(201);
  expect(rendered.headers["content-type"]).toBe("image/png");
  expect((await sharp(rendered.body).metadata()).format).toBe("png");
  const full = await call("get", body.image, client.token).expect(200);
  expect(full.headers["content-type"]).toBe("image/png");
  const small = await call(
    "get",
    body.image + "?width=320",
    client.token,
  ).expect(200);
  expect(small.headers["content-type"]).toBe("image/jpeg");
  expect(await sharp(small.body).metadata()).toMatchObject({
    format: "jpeg",
    width: 320,
    height: 320,
  });
  await call("get", body.image + "?width=5000", client.token).expect(400);
  await call("get", body.image + "?width=320").expect(401);
});
it("keeps an uploaded picture in the private storage and explains a failure", async () => {
  const { client, wid, at, seat, campaign, boss } = await agency();
  const store = await bucket();
  const place = (over: Record<string, string>) => {
    for (const [k, v] of Object.entries(over)) vi.stubEnv(k, v);
  };
  const photo = await sharp({
    create: { width: 1300, height: 1300, channels: 3, background: "#3b82f6" },
  })
    .jpeg()
    .toBuffer();
  const studio = at + "/campaigns/" + campaign + "/studio";
  const upload = (file = photo, token = boss.token) =>
    call("post", studio + "/assets", token)
      .field("rights", "true")
      .attach("image", file, "photo.jpg");
  const rows = async () =>
    (
      await admin.query(
        "SELECT id,image IS NULL AS outside,object_key,digest FROM studio_assets WHERE workspace_id=$1 ORDER BY created_at",
        [wid],
      )
    ).rows;
  try {
    place(store.env);
    const { body } = await upload().expect(201);
    const [saved] = await rows();
    expect(saved).toMatchObject({ id: body.id, outside: true });
    const file = store.files.get(saved.object_key)!;
    expect(createHash("sha256").update(file).digest("hex")).toBe(saved.digest);
    expect((await sharp(file).metadata()).format).toBe("png");
    // The answer never names the storage.
    expect(JSON.stringify(body)).not.toContain(saved.object_key);
    const graphic = {
      photo: body.id as string,
      logo: body.id as string,
      color: "#112233",
      alt: "A blue square",
      x: 50,
      y: 50,
      zoom: 1,
      layout: "square" as const,
    };
    const render = () =>
      call("post", studio + "/render", boss.token).send(graphic);
    expect(
      (await sharp((await render().expect(201)).body).metadata()).width,
    ).toBe(1080);
    const [id] = await openReviews(admin, wid, campaign, seat, [
      { ...fixturePost("Facebook", 0), assetIds: [body.id], graphic },
    ]);
    const look = () =>
      call("get", at + "/reviews/" + id + "/image?width=320", client.token);
    await look().expect(200);
    await upload(photo, client.token).expect(403);
    await upload(Buffer.from("no picture")).expect(400);
    // While the storage is away, nothing is half saved and the phone may retry.
    store.fail(2);
    const away = await upload().expect(503);
    expect(away.body).toEqual({
      statusCode: 503,
      code: "unavailable",
      retryable: true,
      message: "The picture storage did not answer. Try again in a moment.",
    });
    expect(await rows()).toHaveLength(1);
    store.fail(4);
    await render().expect(503);
    store.fail(4);
    await look().expect(503);
    await look().expect(200);
    // An exchanged file is never shown as the approved one.
    store.files.set(saved.object_key, photo);
    expect((await look().expect(409)).body.retryable).toBe(false);
    store.files.set(saved.object_key, file);
    place({ MEDIA_STORE: "database" });
    await look().expect(200);
    await upload().expect(201);
    expect((await rows()).map((r) => r.outside)).toEqual([true, false]);
  } finally {
    for (const name of Object.keys(store.env)) vi.stubEnv(name, "");
    await store.close();
  }
});
it("pages through notices and marks single ones as read", async () => {
  const { boss, wid, at } = await agency();
  await admin.query(
    "INSERT INTO notices(workspace_id,user_id,kind,title) SELECT $1,$2,'task','Task '||n FROM generate_series(1,5) n",
    [wid, boss.id],
  );
  const read = async (query = "") =>
    (await call("get", at + "/notices" + query, boss.token).expect(200)).body;
  const one = await read("?limit=2"),
    two = await read("?limit=2&cursor=" + one.nextCursor),
    three = await read("?limit=2&cursor=" + two.nextCursor);
  expect(three.nextCursor).toBeNull();
  const ids = [one, two, three].flatMap((p) =>
    p.items.map((n: { id: string }) => n.id),
  );
  expect(new Set(ids).size).toBe(5);
  const settle = (body: object) =>
    call("post", at + "/notices", boss.token).send(body);
  await settle({ action: "read", ids: [ids[4]] }).expect(201);
  expect(await read()).toMatchObject({ unread: 4, nextCursor: null });
  await settle({ action: "read", ids: [] }).expect(400);
  await settle({ action: "read" }).expect(201);
  expect((await read()).unread).toBe(0);
});
it("tells an app about versions, stores and links before sign-in", async () => {
  const { body } = await call("get", "/v1/app").expect(200);
  expect(body).toMatchObject({
    minimum: { ios: "0", android: "0" },
    scheme: "growthpilot",
    push: false,
    signUp: "open",
  });
  await call("get", "/v1/app/links/ios").expect(404);
  await call("get", "/v1/app/links/android").expect(404);
  const print = Array(32).fill("AB").join(":");
  vi.stubEnv("APP_MIN_IOS", "2.1.0");
  vi.stubEnv("IOS_APP_ID", "ABCDE12345.com.example.growthpilot");
  vi.stubEnv("ANDROID_PACKAGE", "com.example.growthpilot");
  vi.stubEnv("ANDROID_CERT_SHA256", print);
  expect((await call("get", "/v1/app")).body.minimum.ios).toBe("2.1.0");
  expect(
    (await call("get", "/v1/app/links/ios").expect(200)).body,
  ).toMatchObject({
    applinks: { details: [{ components: [{ "/": "/workspace/*" }] }] },
  });
  const { body: android } = await call("get", "/v1/app/links/android").expect(
    200,
  );
  expect(android[0].target.sha256_cert_fingerprints).toEqual([print]);
});
it("stores a push address only while push is on, and for one phone", async () => {
  const who = await phone(),
    next = await phone(),
    push = "ExponentPushToken[" + randomUUID().replaceAll("-", "") + "]";
  const update = (token: string, body = {}) =>
    call("put", "/v1/sessions/current/device", token).send({
      ...device,
      push,
      ...body,
    });
  expect(
    (await update(who.token, { version: "1.3.0" }).expect(200)).body,
  ).toMatchObject({ push: false, device: { version: "1.3.0" } });
  vi.stubEnv("PUSH_LIVE", "true");
  vi.stubEnv("EXPO_ACCESS_TOKEN", "test-only");
  expect((await update(who.token).expect(200)).body.push).toBe(true);
  // The same phone signs in as somebody else.
  expect((await update(next.token).expect(200)).body.push).toBe(true);
  const state = async (token: string) =>
    (await call("get", "/v1/sessions/current", token).expect(200)).body.push;
  expect(await state(who.token)).toBe(false);
  expect(await state(next.token)).toBe(true);
  await update(next.token, { push: null }).expect(200);
  expect(await state(next.token)).toBe(false);
  await update(who.token, { push: "https://evil.example" }).expect(400);
  vi.stubEnv("PUSH_LIVE", "false");
});
it("connects a channel from the app without a browser session", async () => {
  const { boss, wid } = await agency(),
    stranger = await phone();
  const start = async (token: string) => {
    const { body } = await call("post", "/v1/facebook/" + wid + "/start", token)
      .send({ simulated: true })
      .expect(201);
    const url = new URL(body.url);
    return url.pathname + url.search;
  };
  const collect = (token: string, ticket: string) =>
    call("post", "/v1/connect", token).send({ ticket });
  const back = async (path: string) => {
    const { headers } = await call("get", path).expect(303);
    const url = new URL(headers.location!);
    expect(url.protocol + "//" + url.host).toBe("growthpilot://connect");
    return url.searchParams.get("ticket")!;
  };
  const searchStart = await call(
    "post",
    "/v1/google-search/" + wid + "/start",
    boss.token,
  )
    .send({ simulated: true })
    .expect(201);
  const search = new URL(searchStart.body.url);
  expect(await back(search.pathname + search.search)).toMatch(/^[a-f0-9]{64}$/);
  const path = await start(boss.token),
    ticket = await back(path);
  await call("get", path).expect(401);
  // A ticket is worth nothing to anybody else, and only once to its owner.
  await collect(stranger.token, ticket).expect(403);
  await collect(boss.token, ticket).expect(400);
  const { body: again } = await signIn(boss).expect(201);
  const second = await back(await start(boss.token));
  await collect(again.token, second).expect(403);
  const done = await collect(
    boss.token,
    await back(await start(boss.token)),
  ).expect(201);
  expect(done.body).toEqual({
    workspace: wid,
    channel: "Facebook",
    notice: "",
  });
  const { body: state } = await call("get", "/v1/facebook/" + wid, boss.token);
  expect(state.options.length).toBeGreaterThan(0);
  const refused = (await start(boss.token)).replace(
    "code=demo",
    "error=denied",
  );
  expect(
    (await collect(boss.token, await back(refused)).expect(201)).body.notice,
  ).toContain("denied");
});
it("documents the answers of routes that need a provider", async () => {
  const { boss, wid, at } = await agency();
  const fields = {
    goal: "Quote requests",
    start: "",
    time: "",
    cta: "",
    ...Object.fromEntries(channels.map((c) => [c, 0])),
  };
  // The model schema has no space in a field name.
  const { "Google Business": GoogleBusiness, ...rest } = fields as Record<
      string,
      unknown
    >,
    raw = { ...rest, GoogleBusiness };
  vi.stubEnv("PLANNER_LIVE", "true");
  // Every run of this day adds to the same count.
  vi.stubEnv("AI_DAILY_CENTS", "1000");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  const model = vi.fn(async () =>
    Response.json({
      usage: { input_tokens: 40, output_tokens: 16 },
      output: [{ type: "message", content: [{ text: JSON.stringify(raw) }] }],
    }),
  );
  vi.stubGlobal("fetch", model);
  const ask = () =>
    call("post", at + "/campaigns/interpret", boss.token)
      .send({ command: "Four Facebook posts for quote requests" })
      .expect(201);
  expect((await ask()).body).toMatchObject({ fields, tokens: 56 });
  expect((await ask()).body).toMatchObject({ cached: true });
  expect(model).toHaveBeenCalledTimes(1);
  vi.unstubAllGlobals();
  vi.stubEnv("PLANNER_LIVE", "false");
  const key = randomUUID(),
    time = String(Math.floor(Date.now() / 1000));
  vi.stubEnv("INBOX_TEST_ENABLED", "true");
  vi.stubEnv("INBOX_TEST_WORKSPACE", wid);
  vi.stubEnv("INBOX_TEST_KEY", key);
  const body = JSON.stringify({
    workspace: wid,
    message: {
      action: "receive",
      event: randomUUID(),
      conversation: randomUUID(),
      channel: "facebook",
      sender: "Local test",
      body: "Can we book a call?",
    },
  });
  await call("post", at + "/inbox/webhook")
    .set("Content-Type", "application/json")
    .set("x-gp-time", time)
    .set("x-gp-signature", sign(body, time, key))
    .send(body)
    .expect(201);
  vi.stubEnv("INBOX_TEST_ENABLED", "false");
  await call("post", at + "/reviews/wordpress/disconnect", boss.token)
    .send({})
    .expect(201);
  const sheet = await call(
    "get",
    at + "/insights/export?from=2026-12-01&to=2026-12-30",
    boss.token,
  ).expect(200);
  expect(sheet.headers["content-type"]).toContain("text/csv");
  expect(sheet.headers["content-disposition"]).toContain(
    "insights-2026-12-01-2026-12-30.csv",
  );
});
it("protects a brand fact updated from a phone with the quoted revision", async () => {
  const { boss, at } = await agency();
  const data = (await call("get", at + "/brand", boss.token).expect(200)).body;
  const fact = data.facts[0];
  expect(fact).toBeTruthy();
  const key = randomUUID();
  const edit = (rev: number, k: string) =>
    call("patch", at + "/facts/" + fact.id, boss.token)
      .set("If-Match", '"' + rev + '"')
      .set("Idempotency-Key", k)
      .send({ action: "edit", value: "Mobile revision" });
  await edit(fact.revision, key).expect(200, { revision: fact.revision + 1 });
  expect(
    (await edit(fact.revision, key).expect(200)).headers[
      "idempotency-replayed"
    ],
  ).toBe("true");
  expect((await edit(fact.revision + 1, key).expect(409)).body.code).toBe(
    "idempotency_mismatch",
  );
  expect(
    (await edit(fact.revision, randomUUID()).expect(412)).body,
  ).toMatchObject({ code: "precondition_failed", retryable: false });
});
it("keeps retries within the original session and workspace role", async () => {
  const { at, wid, client } = await agency();
  const key = randomUUID();
  const repeat = (token: string) =>
    call("post", at + "/notices", token)
      .set("Idempotency-Key", key)
      .send({ action: "read" });
  await repeat(client.token).expect(201);
  expect(
    (await repeat(client.token).expect(201)).headers["idempotency-replayed"],
  ).toBe("true");
  const login = await signIn(client).expect(201);
  const changed = await repeat(login.body.token).expect(409);
  expect(changed.body).toMatchObject({
    code: "already_done",
    retryable: false,
  });
  await admin.query(
    "UPDATE memberships SET role='viewer' WHERE workspace_id=$1 AND user_id=$2",
    [wid, client.id],
  );
  expect((await repeat(client.token).expect(409)).body).toMatchObject({
    code: "already_done",
    retryable: false,
  });
});
it("compares local sandbox webhook responses for first delivery and duplicate", async () => {
  const { token } = await phone();
  const wid = (await createWorkspace(token).expect(201)).body.id;
  const path = "/v1/workspaces/" + wid + "/billing";
  await call("post", path, token)
    .send({ action: "checkout", plan: "solo", sequence: 0 })
    .expect(201);
  const { checkout } = (await call("get", path, token).expect(200)).body;
  await call("post", path, token)
    .send({
      action: "confirm",
      checkout: checkout.id,
      sequence: 0,
      delay: true,
    })
    .expect(201);
  const event = (
    await admin.query(
      "SELECT provider_state FROM subscriptions WHERE workspace_id=$1",
      [wid],
    )
  ).rows[0].provider_state;
  const body = JSON.stringify(event);
  const notify = (key: string) =>
    call("post", "/v1/billing/sandbox/webhook")
      .set("Content-Type", "application/json")
      .set("x-signature", billingSign(Buffer.from(body), key))
      .send(body);
  await notify("wrong").expect(403);
  await notify(localKey).expect(201, { result: "applied" });
  await notify(localKey).expect(201, { result: "duplicate" });
  expect((await call("get", path, token)).body.invoices).toHaveLength(1);
});
it("keeps pasted text and refuses impossible values without a server error", async () => {
  const { token } = await phone(),
    { body } = await createWorkspace(token).expect(201),
    base = "/v1/workspaces/" + body.id;
  // Text from a PDF often carries characters that nobody can see.
  await call("post", base + "/ideas", token)
    .send({
      action: "create",
      title: "Clean\u0000 gutters",
      note: "cut \ud83d here",
      tags: [],
    })
    .expect(201);
  const { text } = await call("get", base + "/ideas", token).expect(200);
  expect(text).toContain('"Clean gutters"');
  expect(text).toContain("cut \ufffd here");
  await call("get", base + "/search?q=Clean%00%20gutters", token).expect(200);
  await call("get", "/v1/workspaces?q=a%00b", token).expect(200);
  for (const range of ["from=NaN&to=x", "from=&to=2027-01-01"])
    for (const page of ["/economics?", "/insights?", "/insights/export?"])
      await call("get", base + page + range, token).expect(400);
  const { body: refused } = await call("post", base + "/tasks/status", token)
    .send({ action: "finish", id: randomUUID(), revision: 99999999999 })
    .expect(400);
  expect(refused.field).toBe("revision");
  // An old tab can still ask for a workspace that is gone.
  const gone = "/v1/workspaces/" + randomUUID() + "/journeys/mine";
  await call("get", gone, token).expect(404);
});
it("reads a business side by side, and lets a change wait for its turn", async () => {
  const { token } = await phone(),
    { body } = await createWorkspace(token).expect(201),
    base = "/v1/workspaces/" + body.id;
  // Another page of the same business is still being read. A connection of its
  // own holds the lock, because Prisma ends a transaction after five seconds.
  const other = await admin.connect();
  await other.query("BEGIN");
  await other.query(
    "SELECT pg_advisory_xact_lock_shared(hashtextextended($1,0))",
    [body.id],
  );
  let saved = false,
    change: Promise<number> | undefined;
  try {
    // With a lock for one reader only, this answer could not come before the commit.
    const answer = await Promise.race([
      call("get", base + "/ideas", token).then((r) => r.status),
      new Promise((done) => setTimeout(() => done("still waiting"), 8000)),
    ]);
    expect(answer).toBe(200);
    // The change starts after that read. Whoever reads later stands behind it,
    // so that a busy business can still save.
    change = call("post", base + "/ideas", token)
      .send({ action: "create", title: "Autumn offer", note: "", tags: [] })
      .then((r) => ((saved = true), r.status));
    await expect
      .poll(
        async () =>
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM pg_locks l JOIN pg_database d ON d.oid=l.database WHERE d.datname=current_database() AND l.locktype='advisory' AND NOT l.granted",
            )
          ).rows[0].n,
        { timeout: 8000 },
      )
      .toBe(1);
    expect(saved).toBe(false);
  } finally {
    await other.query("COMMIT");
    other.release();
  }
  expect(await change).toBe(201);
}, 20000);
it("opens Billing for the first time in several tabs at once", async () => {
  const { token } = await phone(),
    { body } = await createWorkspace(token).expect(201);
  const answers = await Promise.all(
    Array.from({ length: 8 }, () =>
      call("get", "/v1/workspaces/" + body.id + "/billing", token),
    ),
  );
  expect(answers.map((r) => r.status)).toEqual(Array(8).fill(200));
});
it("tells the monitor how late the automatic work is, and nothing else", async () => {
  const { token } = await phone(),
    { body } = await createWorkspace(token).expect(201);
  await admin.query(
    "INSERT INTO automation_queue(workspace_id,kind,subject,next_at) VALUES($1,'waiting','late',now()-interval '20 minutes')",
    [body.id],
  );
  const [row] = await db.$queryRaw<
    { late: number }[]
  >`SELECT automation_lag() AS late`;
  expect(row!.late).toBeGreaterThanOrEqual(1200);
  await admin.query(
    "DELETE FROM automation_queue WHERE workspace_id=$1 AND subject='late'",
    [body.id],
  );
});
it("matched the document with every answer above", () => {
  const rows = readFileSync(log, "utf8").trim().split("\n");
  expect(rows.length).toBeGreaterThan(20);
  expect(rows.map((r) => JSON.parse(r)).filter((r) => !r.ok)).toEqual([]);
});
