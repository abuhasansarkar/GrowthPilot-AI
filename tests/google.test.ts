import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { NestFactory } from "@nestjs/core";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
import { googleConfig, googleIssue } from "../apps/api/google";

const id = "123456-" + randomUUID() + ".apps.googleusercontent.com";
const env = { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: randomUUID() };
const origin = process.env.APP_URL!;
let app: INestApplication;
let identity: typeof import("../apps/api/identity");
const email = randomUUID() + "@example.test";
const sub = randomUUID();
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  vi.stubEnv("GOOGLE_CLIENT_ID", id);
  vi.stubEnv("GOOGLE_CLIENT_SECRET", env.GOOGLE_CLIENT_SECRET);
  identity = await import("../apps/api/identity");
  const { AppModule } = await import("../apps/api/app");
  app = await NestFactory.create(AppModule, { logger: false });
  app
    .getHttpAdapter()
    .getInstance()
    .all("/api/auth/*path", identity.identityHandler);
  await app.init();
  const providers = (await identity.auth.$context).socialProviders;
  if (!Array.isArray(providers) || !providers[0])
    throw Error("Missing test provider");
  // Only the external provider boundary is simulated. The redirect, state, DB and sessions are real.
  vi.spyOn(providers[0], "validateAuthorizationCode").mockResolvedValue({
    accessToken: randomUUID(),
    idToken: randomUUID(),
    refreshToken: randomUUID(),
  });
  vi.spyOn(providers[0], "getUserInfo").mockResolvedValue({
    user: { email, emailVerified: true, name: "Google fixture" },
    data: { sub, email, email_verified: true },
  });
}, 30000);
afterAll(async () => {
  await app?.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
it("diagnoses missing or malformed Google settings without returning credentials", () => {
  expect(googleIssue({})).toBe("missing_both");
  expect(googleIssue({ GOOGLE_CLIENT_ID: id })).toBe("missing_secret");
  expect(googleIssue({ ...env, GOOGLE_CLIENT_ID: " " })).toBe("missing_id");
  expect(googleIssue({ ...env, GOOGLE_CLIENT_ID: "invalid" })).toBe(
    "invalid_id",
  );
  expect(googleIssue({ ...env, GOOGLE_CLIENT_SECRET: "mock" })).toBe(
    "invalid_secret",
  );
  expect(googleIssue(env)).toBeNull();
});
it("requires both server credentials and a verified Google address", () => {
  expect(googleConfig({})).toBeUndefined();
  expect(googleConfig({ GOOGLE_CLIENT_ID: id })).toBeUndefined();
  expect(() =>
    googleConfig(env)!.mapProfileToUser({ email, email_verified: false }),
  ).toThrow();
  expect(
    googleConfig(env)!.mapProfileToUser({ email, email_verified: true }),
  ).toEqual({ emailVerified: true });
});
it("restricts cross-origin starts, direct social requests and missing callback state", async () => {
  const api = request(app.getHttpServer());
  await api
    .post("/api/auth/google")
    .set("origin", "https://invalid.test")
    .send({})
    .expect(403);
  await api
    .post("/api/auth/sign-in/social")
    .set("origin", origin)
    .send({ provider: "google" })
    .expect(404);
  await api
    .get("/api/auth/callback/google?code=invalid")
    .expect(302)
    .expect("location", origin + "/account?google=error");
});
it("binds Google redirects to a browser and handles cancellation", async () => {
  const agent = request.agent(app.getHttpServer());
  const response = await agent
    .post("/api/auth/google")
    .set("origin", origin)
    .send({ scopes: ["unexpected"] })
    .expect(200);
  const url = new URL(response.body.url);
  expect(url.origin).toBe("https://accounts.google.com");
  expect(url.searchParams.get("redirect_uri")).toBe(
    origin + "/api/auth/callback/google",
  );
  expect(url.searchParams.get("scope")?.split(" ").sort()).toEqual([
    "email",
    "openid",
    "profile",
  ]);
  expect(url.searchParams.get("client_id")).toBe(id);
  expect(url.searchParams.get("code_challenge")).toBeTruthy();
  expect(response.text).not.toContain(env.GOOGLE_CLIENT_SECRET);
  const state = url.searchParams.get("state");
  expect(state).toBeTruthy();
  const result = await agent
    .get("/api/auth/callback/google")
    .query({ state, error: "access_denied" })
    .expect(302);
  expect(result.headers.location).toContain("/account?google=error");
  await agent.get("/v1/workspaces").expect(401);
});
it("returns a Google sign-in that a phone app started to its own page", async () => {
  const challenge = "a".repeat(43);
  const open = "/workspace/portal/" + randomUUID();
  for (const [query, page] of [
    [{ app: challenge }, "/account?app=" + challenge],
    [{ app: "https://invalid.test" }, "/workspace"],
    // The page that somebody asked for before the sign-in.
    [{ next: open }, open],
    [{ next: "//invalid.test/workspace" }, "/workspace"],
  ] as const) {
    const agent = request.agent(app.getHttpServer());
    const start = await agent
      .post("/api/auth/google")
      .query(query)
      .set("origin", origin)
      .send({})
      .expect(200);
    await agent
      .get("/api/auth/callback/google")
      .query({
        state: new URL(start.body.url).searchParams.get("state"),
        code: randomUUID(),
      })
      .expect(302)
      .expect("location", origin + page);
  }
});
it("simulated Google login, passwordless MFA enrollment, token disposal and repeat challenge", async () => {
  const agent = request.agent(app.getHttpServer());
  async function login() {
    const start = await agent
      .post("/api/auth/google")
      .set("origin", origin)
      .send({})
      .expect(200);
    const state = new URL(start.body.url).searchParams.get("state");
    await agent
      .get("/api/auth/callback/google")
      .query({ state, code: randomUUID() })
      .expect(302)
      .expect("location", origin + "/workspace");
  }
  await login();
  const status = await agent.get("/api/auth/status").expect(200);
  expect(status.body.user).toMatchObject({
    email,
    google: true,
    mfaReminder: false,
  });
  const result = await identity.pool.query(
    'SELECT "accessToken","refreshToken","idToken" FROM account WHERE "userId"=$1',
    [status.body.user.id],
  );
  expect(result.rows).toEqual([
    { accessToken: null, refreshToken: null, idToken: null },
  ]);
  const beginSetup = () =>
    agent
      .post("/api/auth/two-factor/enable")
      .set("origin", origin)
      .send({})
      .expect(200);
  const pending = await beginSetup();
  const setup = await beginSetup();
  expect(pending.body.totpURI === setup.body.totpURI).toBe(false);
  expect(
    pending.body.backupCodes.some((code: string) =>
      setup.body.backupCodes.includes(code),
    ),
  ).toBe(false);
  const otp = createOTP(
    base32.decode(new URL(setup.body.totpURI).searchParams.get("secret")!),
  );
  const verify = async () =>
    agent
      .post("/api/auth/two-factor/verify-totp")
      .set("origin", origin)
      .send({ code: await otp.totp() })
      .expect(200);
  await verify();
  await agent.get("/v1/workspaces").expect(200);
  await agent
    .post("/api/auth/sign-out")
    .set("origin", origin)
    .send({})
    .expect(200);
  await login();
  expect((await agent.get("/api/auth/status")).body.challenge).toBe(true);
  await agent.get("/v1/workspaces").expect(401);
  await agent
    .post("/api/auth/two-factor/enable")
    .set("origin", origin)
    .send({})
    .expect(403);
  await verify();
  await agent.get("/v1/workspaces").expect(200);
}, 20000);
