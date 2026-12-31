import { vi } from "vitest";
import { logins } from "../packages/contracts/website";
import { shopify } from "../packages/providers/cms/shopify";
// Small copies of outside services. They answer like the real ones and keep
// what they receive, so a test can check it.
export const site = "https://shop.growthpilot-fixture.com";
// Whatever a platform would send as JSON.
export type Loose = ReturnType<typeof JSON.parse>;
type Hit = { method: string; url: URL; body: Loose; headers: Headers };
export function serve(answer: (hit: Hit) => Response | Promise<Response>) {
  const hits: Hit[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const raw = init.body;
      const hit = {
        method: init.method ?? "GET",
        url: new URL(input),
        headers: new Headers(init.headers),
        body:
          typeof raw === "string"
            ? JSON.parse(raw)
            : raw instanceof URLSearchParams
              ? Object.fromEntries(raw)
              : undefined,
      };
      hits.push(hit);
      return answer(hit);
    }),
  );
  return hits;
}
export function shop() {
  const articles: Loose[] = [];
  let fail = "";
  const hits = serve(({ url, body }) => {
    if (url.pathname.endsWith("access_token"))
      return Response.json(
        fail === "login"
          ? { error: "shop_not_permitted" }
          : { access_token: "t-1", scope: "write_content", expires_in: 86399 },
        { status: fail === "login" ? 400 : 200 },
      );
    const { query, variables: v } = body;
    const reply = (data: object) => Response.json({ data });
    if (fail === "denied") return new Response("", { status: 401 });
    if (query.includes("currentAppInstallation"))
      return reply({
        shop: {
          name: "Harbor",
          myshopifyDomain: "harbor.myshopify.com",
          primaryDomain: { host: new URL(site).hostname },
        },
        blogs: {
          nodes: [{ id: "place-1", title: "News", handle: "news" }],
        },
        currentAppInstallation: {
          accessScopes: [
            { handle: "write_content" },
            { handle: "read_content" },
          ],
        },
      });
    if (query.includes("articles("))
      return reply({
        articles: {
          nodes: articles.filter((a) => v.q === "handle:" + a.handle),
        },
      });
    if (query.includes("articleCreate")) {
      if (fail === "lost") throw new TypeError("fetch failed");
      const { article: a } = v;
      articles.push({
        id: "gid://shopify/Article/9",
        handle: a.handle,
        title: a.title,
        // The editor of the platform drops line breaks between blocks.
        body: a.body.replaceAll("\n", ""),
        summary: a.summary,
        isPublished: a.isPublished,
        updatedAt: "2026-12-30T10:00:00Z",
        image: a.image
          ? {
              url: "https://cdn.shopify.com/x.jpg?v=1",
              altText: a.image.altText,
            }
          : null,
        blog: { id: a.blogId, handle: "news" },
      });
      return reply({
        articleCreate: {
          article: { id: "gid://shopify/Article/9" },
          userErrors: [],
        },
      });
    }
    const found = articles.find((a) => a.id === v.id);
    if (query.includes("articleUpdate")) {
      Object.assign(found, v.article, { updatedAt: "2026-12-30T11:00:00Z" });
      return reply({ articleUpdate: { userErrors: [] } });
    }
    return reply({ article: found ?? null });
  });
  // The login that a store owner would type.
  const login = logins.shopify.parse({
    shop: "https://Harbor.myshopify.com/admin",
    client: "c",
    secret: "s",
  });
  return {
    articles,
    hits,
    login,
    fail: (kind: string) => (fail = kind),
    open: () => shopify(login),
  };
}
