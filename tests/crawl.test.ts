import { it, expect } from "vitest";
import { crawl, parsePage, extract } from "../packages/providers/crawl";
import {
  fixtureReader,
  validateUrl,
  verifyFile,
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
    mock(() => "x".repeat(262145)),
    signal(),
    true,
  );
  expect(result[0]?.reason).toContain("256 KiB");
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
