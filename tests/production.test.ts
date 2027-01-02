import { randomBytes } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { settings } from "../packages/providers";
import { advice, required } from "../packages/providers/environment";
import { report } from "../packages/providers/errors";
import { lock, tokenKeys, unlock } from "../packages/providers/keys";
import { news } from "../packages/providers/release";
import { searchAllowed } from "../packages/providers/search";
import { texts, type Install } from "../apps/web/app/install";
import { policies } from "../apps/web/app/policies";
import { proxy } from "../apps/web/proxy";
import { NextRequest } from "next/server";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
const key = () => randomBytes(32).toString("base64");
const base = {
  APP_ENV: "production",
  REDIS_URL: "redis://redis:6379",
  DATABASE_URL: "postgresql://postgres/app",
  API_URL: "http://api:4000",
};
it("opens publishing only on a server without demos", () => {
  const live = { ...base, LIVE_PUBLISH_ENABLED: "true" };
  expect(settings(live).LIVE_PUBLISH_ENABLED).toBe(true);
  expect(() => settings({ ...live, DEMO_ENABLED: "true" })).toThrow();
  expect(() => settings({ ...base, DEMO_ENABLED: "true" })).toThrow();
  expect(() => settings({ ...live, APP_ENV: "local" })).toThrow();
});
it("names missing and placeholder settings without showing a value", () => {
  const good = {
    ...base,
    APP_URL: "https://app.growth.test",
    SMTP_URL: "smtps://user:secret@mail.growth.test:465",
    MAIL_FROM: "GrowthPilot <no-reply@growth.test>",
    TOKEN_KEY: key(),
    SESSION_SECRET: "s".repeat(32),
  };
  expect(required(good, "api")).toEqual([]);
  expect(required({ ...good, TOKEN_KEY: "" }, "monitor")).toEqual([]);
  const found = required(
    {
      ...good,
      APP_URL: "http://app.growth.test",
      SMTP_URL: "smtp://change-me",
      TOKEN_KEY: "short-private-value",
      SESSION_SECRET: undefined,
    },
    "api",
  );
  expect(found.map((f) => f.name)).toEqual([
    "APP_URL",
    "SMTP_URL",
    "TOKEN_KEY",
    "SESSION_SECRET",
  ]);
  expect(JSON.stringify(found)).not.toContain("private-value");
  expect(advice({}).map((f) => f.name)).toContain("SIGNUP_EMAILS");
  expect(
    advice({
      SUPPORT_EMAIL: "a@growth.test",
      LEGAL_NAME: "Growth",
      LEGAL_REVIEWED: "true",
      ALERT_EMAIL: "a@growth.test",
      BACKUP_KEY: "k",
      OFFSITE_BUCKET: "b",
      MEDIA_STORE: "r2",
      LIVE_PUBLISH_ENABLED: "true",
      FOLLOWUP_LIVE: "true",
      SIGNUP_MODE: "open",
    }),
  ).toEqual([]);
});
it("reads old logins during a key rotation and writes with the new key", () => {
  const before = key(),
    after = key();
  const old = lock(
    { user: "ana" },
    "wp:1",
    tokenKeys("TOKEN_KEY", { TOKEN_KEY: before }),
  );
  const both = tokenKeys("META_TOKEN_KEY", { TOKEN_KEY: after + "," + before });
  expect(both).toHaveLength(2);
  expect(unlock(old, "wp:1", both)).toEqual({ user: "ana" });
  const fresh = lock({ user: "ana" }, "wp:1", both);
  const only = tokenKeys("TOKEN_KEY", { TOKEN_KEY: after });
  expect(unlock(fresh, "wp:1", only)).toEqual({ user: "ana" });
  expect(() => unlock(old, "wp:1", only)).toThrow("cannot be read");
  // A login belongs to one workspace and cannot be moved to another.
  expect(() => unlock(fresh, "wp:2", only)).toThrow("cannot be read");
  expect(tokenKeys("TOKEN_KEY", { TOKEN_KEY: after + ",bad" })).toEqual([]);
  expect(() => lock({}, "x", [])).toThrow("Token key missing");
});
it("alerts once per problem, repeats hourly and reports recovery", () => {
  const seen = new Map<string, number>();
  expect(news(seen, [], 0)).toBeUndefined();
  expect(news(seen, ["redis_down"], 1000)?.text).toContain("Redis cannot");
  expect(news(seen, ["redis_down"], 60000)).toBeUndefined();
  expect(news(seen, ["redis_down", "backup_late"], 120000)?.text).not.toContain(
    "redis_down",
  );
  expect(news(seen, ["redis_down"], 3700000)?.subject).toBe(
    "1 open problem(s)",
  );
  expect(news(seen, [], 3800000)?.subject).toBe("recovered");
  expect(news(seen, [], 3900000)).toBeUndefined();
});
it("logs an error without its message", () => {
  const out = vi.spyOn(console, "error").mockImplementation(() => {});
  const trace = report(
    Object.assign(Error("Key (email)=(ana@growth.test)"), { code: "23505" }),
    "POST /v1/workspaces",
  );
  const line = String(out.mock.calls[0]![0]);
  expect(line).toContain(trace);
  expect(line).toContain("23505");
  expect(line).not.toContain("ana@growth.test");
});
it("opens Search Console for everyone only with its live flag", () => {
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("GSC_LIVE", "");
  vi.stubEnv("GSC_TEST_WORKSPACE", "one");
  expect([searchAllowed("one"), searchAllowed("two")]).toEqual([true, false]);
  vi.stubEnv("GSC_LIVE", "true");
  expect(searchAllowed("two")).toBe(true);
  // A local copy stays closed even with the live flag.
  vi.stubEnv("APP_ENV", "local");
  expect(searchAllowed("two")).toBe(false);
});
const site: Install = {
  live: true,
  invite: true,
  facebook: false,
  publishes: ["WordPress"],
  letters: false,
  checkout: false,
  partner: "Stripe",
  support: "help@growth.test",
  company: "Growth Ltd",
  address: "Dhaka",
  reviewed: false,
};
it("never calls a live server a preview", () => {
  const t = texts(site);
  const live = JSON.stringify([
    t.channelsText,
    t.plansText,
    t.questions,
    t.pricing,
    t.help,
    policies(site),
  ]);
  expect(live).not.toMatch(
    /simulat|sandbox|local (preview|project|inbox)|demo/i,
  );
  expect(live).toContain("help@growth.test");
  expect(live).toContain("Growth Ltd, Dhaka");
  expect(JSON.stringify(policies({ ...site, live: false }))).toContain(
    "local preview",
  );
});
it("sends a new script nonce for each page and HTTPS rules on a live server", () => {
  const visit = () =>
    proxy(new NextRequest("https://app.growth.test/account")).headers;
  vi.stubEnv("APP_ENV", "production");
  const [one, two] = [visit(), visit()].map((h) =>
    h.get("content-security-policy")!,
  );
  expect(one).not.toBe(two);
  expect(one).toMatch(/script-src 'self' 'nonce-[\w+/=]+' 'strict-dynamic';/);
  expect(one).not.toContain("unsafe-eval");
  expect(visit().get("strict-transport-security")).toContain("max-age");
  vi.stubEnv("APP_ENV", "local");
  expect(visit().get("strict-transport-security")).toBeNull();
});
