import "dotenv/config";
import { randomUUID } from "node:crypto";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { AppModule } from "../apps/api/app";
import { pool } from "../apps/api/identity";
import { redis } from "../apps/api/limits";
import { configure } from "../apps/api/setup";
import { inbox } from "./helpers";
// Test addresses go to the local inbox. Real ones meet this stand-in for the
// mail server, so no email leaves the computer.
const server = vi.hoisted(() => ({ create: vi.fn(), send: vi.fn() }));
vi.mock("nodemailer", () => ({ createTransport: server.create }));
server.create.mockReturnValue({ sendMail: server.send });
let app: NestExpressApplication;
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
afterEach(() => {
  vi.stubEnv("SMTP_LIVE", "");
  server.send.mockReset();
  vi.restoreAllMocks();
  server.create.mockReturnValue({ sendMail: server.send });
});
afterAll(async () => {
  await app.close();
  vi.unstubAllEnvs();
});
let visitors = 0;
const post = (path: string, body: object) =>
  request(app.getHttpServer())
    .post("/api/auth/" + path)
    .set("X-Forwarded-For", "203.0.113." + ++visitors)
    .send(body);
const person = (email = randomUUID() + "@example.test") => ({
  name: "Ana",
  email,
  password: randomUUID(),
});
type Person = ReturnType<typeof person>;
const signUp = (who: Person) => post("sign-up/email", who).expect(200);
const signIn = ({ email, password }: Person) =>
  post("sign-in/email", { email, password });
const confirm = (who: Person, otp: string) =>
  post("email-otp/verify-email", { email: who.email, otp });
// Newest first.
async function received(who: Person) {
  const { messages } = (await (
    await fetch(inbox + "search?query=" + encodeURIComponent("to:" + who.email))
  ).json()) as { messages: { ID: string }[] };
  return Promise.all(
    messages.map(
      async ({ ID }) =>
        (await (await fetch(inbox + "message/" + ID)).json()).Text as string,
    ),
  );
}
const codeIn = (text = "") => /code is (\d{6})\b/.exec(text)?.[1] ?? "none";
const wrong = (code: string) => (code === "000000" ? "111111" : "000000");
const status = async () =>
  (await request(app.getHttpServer()).get("/api/auth/status").expect(200)).body;

it("confirms an address with the code or the link from one email", async () => {
  const ana = person();
  await signUp(ana);
  const [text] = await received(ana),
    code = codeIn(text);
  expect((await signIn(person(ana.email))).status).toBe(401);
  await confirm(ana, wrong(code)).expect(400);
  await confirm(person(), code).expect(400);
  await confirm(ana, code).expect(200);
  await confirm(ana, code).expect(400);
  await signIn(ana).expect(200);

  const ben = person();
  await signUp(ben);
  const link = /http:\S+verify-email\S+/.exec((await received(ben))[0]!)![0];
  expect(link).toContain(process.env.APP_URL);
  const { pathname, search } = new URL(link);
  await request(app.getHttpServer())
    .get(pathname + search)
    .expect(302);
  await signIn(ben).expect(200);
});
it("sends a new code to a person who signs up again, until the address is confirmed", async () => {
  const ana = person();
  await signUp(ana);
  const again = await signUp({ ...ana, password: randomUUID() });
  expect(again.body.token).toBeNull();
  const texts = await received(ana);
  expect(texts).toHaveLength(2);
  expect(texts[0]).toContain("already started an account");
  const [fresh, first] = texts.map(codeIn);
  if (first !== fresh) await confirm(ana, first!).expect(400);
  await confirm(ana, fresh!).expect(200);
  await signIn(ana).expect(200);
  await signUp(ana);
  expect(await received(ana)).toHaveLength(2);
});
it("sends another code on request and never tells who has an account", async () => {
  const ana = person(),
    stranger = person();
  await signUp(ana);
  const known = await post("send-verification-email", { email: ana.email }),
    unknown = await post("send-verification-email", { email: stranger.email });
  expect([known.status, known.body]).toEqual([unknown.status, unknown.body]);
  expect(await received(ana)).toHaveLength(2);
  expect(await received(stranger)).toEqual([]);
  // A sign-in before the confirmation sends the third one.
  expect((await signIn(ana).expect(403)).body.code).toBe("EMAIL_NOT_VERIFIED");
  // Nobody can fill the inbox of somebody else, and the last code still works.
  await signUp(ana);
  await post("send-verification-email", { email: ana.email }).expect(200);
  const texts = await received(ana);
  expect(texts).toHaveLength(3);
  await confirm(ana, codeIn(texts[0])).expect(200);
});
it("stops guessing", async () => {
  const ana = person();
  await signUp(ana);
  const code = codeIn((await received(ana))[0]);
  for (let i = 0; i < 3; i++) await confirm(ana, wrong(code)).expect(400);
  await confirm(ana, code).expect(403);
  await signIn(ana).expect(403);
});
it("puts no link to this computer into an email that leaves", async () => {
  vi.stubEnv("SMTP_LIVE", "true");
  for (const [name, value] of Object.entries({
    SMTP_HOST: "smtp.growthpilot-fixture.com",
    SMTP_USER: "user",
    SMTP_PASS: "private-value",
    SMTP_FROM: "accounts@growthpilot-fixture.com",
  }))
    vi.stubEnv(name, value);
  const logged = vi.spyOn(console, "log").mockImplementation(() => {});
  server.send.mockResolvedValue({ messageId: "<1@growthpilot-fixture.com>" });
  const ana = person(randomUUID() + "@growthpilot-fixture.com");
  await signUp(ana);
  expect(server.create.mock.calls[0]![1]).toEqual({
    from: { name: "GrowthPilot", address: "accounts@growthpilot-fixture.com" },
  });
  const { to, text } = server.send.mock.calls[0]![0];
  expect(to).toBe(ana.email);
  expect(text).not.toMatch(/127\.0\.0\.1|localhost|http/);
  // The log helps to find the email at the provider and names nobody.
  const line = logged.mock.calls.flat().join();
  expect(line).toContain("<1@growthpilot-fixture.com>");
  expect(line).not.toContain(ana.email);
  expect(line).not.toContain(codeIn(text));
  await confirm(ana, codeIn(text)).expect(200);
});
it("says when no email leaves at all, and stops saying it afterwards", async () => {
  vi.stubEnv("SMTP_LIVE", "true");
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  const ana = person(randomUUID() + "@growthpilot-fixture.com");
  // One refused address is no general problem.
  server.send.mockRejectedValueOnce({ responseCode: 550 });
  await signUp(ana);
  expect((await status()).mailIssue).toBe(false);
  server.send.mockRejectedValueOnce({ code: "EAUTH", responseCode: 535 });
  await post("send-verification-email", { email: ana.email }).expect(200);
  expect((await status()).mailIssue).toBe(true);
  expect(logged.mock.calls.flat().join()).toContain("verification email");
  expect(logged.mock.calls.flat().join()).not.toContain(ana.email);
  server.send.mockResolvedValueOnce({ messageId: "<2@fixture>" });
  await post("send-verification-email", { email: ana.email }).expect(200);
  expect((await status()).mailIssue).toBe(false);
  // Without Redis nothing counts the emails, so none is sent.
  vi.spyOn(redis, "eval").mockRejectedValueOnce(Error("down"));
  await signUp(person(randomUUID() + "@growthpilot-fixture.com"));
  expect(server.send).toHaveBeenCalledTimes(3);
  expect((await status()).mailIssue).toBe(true);
});
it("says when no reset email leaves, and names nobody in the log", async () => {
  const ana = person(randomUUID() + "@growthpilot-fixture.com");
  await signUp(ana);
  await confirm(ana, codeIn((await received(ana))[0])).expect(200);
  vi.stubEnv("SMTP_LIVE", "true");
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const sent = vi.spyOn(console, "log").mockImplementation(() => {});
  const forgot = (email = ana.email) =>
    post("request-password-reset", { email }).expect(200);
  // One refused address is no general problem.
  server.send.mockRejectedValueOnce({ responseCode: 550 });
  await forgot();
  expect((await status()).mailIssue).toBe(false);
  server.send.mockRejectedValueOnce({ code: "EAUTH", responseCode: 535 });
  const known = await forgot(),
    unknown = await forgot(randomUUID() + "@growthpilot-fixture.com");
  expect(known.body).toEqual(unknown.body);
  expect((await status()).mailIssue).toBe(true);
  expect(logged.mock.calls.flat().join()).toContain("reset email");
  server.send.mockResolvedValueOnce({ messageId: "<3@fixture>" });
  await forgot();
  expect((await status()).mailIssue).toBe(false);
  expect(sent.mock.calls.flat().join()).toContain("<3@fixture>");
  expect([logged, sent].flatMap((l) => l.mock.calls).join()).not.toMatch(
    new RegExp(ana.email + "|#reset="),
  );
});
it("sends one person only a few emails in an hour and in a day", async () => {
  const ana = person();
  await signUp(ana);
  const code = codeIn((await received(ana))[0]);
  await confirm(ana, code).expect(200);
  const ben = person();
  await signUp(ben);
  // Every step is a minute later. After 60 of them the hour has passed too.
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM "user" WHERE email=ANY($1)',
    [[ana.email, ben.email]],
  );
  const pass = async (longest: number) => {
    for (const { id } of rows)
      for (const key of await redis.keys("*:" + id))
        if ((await redis.ttl(key)) <= longest) await redis.del(key);
  };
  const minutes = async (count: number) => {
    for (let i = 0; i < count; i++) {
      await pass(60);
      await post("send-verification-email", { email: ben.email }).expect(200);
      await post("request-password-reset", { email: ana.email }).expect(200);
    }
  };
  await minutes(10);
  expect(await received(ben)).toHaveLength(6);
  // The confirmation counts on its own.
  expect(await received(ana)).toHaveLength(7);
  for (let hour = 0; hour < 4; hour++) {
    await pass(3600);
    await minutes(7);
  }
  const texts = await received(ben);
  expect(texts).toHaveLength(15);
  // Nobody can use up the resets of a customer for the rest of the day.
  const resets = (await received(ana)).filter((t) => t.includes("#reset="));
  expect(resets).toHaveLength(30);
  expect((await status()).mailIssue).toBe(false);
  // The last code and the last link still work.
  await confirm(ben, codeIn(texts[0])).expect(200);
  const link = /#reset=(\S+)/.exec(resets[0]!)![1]!;
  const fresh = randomUUID();
  await post("reset-password", {
    newPassword: fresh,
    token: decodeURIComponent(link),
  }).expect(200);
  await signIn({ ...ana, password: fresh }).expect(200);
}, 60000);
it("opens no other door with a code", async () => {
  const ana = person();
  for (const path of [
    "sign-in/email-otp",
    "forget-password/email-otp",
    "email-otp/send-verification-otp",
    "email-otp/check-verification-otp",
    "email-otp/request-password-reset",
    "email-otp/reset-password",
    "email-otp/request-email-change",
    "email-otp/change-email",
    "email-otp/get-verification-otp",
  ])
    await post(path, {
      email: ana.email,
      otp: "000000",
      type: "sign-in",
      password: ana.password,
    }).expect(404);
});
