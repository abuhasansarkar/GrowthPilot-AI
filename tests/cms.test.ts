import { afterEach, expect, it, vi } from "vitest";
import { serve, shop, site, type Loose } from "./fakes";
import type { Target } from "../packages/contracts/review";
import type { Item } from "../packages/contracts/studio";
import { logins, platformIds, platforms } from "../packages/contracts/website";
import { flow, outline, type Driver } from "../packages/providers/cms/base";
import { ghost, pass } from "../packages/providers/cms/ghost";
import { mapping, webflow } from "../packages/providers/cms/webflow";
import { ricos, wix } from "../packages/providers/cms/wix";
import { denied } from "../packages/providers/wordpress";
// Each fake keeps articles like the real platform does and changes the markup.
const item = {
  channel: "WordPress",
  title: "Wash & care for a driveway",
  slug: "wash-driveway",
  excerpt: "Simple steps & a contact.",
  description: "Simple steps.",
  outline: ["Before you start", "After the visit"],
  blocks: {
    type: "doc",
    content: [
      "Before you start\nMove the car first.",
      "Ask which soap is used.",
      "After the visit\nLet the surface dry.",
    ].map((text) => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    })),
  },
  source: site + "/driveways",
  cta: site + "/quote?utm_source=wordpress&utm_medium=article",
  graphic: { alt: "A clean driveway", layout: "wide" },
} as unknown as Item;
const picture = {
  png: Buffer.from("png"),
  url: "https://app.growthpilot-fixture.com/v1/media/x/image.jpg",
};
const target = (over: Partial<Target> = {}): Target => ({
  site,
  author: { id: "a1", name: "Ana" },
  category: { id: "place-1", name: "News" },
  tag: null,
  ...over,
});
const open = async () => true;
afterEach(() => vi.unstubAllGlobals());

it("drafts, publishes and verifies a Shopify article", async () => {
  const s = shop(),
    t = target({ platform: "shopify" });
  const { driver, catalog } = s.open();
  expect(await catalog(site)).toMatchObject({
    platform: "shopify",
    categories: [{ id: "place-1", name: "News" }],
  });
  await expect(catalog("https://other.com")).rejects.toThrow(/another web/);
  const cms = flow(driver, open, 0);
  const remote = await cms.deliver(t, item, undefined, picture);
  expect(s.articles[0]).toMatchObject({
    isPublished: false,
    handle: "wash-driveway",
    image: { altText: "A clean driveway" },
  });
  expect(remote.link).toBe(site + "/blogs/news/wash-driveway");
  expect((await cms.inspect(t, item, remote)).status).toBe("draft");
  const live = await cms.deliver(t, item, remote);
  expect(s.articles[0].isPublished).toBe(true);
  expect(live).toMatchObject({ id: remote.id });
  expect(live.hidden).toBeUndefined();
  expect((await cms.inspect(t, item, live)).status).toBe("published");
  // The access key of the store never travels in an address.
  expect(s.hits.some((h) => /t-1|secret/.test(h.url.href))).toBe(false);
  await expect(cms.deliver(t, item, undefined, picture)).rejects.toThrow(
    /Slug already exists/,
  );
});
it("stops at a changed Shopify draft, a refused login and a lost answer", async () => {
  const s = shop(),
    t = target({ platform: "shopify" });
  const cms = flow(s.open().driver, open, 0);
  const remote = await cms.deliver(t, item, undefined, picture);
  s.articles[0].body += "<p>Added by hand</p>";
  await expect(cms.deliver(t, item, remote)).rejects.toMatchObject({
    status: "conflict",
  });
  expect(s.articles[0].isPublished).toBe(false);
  s.fail("denied");
  await expect(cms.deliver(t, item, remote)).rejects.toMatchObject({
    status: "paused",
    message: denied,
  });
  s.fail("login");
  await expect(
    flow(s.open().driver, open, 0).deliver(t, item, undefined, picture),
  ).rejects.toMatchObject({
    status: "paused",
    message: expect.stringMatching(/organization/),
  });
  s.articles.length = 0;
  s.fail("lost");
  // Nobody knows whether the article exists now, so it is not a clean failure.
  await expect(
    cms.deliver(t, item, undefined, picture),
  ).rejects.not.toMatchObject({ status: "paused" });
});

it("maps the fields of a Webflow collection and refuses one it cannot fill", () => {
  const field = (slug: string, type: string, isRequired = false) => ({
    slug,
    type,
    isRequired,
  });
  const base = [
    field("name", "PlainText", true),
    field("slug", "PlainText", true),
  ];
  expect(
    mapping([
      ...base,
      field("sidebar", "RichText"),
      field("post-body", "RichText"),
      field("post-summary", "PlainText"),
      field("main-image", "Image"),
    ]),
  ).toEqual({
    body: "post-body",
    summary: "post-summary",
    image: "main-image",
    open: [],
  });
  expect(
    mapping([
      ...base,
      field("body", "RichText"),
      field("author", "Reference", true),
    ]).open,
  ).toEqual(["author"]);
});
it("drafts and publishes a Webflow item", async () => {
  const entries: Loose[] = [];
  let queued = true;
  const hits = serve(({ url, method, body, headers }) => {
    expect(headers.get("authorization")).toBe("Bearer site-token");
    const path = url.pathname.replace("/v2/", "");
    if (path === "sites")
      return Response.json({
        sites: [
          {
            id: "s1",
            displayName: "Harbor",
            shortName: "harbor",
            customDomains: [{ url: new URL(site).hostname }],
          },
        ],
      });
    if (path === "sites/s1/collections")
      return Response.json({ collections: [{ id: "place-1" }] });
    if (path === "collections/place-1")
      return Response.json({
        id: "place-1",
        slug: "blog",
        displayName: "Blog posts",
        fields: [
          { slug: "name", type: "PlainText", isRequired: true },
          { slug: "slug", type: "PlainText", isRequired: true },
          { slug: "post-body", type: "RichText" },
          { slug: "post-summary", type: "PlainText" },
          { slug: "main-image", type: "Image" },
        ],
      });
    if (path.endsWith("/items") && method === "POST") {
      if (entries.some((e) => e.fieldData.slug === body.fieldData.slug))
        return Response.json(
          { message: "Validation Error", details: [{ param: "slug" }] },
          { status: 400 },
        );
      entries.push({
        id: "e1",
        lastPublished: null,
        lastUpdated: "1",
        isDraft: body.isDraft,
        isArchived: false,
        fieldData: {
          ...body.fieldData,
          "post-body": body.fieldData["post-body"].replaceAll(
            "<p>",
            '<p id="">',
          ),
        },
      });
      return Response.json(entries[0], { status: 202 });
    }
    if (path.endsWith("/publish")) {
      if (queued)
        Object.assign(entries[0], { lastPublished: "2", isDraft: false });
      return Response.json(
        { publishedItemIds: queued ? body.itemIds : [], errors: [] },
        { status: 202 },
      );
    }
    return entries[0]
      ? Response.json(entries[0])
      : new Response("{}", { status: 404 });
  });
  const { driver, catalog } = webflow({ token: "site-token" });
  expect((await catalog(site)).categories).toEqual([
    { id: "place-1", name: "Blog posts" },
  ]);
  const cms = flow(driver, async () => false, 0),
    t = target({ platform: "webflow" });
  const remote = await cms.deliver(t, item, undefined, picture);
  expect(entries[0]).toMatchObject({
    isDraft: true,
    fieldData: { "main-image": { url: picture.url, alt: "A clean driveway" } },
  });
  await expect(cms.deliver(t, item, undefined, picture)).rejects.toThrow(
    /Slug already exists/,
  );
  queued = false;
  await expect(cms.deliver(t, item, remote)).rejects.toThrow(/did not publish/);
  queued = true;
  // The page does not open for visitors yet. The receipt says so.
  expect(await cms.deliver(t, item, remote)).toMatchObject({
    link: site + "/blog/wash-driveway",
    hidden: true,
  });
  expect(hits.every((h) => h.url.hostname === "api.webflow.com")).toBe(true);
});

it("signs Ghost requests and refuses to overwrite an edit", async () => {
  const key = "64f000000000000000000001:" + "ab".repeat(32);
  const [head, claims] = pass(key, 1_000_000)
    .split(".")
    .slice(0, 2)
    .map((p) => JSON.parse(Buffer.from(p, "base64url").toString()));
  expect(head).toEqual({
    alg: "HS256",
    typ: "JWT",
    kid: "64f000000000000000000001",
  });
  expect(claims).toEqual({ iat: 1000, exp: 1300, aud: "/admin/" });
  let post: Loose = null,
    clash = false;
  const { driver, catalog } = ghost(
    { url: "https://harbor.ghost.io", key },
    async (path, c = {}) => {
      expect(c.headers?.Authorization).toMatch(/^Ghost /);
      const ok = (data: unknown) => ({ status: 200, data });
      if (path.endsWith("/site/"))
        return ok({ site: { title: "Harbor", url: site + "/" } });
      if (path.includes("/tags/"))
        return ok({ tags: [{ id: "t1", name: "Care" }] });
      if (path.includes("/images/upload/")) {
        expect(c.form).toBeInstanceOf(FormData);
        return ok({ images: [{ url: site + "/content/x.png" }] });
      }
      if (path.includes("/posts/slug/"))
        return post ? ok({}) : { status: 404, data: null };
      if (c.method === "PUT") {
        if (clash) return { status: 409, data: null };
        const [sent] = (c.json as Loose).posts;
        expect(sent.updated_at).toBe(post.updated_at);
        post = { ...post, status: "published", updated_at: "2" };
      } else if (c.json) {
        const [sent] = (c.json as Loose).posts;
        post = {
          ...sent,
          id: "p1",
          html: sent.html.replace("<h2>", '<h2 id="before">'),
          url: site + "/" + sent.slug + "/",
          updated_at: "1",
        };
      }
      return ok({ posts: [post] });
    },
  );
  expect(await catalog(site)).toMatchObject({ tags: [{ name: "Care" }] });
  const cms = flow(driver, open, 0);
  const t = target({
    platform: "ghost",
    category: null,
    tag: { id: "t1", name: "Care" },
  });
  const remote = await cms.deliver(t, item, undefined, picture);
  expect(post).toMatchObject({
    status: "draft",
    tags: [{ name: "Care" }],
    feature_image_alt: "A clean driveway",
  });
  clash = true;
  await expect(cms.deliver(t, item, remote)).rejects.toThrow(/changed/);
  clash = false;
  expect((await cms.deliver(t, item, remote)).link).toBe(
    site + "/wash-driveway/",
  );
});

// Writes the document format of Wix from our simple HTML.
function document(html: string) {
  const text = (value: string, url?: string) => ({
    type: "TEXT",
    textData: {
      text: value
        .replaceAll("&amp;", "&")
        .replaceAll("&#39;", "'")
        .replaceAll("&quot;", '"'),
      decorations: url ? [{ type: "LINK", linkData: { link: { url } } }] : [],
    },
  });
  return {
    nodes: [...html.matchAll(/<(h2|p)>([\s\S]*?)<\/\1>/g)].map(
      ([, tag, body]) => ({
        type: tag === "h2" ? "HEADING" : "PARAGRAPH",
        nodes: body!
          .split(/(<a [^>]*>[^<]*<\/a>)/)
          .filter(Boolean)
          .map((part) => {
            const link = /href="([^"]*)">([^<]*)/.exec(part);
            return link
              ? text(link[2]!, link[1]!.replaceAll("&amp;", "&"))
              : text(part);
          }),
      }),
    ),
  };
}
it("drafts and publishes a Wix post after its image is ready", async () => {
  let draft: Loose = null,
    polls = 0;
  serve(({ url, body, headers }) => {
    const path = url.pathname.slice(1);
    if (path === "site-list/v2/sites/query") {
      expect(headers.get("wix-account-id")).toBe("acc");
      return Response.json({
        sites: [{ id: "w1", displayName: "Harbor", viewUrl: site }],
      });
    }
    expect(headers.get("wix-site-id")).toBe("w1");
    if (path === "members/v1/members")
      return Response.json({
        members: [{ id: "a1", profile: { nickname: "Ana" } }],
      });
    if (path === "blog/v3/categories")
      return Response.json({ categories: [{ id: "place-1", label: "News" }] });
    if (path.endsWith("to-ricos"))
      return Response.json({ document: document(body.html) });
    if (path.endsWith("files/import"))
      return Response.json({ file: { id: "f1", operationStatus: "PENDING" } });
    if (path.endsWith("get-file-by-id"))
      return Response.json({
        file: { id: "f1", operationStatus: ++polls > 1 ? "READY" : "PENDING" },
      });
    if (path === "blog/v3/draft-posts") {
      expect(polls).toBe(2);
      draft = {
        ...body.draftPost,
        id: "d1",
        status: "UNPUBLISHED",
        url: { base: site, path: "/post/" + body.draftPost.seoSlug },
      };
    }
    if (path.endsWith("/publish")) draft.status = "PUBLISHED";
    return Response.json({ draftPost: draft });
  });
  const { driver, catalog } = wix({ account: "acc", key: "k" }, 0);
  expect(await catalog(site)).toMatchObject({
    author: { id: "a1", name: "Ana" },
    categories: [{ id: "place-1", name: "News" }],
  });
  await expect(
    wix({ account: "acc", key: "k" }).catalog("https://other.com"),
  ).rejects.toThrow(/no published site/);
  const cms = flow(driver, open, 0),
    t = target({ platform: "wix" });
  const remote = await cms.deliver(t, item, undefined, picture);
  expect(draft).toMatchObject({
    memberId: "a1",
    categoryIds: ["place-1"],
    media: { altText: "A clean driveway" },
  });
  expect((await cms.deliver(t, item, remote)).link).toBe(
    site + "/post/wash-driveway",
  );
});
it("reads headings, text and links the same way in every format", () => {
  const html =
    '<h2>One</h2><p>Two <a href="https://a.test/x?a=1&amp;b=2">three</a> four</p>';
  const expected = "# One\nTwo three(https://a.test/x?a=1&b=2) four";
  expect(outline(html)).toBe(expected);
  expect(outline(html.replace("<p>", '<div><p class="x">') + "</div>")).toBe(
    expected,
  );
  expect(ricos(document(html).nodes)).toBe(expected);
  expect(outline(html.replace("four", "five"))).not.toBe(expected);
  expect(outline(html.replace("b=2", "b=3"))).not.toBe(expected);
});
it("reports an uncertain result when a publication cannot be confirmed", async () => {
  const stored = {
    id: "1",
    live: false,
    link: site + "/a",
    revision: "1",
    slug: item.slug,
    title: item.title,
    content: "",
    media: "",
  };
  const driver: Driver = {
    name: "Test",
    read: async () => stored,
    create: async () => "1",
    publish: async () => {},
  };
  const { html } = await import("../packages/contracts/review");
  stored.content = outline(html(item));
  const cms = flow(driver, open, 0);
  const remote = await cms.deliver(target(), item, undefined, picture);
  await expect(cms.deliver(target(), item, remote)).rejects.toMatchObject({
    status: "uncertain",
  });
});
it("describes a login for each platform and checks what was typed", () => {
  for (const p of platformIds) {
    const names = platforms[p].fields.map((f) => f.name).sort();
    expect(Object.keys(logins[p].shape).sort()).toEqual(names);
    expect(platforms[p].fields.some((f) => f.secret)).toBe(true);
  }
  expect(
    logins.shopify.safeParse({ shop: "evil.com", client: "a", secret: "b" })
      .success,
  ).toBe(false);
  expect(
    logins.ghost.safeParse({ url: "http://a.ghost.io", key: "x" }).success,
  ).toBe(false);
});
