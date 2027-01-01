import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createServer, type AddressInfo } from "node:net";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { AppModule } from "../apps/api/app";
import { configure } from "../apps/api/setup";
import { emailReceipt } from "../packages/contracts/email";
import { inbox } from "./helpers";
// Sends to the local inbox only. No address in here belongs to a person.
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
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
  for (const name of ["SMTP_LIVE", "EMAIL_API_USERS"]) vi.stubEnv(name, "");
});
afterAll(async () => {
  await app.close();
  await admin.end();
  vi.unstubAllEnvs();
});
let visitors = 0;
const post = (path: string, token = "") => {
  const req = request(app.getHttpServer())
    .post(path)
    .set("X-Forwarded-For", "198.51.100." + ++visitors);
  return token ? req.set("Authorization", "Bearer " + token) : req;
};
async function phone() {
  const email = randomUUID() + "@example.test",
    password = randomUUID();
  await post("/api/auth/sign-up/email")
    .send({ name: "Ana", email, password })
    .expect(200);
  await admin.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1', [
    email,
  ]);
  const { body } = await post("/v1/sessions")
    .send({
      email,
      password,
      device: { name: "Phone", platform: "ios", version: "1.0.0" },
    })
    .expect(201);
  return { email, token: body.token as string };
}
const received = async (subject: string) => {
  const { messages } = await (
    await fetch(
      inbox + "search?query=" + encodeURIComponent('subject:"' + subject + '"'),
    )
  ).json();
  return messages as { ID: string }[];
};
const write = (subject = "Receipt " + randomUUID()) => ({
  to: randomUUID() + "@example.test",
  subject,
  html: "<p>Tak for <b>købet</b></p>",
  text: "Tak for købet",
});
it("keeps the mail login of this computer out of every test", () => {
  for (const name of ["URL", "HOST", "USER", "PASS", "FROM", "LIVE"])
    expect(process.env["SMTP_" + name], name).toBeFalsy();
});
it("sends one email for a signed-in person and repeats no request", async () => {
  const { token } = await phone(),
    email = write(),
    key = randomUUID();
  const { body } = await post("/v1/emails", token)
    .set("Idempotency-Key", key)
    .send(email)
    .expect(200);
  expect(emailReceipt.parse(body)).toMatchObject({ live: false });
  const again = await post("/v1/emails", token)
    .set("Idempotency-Key", key)
    .send(email)
    .expect(200);
  expect(again.body).toEqual(body);
  expect(await received(email.subject)).toHaveLength(1);
  const kept = await (await fetch(inbox + "message/" + body.id)).json();
  expect(kept).toMatchObject({
    To: [{ Address: email.to }],
    Subject: email.subject,
  });
  expect(kept.HTML).toContain("<b>købet</b>");
  expect(kept.Text.trim()).toBe(email.text);
});
it("refuses strangers, other websites and incomplete messages", async () => {
  const { token } = await phone(),
    email = write();
  await post("/v1/emails").send(email).expect(403);
  await post("/v1/emails")
    .set("Origin", process.env.APP_URL!)
    .send(email)
    .expect(401);
  await post("/v1/emails")
    .set("Origin", "https://other.example")
    .send(email)
    .expect(403);
  for (const [field, body] of [
    ["to", { ...email, to: undefined }],
    ["to", { ...email, to: "nobody" }],
    ["subject", { ...email, subject: "" }],
    ["text", { ...email, html: undefined, text: undefined }],
  ] as const)
    expect(
      (await post("/v1/emails", token).send(body).expect(400)).body,
    ).toMatchObject({ code: "invalid_fields", field, retryable: false });
  const nothing = await post("/v1/emails", token).send({}).expect(400);
  expect(nothing.body.fields).toEqual(["to", "subject", "text"]);
  const list = await post("/v1/emails", token).send([]).expect(400);
  expect(list.body.code).toBe("invalid_fields");
  expect(await received(email.subject)).toEqual([]);
});
it("sends real email only for the listed accounts", async () => {
  const { token, email: address } = await phone();
  vi.stubEnv("SMTP_LIVE", "true");
  const real = { ...write(), to: "ana@growthpilot-fixture.com" };
  await post("/v1/emails", token).send(real).expect(403);
  vi.stubEnv("EMAIL_API_USERS", "other@acme.invalid," + address.toUpperCase());
  // This account passes. There is no mail login in a test, so nothing leaves.
  const { body } = await post("/v1/emails", token).send(real).expect(500);
  expect(body.message).toContain("Configure SMTP_URL");
  // Everybody may try it with a test address, which stays in the local inbox.
  vi.stubEnv("EMAIL_API_USERS", "");
  expect(
    (await post("/v1/emails", token).send(write()).expect(200)).body.live,
  ).toBe(false);
});
it("answers 500 with a reason when the mail server fails, and allows a second try", async () => {
  const { token, email: address } = await phone(),
    key = randomUUID();
  const port = await new Promise<number>((done) => {
    const free = createServer().listen(0, "127.0.0.1", () => {
      const { port } = free.address() as AddressInfo;
      free.close(() => done(port));
    });
  });
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SMTP_LIVE", "true");
  vi.stubEnv("EMAIL_API_USERS", address);
  vi.stubEnv("SMTP_URL", "");
  vi.stubEnv("SMTP_HOST", "127.0.0.1");
  vi.stubEnv("SMTP_PORT", String(port));
  vi.stubEnv("SMTP_USER", "user");
  vi.stubEnv("SMTP_PASS", "private-value");
  vi.stubEnv("SMTP_FROM", "accounts@growthpilot-fixture.com");
  const email = { ...write(), to: "ana@growthpilot-fixture.com" };
  for (let i = 0; i < 2; i++) {
    const { body } = await post("/v1/emails", token)
      .set("Idempotency-Key", key)
      .send(email)
      .expect(500);
    expect(body).toMatchObject({
      statusCode: 500,
      code: "email_failed",
      retryable: true,
      message: "The mail server could not be reached.",
    });
    expect(JSON.stringify(body)).not.toMatch(/private-value|fixture/);
  }
  const log = JSON.stringify(logged.mock.calls);
  logged.mockRestore();
  expect(log).toContain("unreachable");
  expect(log).not.toMatch(/private-value|fixture/);
});
it("never gives the password to a server without encryption", async () => {
  vi.stubEnv("APP_ENV", "staging");
  vi.stubEnv("SMTP_URL", "");
  let seen = "";
  const server = createServer((s) => {
    s.on("error", () => {}).write("220 plain ESMTP\r\n");
    s.on("data", (d) => {
      seen += d;
      const hello = /^EHLO/i.test(String(d));
      s.write(hello ? "250-plain\r\n250 AUTH PLAIN LOGIN\r\n" : "502 no\r\n");
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  vi.stubEnv("SMTP_HOST", "127.0.0.1");
  vi.stubEnv("SMTP_PORT", String((server.address() as AddressInfo).port));
  vi.stubEnv("SMTP_USER", "user");
  vi.stubEnv("SMTP_PASS", "private-value");
  vi.stubEnv("SMTP_FROM", "accounts@growthpilot-fixture.com");
  vi.resetModules();
  const mail = await import("../packages/providers/mail");
  await expect(
    mail.sendEmail({
      to: "ana@growthpilot-fixture.com",
      subject: "Hi",
      text: "Hi",
    }),
  ).rejects.toMatchObject({ code: "unreachable", retryable: false });
  vi.stubEnv("APP_ENV", "local");
  server.close();
  expect(seen).toMatch(/^EHLO[^]*STARTTLS/);
  expect(seen).not.toMatch(/AUTH|MAIL FROM/);
});
it("stops after ten emails in a minute", async () => {
  const { token } = await phone(),
    subject = "Many " + randomUUID();
  const codes = await Promise.all(
    Array.from({ length: 12 }, async () => {
      const r = await post("/v1/emails", token).send(write(subject));
      return r.status;
    }),
  );
  expect(codes.filter((c) => c === 200)).toHaveLength(10);
  expect(codes.filter((c) => c === 429)).toHaveLength(2);
  expect(await received(subject)).toHaveLength(10);
});
