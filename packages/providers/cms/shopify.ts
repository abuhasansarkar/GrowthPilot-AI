import { z } from "zod";
import { html, type Catalog, type Target } from "../../contracts/review";
import type { Item } from "../../contracts/studio";
import type { Logins } from "../../contracts/website";
import { denied, WpError } from "../wordpress";
import { api, before, outline, plain, taken, type Driver } from "./base";
// Checked against the 2026-10 Admin API on 2026-12-30. See docs/providers.md.
const version = "2026-10";
const name = "Shopify";
const id = z.string();
const blog = z.object({ id, title: z.string(), handle: z.string() });
const article = z.object({
  id,
  handle: z.string(),
  title: z.string(),
  body: z.string(),
  summary: z.string().nullable(),
  isPublished: z.boolean(),
  updatedAt: z.string().nullable(),
  image: z
    .object({ url: z.string(), altText: z.string().nullable() })
    .nullable(),
  blog: z.object({ id, handle: z.string() }),
});
const fields =
  "id handle title body summary isPublished updatedAt image { url altText } blog { id handle }";
const problems = z.array(
  z.object({ code: z.string().nullable(), message: z.string() }),
);
export function shopify(login: Logins["shopify"]) {
  const host = "https://" + login.shop + "/admin/";
  let key: Promise<string> | undefined;
  // Valid for a day. One is requested for each delivery, so none is stored.
  const token = () =>
    (key ??= api(name, host + "oauth/access_token", {
      form: {
        grant_type: "client_credentials",
        client_id: login.client,
        client_secret: login.secret,
      },
      allow: [400, 404],
    }).then(({ status, data }) => {
      if (status !== 200)
        throw new WpError(
          "paused",
          "Shopify refused the sign-in. Install the app on this store and keep both in the same organization.",
        );
      return z.object({ access_token: z.string() }).parse(data).access_token;
    }));
  async function ask<T extends z.ZodType>(
    shape: T,
    query: string,
    variables: object = {},
  ): Promise<z.infer<T>> {
    const access = await before(name, token);
    const { data } = await api(
      name,
      host + "api/" + version + "/graphql.json",
      {
        headers: { "X-Shopify-Access-Token": access },
        json: { query, variables },
      },
    );
    const reply = z
      .object({
        data: z.unknown(),
        errors: z
          .array(
            z.object({
              extensions: z.object({ code: z.string().optional() }).optional(),
            }),
          )
          .optional(),
      })
      .parse(data);
    // Shopify answers 200 also when it did not run the request.
    const code = reply.errors?.[0]?.extensions?.code;
    if (code === "THROTTLED")
      throw new WpError(
        "paused",
        "Shopify limits requests right now. Try again in a minute.",
      );
    if (code === "ACCESS_DENIED") throw new WpError("paused", denied);
    if (reply.errors?.length)
      throw new WpError("conflict", "Shopify refused the request.");
    return shape.parse(reply.data);
  }
  function check(errors: z.infer<typeof problems>) {
    if (errors.some((e) => e.code === "TAKEN")) throw taken();
    if (errors[0])
      throw new WpError(
        "conflict",
        "Shopify refused the article: " + errors[0].message.slice(0, 200),
      );
  }
  const driver: Driver = {
    name,
    async read(id, target) {
      const { article: a } = await ask(
        z.object({ article: article.nullable() }),
        "query($id: ID!) { article(id: $id) { " + fields + " } }",
        { id },
      );
      return (
        a && {
          id: a.id,
          live: a.isPublished,
          link: target.site + "/blogs/" + a.blog.handle + "/" + a.handle,
          revision: a.updatedAt ?? "",
          slug: a.handle,
          title: a.title,
          content: outline(a.body),
          excerpt: plain(a.summary ?? ""),
          alt: a.image?.altText ?? "",
          place: a.blog.id,
          media: a.image?.url ?? "",
        }
      );
    },
    async create(target: Target, item: Item, picture) {
      if (!target.category)
        throw new WpError(
          "paused",
          "Choose a blog and request approval again.",
        );
      const { articles } = await before(name, () =>
        ask(
          z.object({
            articles: z.object({ nodes: z.array(z.object({ handle: id })) }),
          }),
          "query($q: String!) { articles(first: 5, query: $q) { nodes { handle } } }",
          { q: "handle:" + item.slug },
        ),
      );
      if (articles.nodes.some((a) => a.handle === item.slug)) throw taken();
      const { articleCreate: made } = await ask(
        z.object({
          articleCreate: z.object({
            article: z.object({ id }).nullable(),
            userErrors: problems,
          }),
        }),
        "mutation($article: ArticleCreateInput!) { articleCreate(article: $article) { article { id } userErrors { code message } } }",
        {
          article: {
            blogId: target.category.id,
            title: item.title,
            handle: item.slug,
            body: html(item),
            summary: item.excerpt
              .replaceAll("&", "&amp;")
              .replaceAll("<", "&lt;"),
            isPublished: false,
            author: { name: target.author.name },
            ...(item.graphic && picture
              ? { image: { url: picture.url, altText: item.graphic.alt } }
              : {}),
          },
        },
      );
      check(made.userErrors);
      if (!made.article) throw Error("No article");
      return made.article.id;
    },
    async publish(now) {
      const { articleUpdate } = await ask(
        z.object({ articleUpdate: z.object({ userErrors: problems }) }),
        "mutation($id: ID!, $article: ArticleUpdateInput!) { articleUpdate(id: $id, article: $article) { userErrors { code message } } }",
        { id: now.id, article: { isPublished: true } },
      );
      check(articleUpdate.userErrors);
    },
  };
  return {
    driver,
    async catalog(site: string): Promise<Catalog> {
      const found = await ask(
        z.object({
          shop: z.object({
            name: z.string(),
            myshopifyDomain: z.string(),
            primaryDomain: z.object({ host: z.string() }),
          }),
          blogs: z.object({ nodes: z.array(blog) }),
          currentAppInstallation: z.object({
            accessScopes: z.array(z.object({ handle: z.string() })),
          }),
        }),
        "{ shop { name myshopifyDomain primaryDomain { host } } blogs(first: 100) { nodes { id title handle } } currentAppInstallation { accessScopes { handle } } }",
      );
      const { shop } = found;
      if (
        ![shop.primaryDomain.host, shop.myshopifyDomain].includes(
          new URL(site).hostname,
        )
      )
        throw new WpError(
          "paused",
          "This store uses another web address. Verify that address in Brand Hub first.",
        );
      const scopes = found.currentAppInstallation.accessScopes.map(
        (s) => s.handle,
      );
      const may = (verb: string) =>
        scopes.includes(verb + "_content") ||
        scopes.includes(verb + "_online_store_pages");
      if (!may("write") || !may("read"))
        throw new WpError(
          "paused",
          "Allow read_content and write_content for the app, then install it again.",
        );
      if (!found.blogs.nodes.length)
        throw new WpError("paused", "Create a blog in Shopify first.");
      return {
        platform: "shopify",
        site,
        author: { id: shop.myshopifyDomain, name: shop.name },
        categories: found.blogs.nodes.map((b) => ({ id: b.id, name: b.title })),
        tags: [],
        publish: true,
        upload: true,
      };
    },
  };
}
