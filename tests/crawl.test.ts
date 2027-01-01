import { it, expect } from "vitest";
import { crawl, parsePage, extract } from "../packages/providers/crawl";
import {
  fixtureReader,
  validateUrl,
  verifyFile,
  verifyOwner,
  NoAnswer,
  publicAddress,
  sourceReader,
  readPublic,
  type Reader,
} from "../packages/providers/website";
import { fixtureUrl } from "../packages/contracts/hub";
const root = new URL(fixtureUrl);
const signal = () => AbortSignal.timeout(5000);
it.each([
  "http://example.com",
  "https://localhost",
  "https://127.0.0.1",
  "https://[::1]",
  "https://10.0.0.1",
  "https://user:password@example.com",
  "https://example.com:8443",
  "https://example.test",
  "https://example.com/?redirect=1",
])("rejects invalid source %s", (url) =>
  expect(() => validateUrl(url)).toThrow(),
);
it("blocks non-public DNS answers including mixed answers", () => {
  for (const ip of [
    "127.0.0.1",
    "169.254.169.254",
    "192.168.1.1",
    "172.17.0.2",
    "10.0.0.1",
    "0.0.0.0",
    "100.64.0.1",
    "::1",
    "168.63.129.16",
    "224.0.0.1",
  ])
    expect(() => publicAddress(["8.8.8.8", ip])).toThrow();
  expect(publicAddress(["8.8.8.8"])).toBe("8.8.8.8");
});
it("requires a matching ownership file and an explicit fixture flag", async () => {
  expect(sourceReader(root, "a", false)).toBe(readPublic);
  await expect(
    verifyFile(root, "a", fixtureReader("b"), signal()),
  ).rejects.toThrow(/Ownership/);
  await verifyFile(root, "a", fixtureReader("a"), signal());
});
it("accepts a DNS record when the ownership file is missing", async () => {
  const asked: string[] = [];
  const check = (records: string[] | Error) =>
    verifyOwner(root, "a", fixtureReader("b"), signal(), async (name) => {
      asked.push(name);
      if (records instanceof Error) throw records;
      return records;
    });
  await check(["v=spf1 -all", "a"]);
  expect(asked).toEqual(["_growthpilot." + root.hostname]);
  for (const records of [[], ["other"], ["prefix a"], new Error("ENOTFOUND")])
    await expect(check(records)).rejects.toThrow(/No matching DNS record/);
  // A correct file never needs the lookup.
  await verifyOwner(root, "a", fixtureReader("a"), signal(), async () => {
    throw Error("not expected");
  });
});
it("tells a missing proof from a website that does not answer", async () => {
  const missing = Object.assign(Error("queryTxt"), { code: "ENODATA" }),
    silent = Object.assign(Error("queryTxt"), { code: "ETIMEOUT" });
  const answer =
    (status: number): Reader =>
    async () => ({ status, type: "text/plain", body: "" });
  const down: Reader = async () => {
    throw Error("ECONNRESET");
  };
  const check = (read: Reader, records: Error | string[]) =>
    verifyOwner(root, "a", read, signal(), async () => {
      if (records instanceof Error) throw records;
      return records;
    }).then(
      () => "verified",
      (e: unknown) => (e instanceof NoAnswer ? "unknown" : "gone"),
    );
  expect(await check(answer(404), missing)).toBe("gone");
  expect(await check(answer(200), ["other"])).toBe("gone");
  for (const read of [down, answer(429), answer(500), answer(503)])
    expect(await check(read, missing)).toBe("unknown");
  // Without the record nobody knows, because it may still be in place.
  expect(await check(answer(404), silent)).toBe("unknown");
  expect(await check(down, ["a"])).toBe("verified");
});
it("extracts only candidates, ignores unsafe pages and respects robots before fetch", async () => {
  const visited: string[] = [];
  const pages = await crawl(
    root,
    async (url, s) => {
      visited.push(url.pathname);
      return fixtureReader("a")(url, s);
    },
    signal(),
    true,
  );
  expect(visited).not.toContain("/private");
  expect(pages.filter((p) => p.reason).map((p) => p.reason)).toEqual([
    "Blocked by robots.txt",
    "Not an HTML page",
    "Redirect blocked",
    "Untrusted instructions detected",
    "HTTP 404",
  ]);
  expect(pages.filter((p) => p.reason).flatMap((p) => p.facts)).toEqual([]);
  const facts = pages.flatMap((p) => p.facts);
  expect(facts.map((f) => f.field).sort()).toEqual([
    "audience",
    "contact",
    "cta",
    "forbidden",
    "location",
    "offer",
    "tone",
  ]);
  expect(facts).toContainEqual({ field: "offer", value: "Driveway cleaning" });
  expect(facts).toContainEqual({ field: "location", value: "Tampa" });
  expect(pages.find((p) => p.url.endsWith("/quote"))?.depth).toBe(2);
});
const mock =
  (html: (path: string) => string): Reader =>
  async (url) =>
    url.pathname === "/robots.txt"
      ? { status: 404, type: "text/plain", body: "" }
      : { status: 200, type: "text/html", body: html(url.pathname) };
it("visits at most 20 unique same-origin pages and stops at depth two", async () => {
  const pages = await crawl(
    root,
    mock(() =>
      Array.from(
        { length: 28 },
        (_, i) => '<a href="/' + i + '">link</a>',
      ).join(""),
    ),
    signal(),
    true,
  );
  expect(pages).toHaveLength(20);
  const chain = await crawl(
    root,
    mock(
      (p) =>
        '<a href="' +
        p +
        'a">next</a><a href="https://example.com/">outside</a><a href="/">repeat</a>',
    ),
    signal(),
    true,
  );
  expect(chain.map((p) => p.depth)).toEqual([0, 1, 2]);
});
it("fails closed on unavailable robots policy and oversized responses", async () => {
  await expect(
    crawl(
      root,
      async () => ({ status: 403, type: "text/plain", body: "" }),
      signal(),
      true,
    ),
  ).rejects.toThrow(/robots/);
  const result = await crawl(
    root,
    mock(() => "x".repeat(2 * 1024 * 1024 + 1)),
    signal(),
    true,
  );
  expect(result[0]?.reason).toContain("2 MB");
});
it("never runs scripts and keeps only labeled or recognizable text", () => {
  expect(() => parsePage("<script>Service: fake</script>", root)).toThrow(
    /static/,
  );
  expect(
    parsePage(
      "<p hidden>Offer: fake</p><h1>Driveway cleaning in Tampa</h1>",
      root,
    ).facts,
  ).toEqual([
    { field: "offer", value: "Driveway cleaning" },
    { field: "location", value: "Tampa" },
  ]);
  expect(extract(["Tone: Friendly", "Service: Washing"])).toHaveLength(2);
});

import { auditSeo } from "../packages/providers/seo";
it("matches exact SEO fixture, carries dismissals and resolves confirmed repairs", async () => {
  const before = auditSeo(
    await crawl(root, fixtureReader("a"), signal(), true),
    null,
  );
  expect(before.issues.map((i) => i.rule)).toEqual([
    "Missing image alt",
    "Duplicate title",
    "Broken internal link",
    "Noindex",
  ]);
  expect(before.checks.at(-1)?.result).toBe("Found");
  before.issues[3]!.ignored = true;
  const after = auditSeo(
    await crawl(root, fixtureReader("a", true), signal(), true),
    before,
  );
  expect(after.history.map((i) => i.rule)).toEqual([
    "Duplicate title",
    "Broken internal link",
  ]);
  expect(after.issues.map((i) => i.ignored)).toEqual([false, true]);
});
it("asks for the area only when no page names it", async () => {
  const page = (title: string) =>
    mock(() => "<title>" + title + "</title><h1>Driveway cleaning</h1>");
  const rules = async (title: string, city?: string | null) =>
    auditSeo(
      await crawl(root, page(title), signal(), true),
      null,
      city,
    ).issues.filter((i) => i.rule === "Your area");
  expect(await rules("Harbor Wash", "Austin, TX")).toEqual([
    expect.objectContaining({
      page: root.href,
      evidence: expect.stringContaining("names Austin."),
    }),
  ]);
  expect(await rules("Driveway cleaning in AUSTIN", "Austin, TX")).toEqual([]);
  expect(await rules("Harbor Wash", null)).toEqual([]);
  // The note goes as soon as a page names the area.
  const before = auditSeo(
    await crawl(root, page("Harbor Wash"), signal(), true),
    null,
    "Austin",
  );
  const after = auditSeo(
    await crawl(root, page("Driveways in Austin"), signal(), true),
    before,
    "Austin",
  );
  expect(after.history.map((i) => i.rule)).toEqual(["Your area"]);
});
it("marks timeout unknown without resolving previous issues", async () => {
  const before = auditSeo(
    await crawl(
      root,
      mock(() => "<p>Body</p>"),
      signal(),
      true,
    ),
    null,
  );
  expect(before.issues.map((i) => i.rule)).toEqual([
    "Business details for search",
    "Missing title",
    "Missing description",
    "Review H1",
    "Canonical",
  ]);
  const after = auditSeo(
    await crawl(
      root,
      async (url, s) => {
        if (url.pathname === "/") throw Error();
        return fixtureReader("a")(url, s);
      },
      signal(),
      true,
    ),
    before,
  );
  expect(after.checks[0]?.result).toContain("Unknown");
  expect(after.issues.every((i) => i.unknown)).toBe(true);
  expect(after.history).toEqual([]);
});

it("recognizes linked headings and ignores decorative images", () => {
  const { meta } = parsePage(
    '<h1><a href="/">Home</a></h1><img alt=""><img role="presentation"><img alt="Harbor">',
    root,
  );
  expect(meta.headings).toEqual(["Home"]);
  expect(meta.missing).toBe(0);
  expect(meta.decorative).toBe(2);
});
