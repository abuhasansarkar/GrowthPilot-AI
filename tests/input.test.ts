import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { pageAfter, signInAt } from "../packages/contracts/access";
import { query } from "../packages/contracts/insights";
import { range } from "../packages/contracts/economics";
import { sheet, type Lead } from "../packages/contracts/leads";
import { validRange } from "../packages/contracts/office";
import { action, parseCommand, within } from "../packages/contracts/planner";
import { tidy } from "../packages/contracts/tidy";
import manifest from "../apps/web/app/manifest";
import robots from "../apps/web/app/robots";
import sitemap from "../apps/web/app/sitemap";
import { proxy } from "../apps/web/proxy";
it("removes characters that no database stores and keeps everything else", () => {
  expect(
    tidy({
      name: "Roof\0 repair",
      note: "cut \ud83d here",
      list: ["a\0", { deep: "b\udc00" }],
      emoji: "\ud83d\ude80 \u0995\u09be\u099c",
      revision: 3,
      empty: null,
    }),
  ).toEqual({
    name: "Roof repair",
    note: "cut \ufffd here",
    list: ["a", { deep: "b\ufffd" }],
    emoji: "\ud83d\ude80 \u0995\u09be\u099c",
    revision: 3,
    empty: null,
  });
  // No record has such a number, and the database could not even compare it.
  expect(tidy({ revision: 99999999999 })).toEqual({ revision: NaN });
  const file = Buffer.from("x");
  expect(tidy(file)).toBe(file);
  expect(
    Object.hasOwn(tidy(JSON.parse('{"__proto__":1}')) as object, "__proto__"),
  ).toBe(true);
});
it("refuses a broken date instead of failing on it", () => {
  for (const from of ["", "NaN", "2027-13-45", "0"]) {
    expect(range.safeParse({ from, to: "2027-01-02" }).success).toBe(false);
    expect(query.safeParse({ from, to: "2027-01-02" }).success).toBe(false);
    expect(validRange(from, "2027-01-02")).toBe(false);
  }
  expect(within("2027-01-01", "2027-07-04", 184)).toBe(true);
  expect(within("2027-01-01", "2027-07-05", 184)).toBe(false);
  expect(within("2027-01-02", "2027-01-01", 184)).toBe(false);
});
it("takes no impossible start day from a command or a brief", () => {
  expect(parseCommand("Start on 2027-13-45, two Facebook posts").start).toBe(
    "",
  );
  expect(parseCommand("Start on 2027-02-15").start).toBe("2027-02-15");
  const brief = {
    command: "",
    goal: "",
    audience: "",
    source: "",
    timezone: "UTC",
    time: "",
    cta: "",
    budget: 0,
    frequency: 2,
    blackouts: "",
    WordPress: 0,
    Facebook: 1,
    Instagram: 0,
  };
  const check = (start: string) =>
    action.safeParse({ action: "save", brief: { ...brief, start } }).success;
  expect([check(""), check("2027-02-15")]).toEqual([true, true]);
  expect([check("2027-13-45"), check("soon")]).toEqual([false, false]);
});
it("leads back to our own pages only", () => {
  const page = "/workspace/portal/f9893bbc-9f60-4e23-bd0f-0b0b57c67ca5";
  expect(pageAfter(page)).toBe(page);
  expect(signInAt(page)).toBe("/account?next=" + page);
  for (const other of [
    "https://evil.test",
    "//evil.test/workspace/x",
    "/workspace//evil.test",
    "/workspace/../v1/app",
    "/workspace/a?x=1",
    "/workspace\\evil",
    "/account",
    ["/workspace/a"],
    undefined,
  ])
    expect(pageAfter(other)).toBe("");
  expect(signInAt("/workspace")).toBe("/account");
  // A visitor cannot choose the page with a header.
  const answer = proxy(
    new NextRequest("http://127.0.0.1:3000" + page, {
      headers: { "x-page": "/workspace/other" },
    }),
  );
  expect(answer.headers.get("x-middleware-request-x-page")).toBe(page);
});
it("writes a list that a spreadsheet opens without running anything", () => {
  const row = {
    name: '=HYPERLINK("https://evil.test")',
    phone: "+1 813 555 0120",
    email: null,
    service: "Roof, repair",
    area: "33609",
    message: "Line one\nline two",
    state: "won",
    value: 45050,
    heard: "google",
    news: false,
    received: "2027-01-02T09:00:00.000Z",
    answered: null,
    erased: false,
  } as unknown as Lead;
  const lines = sheet([row], (t) => t.slice(0, 10)).split("\r\n");
  expect(lines[0]).toMatch(/^\ufeffReceived,Name,Phone/);
  expect(lines[1]).toBe(
    `2027-01-02,"'=HYPERLINK(""https://evil.test"")",'+1 813 555 0120,,"Roof, repair",33609,"Line one\nline two",Won,450.5,Google search or Maps,No,`,
  );
});
it("tells search engines what is public on a server and nothing at home", () => {
  vi.stubEnv("APP_URL", "https://app.growth.test");
  vi.stubEnv("APP_ENV", "production");
  expect(robots()).toMatchObject({
    sitemap: "https://app.growth.test/sitemap.xml",
    rules: { disallow: expect.arrayContaining(["/workspace", "/account"]) },
  });
  const pages = sitemap().map((p) => p.url);
  expect(pages).toContain("https://app.growth.test/pricing");
  expect(pages).toContain("https://app.growth.test/");
  expect(pages.join()).not.toMatch(/workspace|account|quote/);
  vi.stubEnv("APP_ENV", "local");
  expect(robots().rules).toEqual({ userAgent: "*", disallow: "/" });
  vi.unstubAllEnvs();
  expect(manifest().start_url).toBe("/workspace");
});
