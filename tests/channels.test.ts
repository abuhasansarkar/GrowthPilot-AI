import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  channelFlags,
  channelProblem,
  endsSoon,
} from "../packages/contracts/channels";
import { networkIds, networks } from "../packages/contracts/demo";
import type { Item } from "../packages/contracts/studio";
import {
  channels,
  type Account,
  type Channel,
  type Grant,
} from "../packages/providers/channels";
import { escaped } from "../packages/providers/channels/linkedin";
import { instagram } from "../packages/providers/channels/instagram";
import { threads } from "../packages/providers/channels/threads";
import {
  brokenConnections,
  connectionReport,
  connections,
} from "../packages/providers/connections";
import { deploymentChecks } from "../packages/providers/environment";
import { formEvent, formKey, sameKey } from "../packages/providers/events";
import { mediaLink, mediaTicket } from "../packages/providers/media";
import { classifyFailure } from "../apps/worker/delivery";
const back = "https://app.growthpilot-fixture.com/v1/channels/callback";
const item = {
  channel: "LinkedIn",
  title: "Wash & care",
  excerpt: "Simple steps.",
  blocks: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Ask (first) about #access @ home." }],
      },
    ],
  },
  cta: "https://shop.growthpilot-fixture.com/quote?utm_source=x",
  graphic: { alt: "A clean driveway" },
} as unknown as Item;
const text = "Ask (first) about #access @ home.";
const picture = {
  jpeg: Buffer.from("jpeg"),
  alt: "A clean driveway",
  url: "https://app.growthpilot-fixture.com/v1/media/x/image.jpg",
};
const grant = (over: Partial<Grant> = {}): Grant => ({
  access: "access",
  refresh: "refresh",
  expires: null,
  renew: null,
  accounts: [],
  ...over,
});
type Hit = {
  method: string;
  url: URL;
  form: Record<string, string>;
  json: ReturnType<typeof JSON.parse>;
  headers: Headers;
};
type Answers = Record<string, unknown>;
// Answers by "METHOD path". A function sees the request, a Response is final.
function serve(answers: Answers) {
  const hits: Hit[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const raw = init.body;
      const hit: Hit = {
        method: init.method ?? (raw ? "POST" : "GET"),
        url: new URL(input),
        headers: new Headers(init.headers),
        form: raw instanceof URLSearchParams ? Object.fromEntries(raw) : {},
        json: typeof raw === "string" ? JSON.parse(raw) : undefined,
      };
      hits.push(hit);
      const key = hit.method + " " + hit.url.pathname;
      if (!(key in answers)) throw Error("Unexpected request " + key);
      let answer = answers[key];
      if (typeof answer === "function") answer = answer(hit);
      return answer instanceof Response ? answer : Response.json(answer);
    }),
  );
  return hits;
}
beforeEach(() => {
  for (const key of new Set(Object.values(channels).flatMap((c) => c.keys)))
    vi.stubEnv(key, key.toLowerCase());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it.each(networkIds)("asks %s for sign-in without a secret", (n) => {
  const url = new URL(channels[n].authorize("state-1", back));
  expect(url.protocol).toBe("https:");
  expect(url.searchParams.get("state")).toBe("state-1");
  expect(url.searchParams.get("redirect_uri")).toBe(back);
  expect(url.searchParams.get("scope")).toBeTruthy();
  expect(url.href).not.toContain("secret");
});

it("connects a LinkedIn Page and posts an image with safe text", async () => {
  const hits = serve({
    "POST /oauth/v2/accessToken": { access_token: "t", expires_in: 5184000 },
    "GET /rest/organizationAcls": {
      elements: [
        { organization: "urn:li:organization:7" },
        { organization: "urn:li:organization:8" },
      ],
    },
    "GET /rest/organizations/7": { localizedName: "Harbor Wash" },
    "GET /rest/organizations/8": new Response("{}", { status: 403 }),
    "POST /rest/images": {
      value: {
        uploadUrl: "https://dms-uploads.linkedin.com/up?x=1",
        image: "urn:li:image:C1",
      },
    },
    "PUT /up": new Response(null, { status: 201 }),
    "POST /rest/posts": new Response(null, {
      status: 201,
      headers: { "x-restli-id": "urn:li:share:99" },
    }),
    "GET /rest/posts/urn%3Ali%3Ashare%3A99": {
      author: "urn:li:organization:7",
      lifecycleState: "PUBLISHED",
    },
  });
  const c = channels.linkedin;
  const g = await c.exchange("code", back);
  expect(g.accounts).toEqual([{ id: "7", name: "Harbor Wash" }]);
  expect(g.expires! - Date.now()).toBeGreaterThan(59 * 86400000);
  const account = g.accounts[0]!;
  const sent = await c.post({ grant: g, account, item, picture });
  expect(sent).toEqual({
    id: "urn:li:share:99",
    state: "live",
    permalink: "https://www.linkedin.com/feed/update/urn:li:share:99/",
  });
  const post = hits.find((h) => h.url.pathname === "/rest/posts")!;
  expect(post.headers.get("linkedin-version")).toMatch(/^\d{6}$/);
  expect(post.json).toMatchObject({
    author: "urn:li:organization:7",
    content: { media: { id: "urn:li:image:C1", altText: "A clean driveway" } },
  });
  expect(post.json.commentary).toContain(escaped(text));
  expect(post.json.commentary).toContain("utm\\_source=x");
  // Without an image the link becomes a card.
  await c.post({ grant: g, account, item: { ...item, graphic: null } });
  expect(hits.at(-1)!.json.content.article.source).toBe(item.cta);
  expect(await c.look(g, account, sent.id)).toMatchObject({ state: "live" });
  expect(await c.look(g, { id: "8", name: "x" }, sent.id)).toBeNull();
});
it("escapes every character that LinkedIn reserves", () => {
  expect(escaped("a (b) [c] {d} <e> @f #g *h _i ~j |k \\l")).toBe(
    "a \\(b\\) \\[c\\] \\{d\\} \\<e\\> \\@f \\#g \\*h \\_i \\~j \\|k \\\\l",
  );
});

const reel: Account = { id: "178", name: "@harbor", token: "page-token" };
const insta = (states: string[], over: Answers = {}) =>
  serve({
    "POST /v27.0/178/media": { id: "c1" },
    "GET /v27.0/c1": () => ({ status_code: states.shift() }),
    "POST /v27.0/178/media_publish": { id: "m1" },
    "GET /v27.0/m1": { id: "m1", permalink: "https://www.instagram.com/p/x/" },
    ...over,
  });
it("publishes an Instagram image after it is processed", async () => {
  const c = instagram(0);
  const hits = insta(["IN_PROGRESS", "FINISHED"]);
  expect(
    await c.post({ grant: grant(), account: reel, item, picture }),
  ).toEqual({
    id: "m1",
    state: "live",
    permalink: "https://www.instagram.com/p/x/",
  });
  expect(hits[0]!.form).toMatchObject({
    image_url: picture.url,
    alt_text: picture.alt,
  });
  expect(hits[0]!.form.caption).toBe(text + "\n\n" + item.cta);
  expect(hits.every((h) => !h.url.href.includes("page-token"))).toBe(true);
  insta(["ERROR"]);
  await expect(
    c.post({ grant: grant(), account: reel, item, picture }),
  ).rejects.toMatchObject({
    retry: false,
    message: expect.stringMatching(/^Rejected image/),
  });
  // Nothing was published yet, so waiting longer is safe.
  insta(Array(30).fill("IN_PROGRESS"));
  await expect(
    c.post({ grant: grant(), account: reel, item, picture }),
  ).rejects.toMatchObject({ retry: true });
  await expect(
    c.post({
      grant: grant(),
      account: reel,
      item,
      picture: { ...picture, url: null },
    }),
  ).rejects.toThrow(/public HTTPS address/);
});
it("connects only professional Instagram accounts", async () => {
  const accounts = (data: object[]) => ({
    "GET /v27.0/oauth/access_token": { access_token: "long" },
    "GET /v27.0/me/permissions": {
      data: [
        "instagram_basic",
        "instagram_content_publish",
        "pages_show_list",
        "pages_read_engagement",
      ].map((permission) => ({ permission, status: "granted" })),
    },
    "GET /v27.0/me/accounts": { data },
  });
  const c = instagram(0);
  serve(
    accounts([
      { access_token: "a" },
      {
        access_token: "page-token",
        instagram_business_account: { id: "178", username: "harbor" },
      },
    ]),
  );
  expect((await c.exchange("code", back)).accounts).toEqual([reel]);
  serve(accounts([{ access_token: "a" }]));
  await expect(c.exchange("code", back)).rejects.toThrow(/professional/);
  serve({
    ...accounts([]),
    "GET /v27.0/me/permissions": {
      data: [{ permission: "instagram_basic", status: "granted" }],
    },
  });
  await expect(c.exchange("code", back)).rejects.toThrow(
    /Denied scope: instagram_content_publish/,
  );
});

it("connects, renews and posts to Threads", async () => {
  const c = threads(0);
  const hits = serve({
    "POST /oauth/access_token": { access_token: "short" },
    "GET /access_token": { access_token: "long", expires_in: 5184000 },
    "GET /v1.0/me": { id: "55", username: "harbor" },
    "GET /refresh_access_token": { access_token: "new", expires_in: 5184000 },
    "POST /v1.0/55/threads": { id: "c1" },
    "GET /v1.0/c1": { status: "FINISHED" },
    "POST /v1.0/55/threads_publish": { id: "p1" },
    "GET /v1.0/p1": { id: "p1", permalink: "https://evil.test/p" },
  });
  const g = await c.exchange("code", back);
  expect(g).toMatchObject({
    access: "long",
    accounts: [{ id: "55", name: "@harbor" }],
  });
  expect(g.renew!).toBeLessThan(g.expires!);
  expect((await c.renew!(g)).access).toBe("new");
  const account = g.accounts[0]!;
  // An address outside the network is never stored as a receipt link.
  expect(await c.post({ grant: g, account, item })).toEqual({
    id: "p1",
    state: "live",
    permalink: null,
  });
  expect(hits.find((h) => h.url.pathname === "/v1.0/55/threads")!.form).toEqual(
    {
      access_token: "long",
      text: text + "\n\n" + item.cta,
      media_type: "TEXT",
    },
  );
  await expect(c.check(g, { id: "56", name: "x" })).rejects.toThrow(
    "Wrong account",
  );
});

it("connects a Google location and reports the state of a post", async () => {
  const c = channels.google,
    at = "accounts/1/locations/2";
  let state = "LIVE";
  const hits = serve({
    "POST /token": {
      access_token: "a",
      refresh_token: "r",
      scope: "openid https://www.googleapis.com/auth/business.manage",
    },
    "GET /v1/accounts": { accounts: [{ name: "accounts/1" }] },
    "GET /v1/accounts/1/locations": {
      locations: [{ name: "locations/2", title: "Harbor Wash" }],
    },
    ["POST /v4/" + at + "/localPosts"]: () => ({
      name: at + "/localPosts/3",
      state: "PROCESSING",
    }),
    ["GET /v4/" + at + "/localPosts/3"]: () => ({
      name: at + "/localPosts/3",
      state,
      searchUrl: "https://local.google.com/place?id=1",
    }),
  });
  const g = await c.exchange("code", back);
  expect(g.accounts).toEqual([{ id: at, name: "Harbor Wash" }]);
  expect(g.expires).toBeNull();
  const account = g.accounts[0]!;
  const sent = await c.post({ grant: g, account, item, picture });
  expect(sent).toMatchObject({ state: "processing", permalink: null });
  expect(hits.at(-1)!.json).toMatchObject({
    summary: text,
    callToAction: { actionType: "LEARN_MORE", url: item.cta },
    media: [{ sourceUrl: picture.url }],
  });
  expect(await c.look(g, account, sent.id)).toMatchObject({
    state: "live",
    permalink: "https://local.google.com/place?id=1",
  });
  state = "REJECTED";
  expect(await c.look(g, account, sent.id)).toMatchObject({
    state: "rejected",
  });
  expect(
    await c.look(g, account, "accounts/9/locations/9/localPosts/3"),
  ).toBeNull();
  serve({ "POST /token": new Response("{}", { status: 400 }) });
  await expect(c.post({ grant: g, account, item })).rejects.toMatchObject({
    retry: false,
    message: expect.stringMatching(/^Expired/),
  });
});

it("connects a public Pinterest board and sends the image itself", async () => {
  const c = channels.pinterest;
  const token = {
    access_token: "a",
    refresh_token: "r",
    expires_in: 2592000,
    refresh_token_expires_in: 5184000,
  };
  const hits = serve({
    "POST /v5/oauth/token": token,
    "GET /v5/boards": {
      items: [
        { id: "1", name: "Private", privacy: "SECRET" },
        { id: "2", name: "Driveways", privacy: "PUBLIC" },
      ],
    },
    "GET /v5/boards/2": { id: "2" },
    "POST /v5/pins": { id: "77", board_id: "2" },
    "GET /v5/pins/77": { id: "77", board_id: "2" },
  });
  const g = await c.exchange("code", back);
  expect(g.accounts).toEqual([{ id: "2", name: "Driveways" }]);
  // The earlier end belongs to the access token, which renews by itself.
  expect(g.renew! < g.expires!).toBe(true);
  expect(hits[0]!.form.continuous_refresh).toBe("true");
  expect(hits[0]!.headers.get("authorization")).toMatch(/^Basic /);
  const account = g.accounts[0]!;
  expect(
    await c.post({
      grant: g,
      account,
      item,
      picture: { ...picture, url: null },
    }),
  ).toEqual({
    id: "77",
    state: "live",
    permalink: "https://www.pinterest.com/pin/77/",
  });
  expect(hits.at(-1)!.json).toMatchObject({
    board_id: "2",
    link: item.cta,
    alt_text: picture.alt,
    media_source: { data: picture.jpeg.toString("base64") },
  });
  expect(await c.look(g, { id: "1", name: "x" }, "77")).toBeNull();
});

it("retries only while nothing can have been posted", async () => {
  const account = { id: "55", name: "@harbor" };
  const outcome = async (c: Channel, answers: Answers) => {
    serve(answers);
    return c
      .post({ grant: grant(), account, item, picture })
      .then(() => "sent" as const)
      .catch(classifyFailure);
  };
  const lost = () => {
    throw new TypeError("fetch failed");
  };
  const down = () => new Response("", { status: 503 });
  const before = {
    "POST /v1.0/55/threads": { id: "c1" },
    "GET /v1.0/c1": { status: "FINISHED" },
  };
  const last = "POST /v1.0/55/threads_publish";
  for (const failing of [lost, down])
    expect(
      await outcome(threads(0), {
        ...before,
        "POST /v1.0/55/threads": failing,
      }),
    ).toMatchObject({ status: "retry" });
  for (const failing of [lost, down])
    expect(
      await outcome(threads(0), { ...before, [last]: failing }),
    ).toMatchObject({ status: "uncertain" });
  const refused = (status: number, headers = {}) => ({
    ...before,
    [last]: new Response("{}", { status, headers }),
  });
  expect(await outcome(threads(0), refused(401))).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/^Expired/),
  });
  expect(await outcome(threads(0), refused(400))).toMatchObject({
    status: "failed",
  });
  expect(
    await outcome(threads(0), refused(429, { "retry-after": "120" })),
  ).toMatchObject({ status: "retry", after: 120 });
  // A missing receipt is never treated as a sent post.
  expect(
    await outcome(channels.linkedin, {
      "POST /rest/images": {
        value: { uploadUrl: "https://a.linkedin.com/up", image: "i" },
      },
      "PUT /up": {},
      "POST /rest/posts": new Response(null, { status: 201 }),
    }),
  ).toMatchObject({ status: "uncertain" });
  expect(
    await outcome(channels.linkedin, {
      "POST /rest/images": {
        value: { uploadUrl: "https://evil.test/up", image: "i" },
      },
    }),
  ).toMatchObject({ status: "failed" });
});

it("gives an image an address that is private, exact and short-lived", () => {
  const review = { id: "r1", hash: "h1" },
    now = Date.now();
  vi.stubEnv("TOKEN_KEY", randomBytes(32).toString("base64"));
  expect(mediaLink("w1", review)).toBeNull();
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("DEMO_ENABLED", "false");
  vi.stubEnv("APP_URL", "http://app.test");
  expect(mediaLink("w1", review)).toBeNull();
  vi.stubEnv("APP_URL", "https://app.test");
  const url = mediaLink("w1", review, now)!;
  const token = /^https:\/\/app\.test\/v1\/media\/([\w-]+)\/image\.jpg$/.exec(
    url,
  )![1]!;
  expect(mediaTicket(token, now)).toMatchObject({
    workspace: "w1",
    review: "r1",
    hash: "h1",
  });
  expect(mediaTicket(token, now + 46 * 60000)).toBeNull();
  expect(
    mediaTicket(
      token.slice(0, -4) + (token.endsWith("AAAA") ? "BBBB" : "AAAA"),
    ),
  ).toBeNull();
  expect(mediaTicket("nonsense")).toBeNull();
  vi.stubEnv("TOKEN_KEY", randomBytes(32).toString("base64"));
  expect(mediaTicket(token, now)).toBeNull();
});
it("counts a form message once without keeping what it said", () => {
  const master = "m".repeat(32),
    raw = Buffer.from("name=Ana&phone=555");
  const id = formEvent(master, "w1", raw);
  expect(id).toBe(formEvent(master, "w1", raw));
  expect(id).not.toBe(formEvent(master, "w2", raw));
  expect(id).not.toContain("Ana");
  expect(formKey(master, "w1", 1)).not.toBe(formKey(master, "w1", 2));
  expect(sameKey("a", "a")).toBe(true);
  expect(sameKey("a", "ab")).toBe(false);
});
it("tells the owner which connections still need settings", () => {
  const env = {
    DOMAIN: "app.growth.test",
    META_APP_ID: "1",
    META_APP_SECRET: "secret-value",
    META_LIVE: "true",
    LINKEDIN_CLIENT_ID: "2",
  };
  const report = connectionReport(env);
  const state = Object.fromEntries(report.map((r) => [r.name, r.state]));
  expect(state).toMatchObject({
    "Facebook Pages": "live",
    Instagram: "test",
    LinkedIn: "incomplete",
    Pinterest: "off",
    "Payments with Stripe": "off",
  });
  // Only the chosen payment service is asked for.
  expect(state).not.toHaveProperty("Payments with Polar");
  expect(
    connectionReport({ ...env, BILLING_PROVIDER: "polar" })
      .map((r) => r.name)
      .filter((n) => n.startsWith("Payments")),
  ).toEqual(["Payments with Polar"]);
  expect(JSON.stringify(report)).not.toContain("secret-value");
  expect(report.find((r) => r.name === "LinkedIn")!.addresses[0]!.url).toBe(
    "https://app.growth.test/v1/channels/callback",
  );
  expect(brokenConnections(env)).toEqual([]);
  const broken = { ...env, LINKEDIN_LIVE: "true", BILLING_LIVE: "true" };
  expect(brokenConnections(broken).map((b) => b.name)).toEqual([
    "LINKEDIN_LIVE",
    "BILLING_LIVE",
  ]);
  expect(deploymentChecks(broken).map((f) => f.name)).toContain("BILLING_LIVE");
  // Every network has one row with the keys and the switch that the code reads.
  for (const n of networkIds) {
    const row = connections.find((c) => c.flag === channelFlags[n])!;
    expect(row.name).toBe(networks[n].channel);
    expect(row.keys).toEqual(channels[n].keys);
  }
});
it("knows what each network cannot post", () => {
  expect(channelProblem({ ...item, channel: "Facebook" })).toBe(
    "Unsupported channel.",
  );
  expect(
    channelProblem({ ...item, channel: "Instagram", graphic: null }),
  ).toBeTruthy();
  const soon = new Date(Date.now() + 86400000);
  expect(endsSoon(soon)).toBe(true);
  expect(endsSoon(null)).toBe(false);
  expect(endsSoon(new Date(Date.now() + 30 * 86400000))).toBe(false);
});
