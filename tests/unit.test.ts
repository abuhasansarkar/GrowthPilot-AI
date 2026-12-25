import { it, expect } from "vitest";
import { settings, demoDestinations } from "../packages/providers";
import { workspace } from "../packages/contracts";
const local = {
  APP_ENV: "local",
  DEMO_ENABLED: "true",
  API_URL: "http://localhost",
  DATABASE_URL: "postgresql://localhost/db",
  REDIS_URL: "redis://localhost",
};
it("blocks live publishing with demo credentials", () =>
  expect(() =>
    settings({ ...local, AI_API_KEY: "mock", LIVE_PUBLISH_ENABLED: "true" }),
  ).toThrow());
it.each(["production", "staging"])("blocks fake providers in %s", (APP_ENV) =>
  expect(() => settings({ ...local, APP_ENV })).toThrow(),
);
it("requires explicit opt in", () =>
  expect(() =>
    demoDestinations(settings({ ...local, DEMO_ENABLED: undefined })),
  ).toThrow());
it("rejects invalid flags", () =>
  expect(() => settings({ ...local, DEMO_ENABLED: "yes" })).toThrow());
it("rejects extra response fields", () =>
  expect(
    workspace.safeParse({
      name: "test",
      city: null,
      cta: null,
      locale: "en",
      service: null,
      timezone: "UTC",
      token: "redacted",
    }).success,
  ).toBe(false));
