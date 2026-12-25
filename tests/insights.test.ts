import { afterEach, expect, it, vi } from "vitest";
import {
  cell,
  change,
  freshness,
  nextAction,
  previous,
  query,
  siteEvent,
  totals,
  tracked,
  type Connection,
} from "../packages/contracts/insights";
import { sign, signingKey, verify } from "../packages/providers/events";
import {
  classify,
  covers,
  google,
  simulated,
} from "../packages/providers/search";
afterEach(() => vi.unstubAllGlobals());
it("adds parameters without losing the address", () => {
  const utm = {
    utm_source: "facebook",
    utm_medium: "social",
    utm_campaign: "gp-1",
    utm_content: "abc",
  };
  expect(tracked("https://a.test/quote?x=1#form", utm)).toBe(
    "https://a.test/quote?x=1&utm_source=facebook&utm_medium=social&utm_campaign=gp-1&utm_content=abc#form",
  );
  expect(tracked("https://a.test/quote")).toBe("https://a.test/quote");
});
it("computes rates from totals and never from a zero denominator", () => {
  expect(totals([{ clicks: 5, impressions: 100, position: 4 }]).ctr).toBe(0.05);
  // Averaging the two daily rates would give 50.5%.
  const mixed = totals([
    { clicks: 1, impressions: 1, position: 1 },
    { clicks: 1, impressions: 99, position: 11 },
  ]);
  expect(mixed.ctr).toBe(0.02);
  expect(mixed.position).toBeCloseTo(10.9);
  expect(totals([])).toEqual({
    clicks: 0,
    impressions: 0,
    ctr: null,
    position: null,
  });
  expect(change(5, 0)).toBeNull();
  expect(change(5, 10)).toBe(-0.5);
});
it("compares the previous equal range", () => {
  expect(previous("2030-03-08", "2030-03-14")).toEqual({
    from: "2030-03-01",
    to: "2030-03-07",
  });
  expect(previous("2030-01-01", "2030-01-01")).toEqual({
    from: "2029-12-31",
    to: "2029-12-31",
  });
  expect(
    query.safeParse({ from: "2030-02-01", to: "2030-01-01" }).success,
  ).toBe(false);
  expect(
    query.safeParse({ from: "2030-01-01", to: "2032-01-01" }).success,
  ).toBe(false);
});
it("reports stale search data", () => {
  const now = Date.parse("2030-01-10T12:00Z");
  const c: Connection = {
    status: "connected",
    simulated: false,
    property: "https://a.test/",
    reason: null,
    importing: false,
    lastSync: "2030-01-10T01:00:00Z",
    through: "2030-01-07",
  };
  expect(freshness(c, now).stale).toBe(false);
  expect(freshness(null, now).stale).toBe(false);
  for (const part of [
    { status: "revoked" as const },
    { status: "disconnected" as const },
    { lastSync: "2030-01-07T01:00:00Z" },
    { lastSync: null },
    { through: "2030-01-01" },
    { through: null },
  ])
    expect(freshness({ ...c, ...part }, now).stale).toBe(true);
  expect(freshness({ ...c, status: "revoked" }, now).note).toContain(
    "2030-01-07",
  );
});
it("refuses personal data and unknown fields in website events", () => {
  const event = {
    type: "form_success",
    id: "form-12345678",
    at: "2030-01-10T12:00:00Z",
    consent: false,
  };
  expect(siteEvent.safeParse(event).success).toBe(true);
  for (const extra of [
    { email: "a@example.test" },
    { visitor: "person@example.test" },
    { utm: { source: "a", medium: "b", campaign: "c", content: "d" } },
  ])
    expect(siteEvent.safeParse({ ...event, ...extra }).success).toBe(false);
});
it("accepts only a fresh signature for this workspace and body", () => {
  const key = signingKey("master", "one", 1),
    body = '{"id":"1"}',
    now = 1900000000000;
  const header = sign(key, body, now);
  expect(verify(key, Buffer.from(body), header, now)).toBe(true);
  expect(verify(key, Buffer.from(body), header, now + 301000)).toBe(false);
  expect(verify(key, Buffer.from(body + " "), header, now)).toBe(false);
  for (const other of [
    signingKey("master", "two", 1),
    signingKey("master", "one", 2),
  ])
    expect(verify(other, Buffer.from(body), header, now)).toBe(false);
  expect(verify(key, Buffer.from(body), undefined, now)).toBe(false);
});
it("keeps search queries from running as spreadsheet formulas", () => {
  expect(cell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
  expect(cell(" +1")).toBe("' +1");
  expect(cell('a "b", c')).toBe('"a ""b"", c"');
  expect(cell(null)).toBe("");
});
it("offers only properties that cover a verified website", () => {
  const site = "https://www.harbor.test/";
  expect(covers("https://www.harbor.test/", site)).toBe(true);
  expect(covers("sc-domain:harbor.test", site)).toBe(true);
  expect(covers("sc-domain:arbor.test", site)).toBe(false);
  expect(covers("https://other.test/", site)).toBe(false);
});
it("separates revoked access from temporary limits", async () => {
  expect(classify(401, "").kind).toBe("revoked");
  expect(classify(400, "invalid_grant").kind).toBe("revoked");
  expect(classify(403, "quotaExceeded").kind).toBe("limited");
  expect(classify(403, "forbidden").kind).toBe("revoked");
  expect(classify(503, "").kind).toBe("temporary");
  const calls: { url: string; body: string }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, body: String(init.body) });
    return url.includes("token")
      ? Response.json({ access_token: "short" })
      : Response.json({
          rows: [
            { keys: ["2030-01-01"], clicks: 5, impressions: 100, position: 3 },
          ],
        });
  });
  const source = await google(
    "sc-domain:harbor.test",
    "grant",
    AbortSignal.timeout(5000),
  );
  expect(await source.days("2030-01-01", "2030-01-02")).toEqual([
    { key: "2030-01-01", clicks: 5, impressions: 100, position: 3 },
  ]);
  await source.rows("2030-01-01", "query");
  expect(calls[1]!.url).toBe(
    "https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aharbor.test/searchAnalytics/query",
  );
  expect(JSON.parse(calls[1]!.body)).toEqual({
    type: "web",
    dataState: "final",
    startDate: "2030-01-01",
    endDate: "2030-01-02",
    dimensions: ["date"],
  });
  expect(JSON.parse(calls[2]!.body)).toMatchObject({
    dimensions: ["query"],
    rowLimit: 500,
  });
});
it("simulates 100 impressions and 5 clicks in five final days", async () => {
  const days = await simulated(
    "https://harbor-wash.test/",
    Date.parse("2030-01-20T20:00Z"),
  ).days("2030-01-14", "2030-01-20");
  expect(days.at(-1)!.key).toBe("2030-01-18");
  expect(totals(days)).toMatchObject({
    clicks: 5,
    impressions: 100,
    ctr: 0.05,
  });
});
it("suggests one action and points at the weakest page last", () => {
  const base = {
    connection: { status: "connected" } as Connection,
    stale: false,
    lastEvent: "2030-01-01",
    leads: 4,
    attributed: 3,
    visits: 9,
    published: 1,
    weakest: { key: "https://a.test/", ctr: 0.01, impressions: 300 },
  };
  const text = (part: object) => nextAction("w", { ...base, ...part }).text;
  expect(text({ connection: null })).toMatch(/Connect/);
  expect(text({ stale: true })).toMatch(/Check the Search/);
  expect(text({ attributed: 1 })).toMatch(/no known source/);
  expect(text({ published: 0 })).toMatch(/published yet/);
  expect(text({})).toMatch(/300 impressions and a 1\.0% click rate/);
  expect(text({ weakest: null })).toMatch(/next campaign/);
});
