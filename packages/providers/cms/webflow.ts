import { z } from "zod";
import { html, type Catalog } from "../../contracts/review";
import type { Logins } from "../../contracts/website";
import { WpError } from "../wordpress";
import { api, before, outline, taken, type Driver } from "./base";
// Checked against the Data API v2 on 2026-12-30. See docs/providers.md.
const name = "Webflow";
const root = "https://api.webflow.com/v2/";
const field = z.object({
  slug: z.string(),
  type: z.string(),
  isRequired: z.boolean().default(false),
});
const collection = z.object({
  id: z.string(),
  slug: z.string(),
  displayName: z.string(),
  fields: z.array(field),
});
const entry = z.object({
  id: z.string(),
  lastPublished: z.string().nullable(),
  lastUpdated: z.string().nullable(),
  isDraft: z.boolean(),
  isArchived: z.boolean(),
  fieldData: z.record(z.string(), z.unknown()),
});
const picture = z.object({ url: z.string(), alt: z.string().nullish() });
// Every blog has its own fields. Take the usual names first, then the first of its kind.
export function mapping(fields: z.infer<typeof field>[]) {
  const own = fields.filter((f) => !["name", "slug"].includes(f.slug));
  const pick = (type: string, like: RegExp, any = true) => {
    const all = own.filter((f) => f.type === type);
    return (all.find((f) => like.test(f.slug)) ?? (any ? all[0] : undefined))
      ?.slug;
  };
  const map = {
    body: pick("RichText", /body|content|article/),
    summary: pick("PlainText", /summary|excerpt|description|intro/, false),
    image: pick("Image", /main|cover|hero|featured|header|post/),
  };
  const open = own.filter(
    (f) => f.isRequired && !Object.values(map).includes(f.slug),
  );
  return { ...map, open: open.map((f) => f.slug) };
}
export function webflow(login: Logins["webflow"]) {
  const headers = { Authorization: "Bearer " + login.token };
  const get = async (path: string, allow?: number[]) =>
    api(name, root + path, { headers, allow });
  const places = new Map<string, Promise<z.infer<typeof collection>>>();
  const place = (id: string) => {
    if (!places.has(id))
      places.set(
        id,
        get("collections/" + encodeURIComponent(id)).then((r) =>
          collection.parse(r.data),
        ),
      );
    return places.get(id)!;
  };
  const items = (id: string) =>
    root + "collections/" + encodeURIComponent(id) + "/items";
  const chosen = (target: { category: { id: string | number } | null }) => {
    if (!target.category)
      throw new WpError(
        "paused",
        "Choose a collection and request approval again.",
      );
    return String(target.category.id);
  };
  const driver: Driver = {
    name,
    async read(id, target) {
      const at = chosen(target),
        c = await place(at),
        map = mapping(c.fields);
      const { status, data } = await api(
        name,
        items(at) + "/" + encodeURIComponent(id),
        { headers, allow: [404] },
      );
      if (status === 404) return null;
      const e = entry.parse(data),
        f = e.fieldData;
      if (e.isArchived) return null;
      const text = (key?: string) =>
        key && typeof f[key] === "string" ? (f[key] as string) : "";
      const image = map.image
        ? picture.safeParse(f[map.image]).data
        : undefined;
      return {
        id: e.id,
        live: !!e.lastPublished && !e.isDraft,
        link: target.site + "/" + c.slug + "/" + text("slug"),
        revision: e.lastUpdated ?? "",
        slug: text("slug"),
        title: text("name"),
        content: outline(text(map.body)),
        ...(map.summary ? { excerpt: text(map.summary) } : {}),
        ...(map.image ? { alt: image?.alt ?? "" } : {}),
        media: image?.url ?? "",
      };
    },
    async create(target, item, image) {
      const at = chosen(target);
      const c = await before(name, () => place(at));
      const map = mapping(c.fields);
      if (!map.body || map.open.length)
        throw new WpError(
          "paused",
          "This collection requires more fields than an article has: " +
            (map.open.join(", ") || "rich text") +
            ". Make them optional in Webflow.",
        );
      if (item.graphic && !map.image)
        throw new WpError(
          "paused",
          "This collection has no image field. Remove the image or add the field.",
        );
      const { status, data } = await api(name, items(at), {
        headers,
        json: {
          isArchived: false,
          isDraft: true,
          fieldData: {
            name: item.title,
            slug: item.slug,
            [map.body]: html(item),
            ...(map.summary ? { [map.summary]: item.excerpt } : {}),
            ...(item.graphic && image
              ? { [map.image!]: { url: image.url, alt: item.graphic.alt } }
              : {}),
          },
        },
        // Webflow reports a used address as a failed validation.
        allow: [400, 409],
      });
      if (status === 409 || /slug/i.test(JSON.stringify(data ?? "")))
        if (status >= 400) throw taken();
      if (status >= 400)
        throw new WpError(
          "conflict",
          "Webflow refused the item. Check the fields of the collection.",
        );
      return z.object({ id: z.string() }).parse(data).id;
    },
    async publish(now, target) {
      const { status, data } = await api(
        name,
        items(chosen(target)) + "/publish",
        {
          headers,
          json: { itemIds: [now.id] },
          allow: [409],
        },
      );
      const done = z
        .object({ publishedItemIds: z.array(z.string()) })
        .safeParse(data).data;
      if (status === 409 || (done && !done.publishedItemIds.includes(now.id)))
        throw new WpError(
          "conflict",
          "Webflow did not publish the item. Publish the whole site once in Webflow, then try again.",
        );
    },
  };
  return {
    driver,
    async catalog(site: string): Promise<Catalog> {
      const { sites } = z
        .object({
          sites: z.array(
            z.object({
              id: z.string(),
              displayName: z.string(),
              shortName: z.string(),
              customDomains: z.array(z.object({ url: z.string() })).nullish(),
            }),
          ),
        })
        .parse((await get("sites")).data);
      const host = new URL(site).hostname;
      const own = sites.find(
        (s) =>
          s.shortName + ".webflow.io" === host ||
          s.customDomains?.some(
            (d) => d.url.replace(/^https?:\/\//, "").split("/")[0] === host,
          ),
      );
      if (!own)
        throw new WpError(
          "paused",
          "This token belongs to a site with another web address. Verify that address in Brand Hub first.",
        );
      const { collections } = z
        .object({ collections: z.array(z.object({ id: z.string() })) })
        .parse((await get("sites/" + own.id + "/collections")).data);
      const usable: Catalog["categories"] = [];
      for (const { id } of collections.slice(0, 20)) {
        const c = await place(id),
          map = mapping(c.fields);
        if (map.body && !map.open.length)
          usable.push({ id: c.id, name: c.displayName });
      }
      if (!usable.length)
        throw new WpError(
          "paused",
          "No collection can take an article. It needs a rich text field, and no other required fields than name, slug, summary and image.",
        );
      return {
        platform: "webflow",
        site,
        author: { id: own.id, name: own.displayName },
        categories: usable,
        tags: [],
        publish: true,
        upload: true,
      };
    },
  };
}
