import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import { html, type Catalog } from "../../contracts/review";
import type { Logins } from "../../contracts/website";
import { WpError } from "../wordpress";
import { api, before, word, type Driver } from "./base";
// Checked against the Blog, Ricos, Media, Members and Sites APIs on 2026-12-30. See docs/providers.md.
const name = "Wix";
const root = "https://www.wixapis.com/";
type Ricos = {
  type?: string;
  nodes?: Ricos[];
  textData?: {
    text?: string;
    decorations?: { type?: string; linkData?: { link?: { url?: string } } }[];
  };
};
// The same reading as outline(), for the document format of Wix.
export function ricos(nodes: Ricos[]) {
  const lines: string[] = [];
  const inline = (list: Ricos[]) => {
    let text = "",
      link = "";
    const close = () => {
      if (link) text += "(" + link + ")";
      link = "";
    };
    for (const n of list) {
      const url =
        n.textData?.decorations?.find((d) => d.type === "LINK")?.linkData?.link
          ?.url ?? "";
      if (url !== link) close();
      link = url;
      text += n.type === "TEXT" ? (n.textData?.text ?? "") : " ";
    }
    close();
    return word(text);
  };
  const walk = (list: Ricos[]) => {
    for (const n of list) {
      const kids = n.nodes ?? [];
      if (n.type === "PARAGRAPH" || n.type === "HEADING") {
        const text = inline(kids);
        if (text) lines.push((n.type === "HEADING" ? "# " : "") + text);
      } else walk(kids);
    }
  };
  walk(nodes);
  return lines.join("\n");
}
const draft = z.object({
  id: z.string(),
  title: z.string().default(""),
  excerpt: z.string().default(""),
  status: z.string(),
  seoSlug: z.string().default(""),
  editedDate: z.string().nullish(),
  categoryIds: z.array(z.string()).default([]),
  url: z.object({ base: z.string(), path: z.string() }).optional(),
  richContent: z.object({ nodes: z.array(z.unknown()) }).optional(),
  media: z
    .object({
      altText: z.string().nullish(),
      wixMedia: z
        .object({ image: z.object({ id: z.string() }).nullish() })
        .nullish(),
    })
    .nullish(),
});
export function wix(login: Logins["wix"], wait = 1000) {
  const auth = { Authorization: login.key };
  let own: Promise<{ id: string; name: string }> | undefined;
  // The account finds the site by its address, so nobody has to look up an ID.
  const find = (site: string) =>
    (own ??= api(name, root + "site-list/v2/sites/query", {
      headers: { ...auth, "wix-account-id": login.account },
      json: { query: { cursorPaging: { limit: 100 } } },
    }).then(({ data }) => {
      const match = z
        .object({
          sites: z.array(
            z.object({
              id: z.string(),
              displayName: z.string().nullish(),
              viewUrl: z.string().nullish(),
            }),
          ),
        })
        .parse(data)
        .sites.find(
          (s) =>
            s.viewUrl &&
            URL.canParse(s.viewUrl) &&
            new URL(s.viewUrl).hostname === new URL(site).hostname,
        );
      if (!match)
        throw new WpError(
          "paused",
          "This account has no published site with that web address. Verify the address that visitors see in Brand Hub first.",
        );
      return { id: match.id, name: match.displayName || "Site owner" };
    }));
  const call = async (
    site: string,
    path: string,
    c: Parameters<typeof api>[2] = {},
  ) =>
    api(name, root + path, {
      ...c,
      headers: { ...auth, "wix-site-id": (await find(site)).id },
    });
  async function upload(site: string, url: string) {
    const shape = z.object({
      file: z.object({
        id: z.string(),
        operationStatus: z.string().default("READY"),
      }),
    });
    let { file } = shape.parse(
      (
        await call(site, "site-media/v1/files/import", {
          json: {
            url,
            displayName: "growthpilot.jpg",
            mimeType: "image/jpeg",
            mediaType: "IMAGE",
          },
        })
      ).data,
    );
    for (let i = 0; i < 15 && file.operationStatus === "PENDING"; i++) {
      await pause(wait);
      file = shape.parse(
        (
          await call(
            site,
            "site-media/v1/files/get-file-by-id?fileId=" +
              encodeURIComponent(file.id),
          )
        ).data,
      ).file;
    }
    if (file.operationStatus !== "READY")
      throw new WpError("paused", "Wix could not load the image. Try again.");
    return file.id;
  }
  const driver: Driver = {
    name,
    async read(id, target) {
      const { status, data } = await call(
        target.site,
        "blog/v3/draft-posts/" +
          encodeURIComponent(id) +
          "?fieldsets=URL&fieldsets=RICH_CONTENT",
        { allow: [404] },
      );
      if (status === 404) return null;
      const p = z.object({ draftPost: draft }).parse(data).draftPost;
      if (p.status === "DELETED") return null;
      return {
        id: p.id,
        live: p.status === "PUBLISHED",
        link: p.url ? p.url.base.replace(/\/$/, "") + p.url.path : target.site,
        revision: p.editedDate ?? "",
        slug: p.seoSlug,
        title: p.title,
        content: ricos((p.richContent?.nodes ?? []) as Ricos[]),
        excerpt: p.excerpt,
        alt: p.media?.altText ?? "",
        ...(target.category
          ? {
              place: p.categoryIds.includes(String(target.category.id))
                ? String(target.category.id)
                : "",
            }
          : {}),
        media: p.media?.wixMedia?.image?.id ?? "",
      };
    },
    async create(target, item, picture) {
      const source = html(item);
      if (source.length > 30000)
        throw new WpError("paused", "Shorten the article for Wix.");
      // Nothing is visible in the blog until the draft is created.
      const { document, image } = await before(name, async () => ({
        document: z
          .object({ document: z.record(z.string(), z.unknown()) })
          .parse(
            (
              await call(
                target.site,
                "ricos/v1/ricos-document/convert/to-ricos",
                {
                  json: {
                    html: source,
                    options: { plugins: ["HEADING", "LINK"] },
                  },
                },
              )
            ).data,
          ).document,
        image:
          item.graphic && picture
            ? await upload(target.site, picture.url)
            : null,
      }));
      const { data } = await call(target.site, "blog/v3/draft-posts", {
        json: {
          draftPost: {
            title: item.title,
            excerpt: item.excerpt,
            seoSlug: item.slug,
            richContent: document,
            ...(target.author.id === "owner"
              ? {}
              : { memberId: String(target.author.id) }),
            ...(target.category
              ? { categoryIds: [String(target.category.id)] }
              : {}),
            ...(image
              ? {
                  media: {
                    wixMedia: { image: { id: image } },
                    displayed: true,
                    custom: true,
                    altText: item.graphic!.alt,
                  },
                }
              : {}),
          },
        },
      });
      return z.object({ draftPost: z.object({ id: z.string() }) }).parse(data)
        .draftPost.id;
    },
    async publish(now, target) {
      await call(
        target.site,
        "blog/v3/draft-posts/" + encodeURIComponent(now.id) + "/publish",
        { method: "POST" },
      );
    },
  };
  return {
    driver,
    async catalog(site: string): Promise<Catalog> {
      const { name: title } = await find(site);
      const { members } = z
        .object({
          members: z
            .array(
              z.object({
                id: z.string(),
                profile: z.object({ nickname: z.string().nullish() }).nullish(),
              }),
            )
            .default([]),
        })
        .parse((await call(site, "members/v1/members?paging.limit=100")).data);
      const { status, data } = await call(
        site,
        "blog/v3/categories?paging.limit=100",
        { allow: [428] },
      );
      if (status === 428)
        throw new WpError("paused", "Add the Wix Blog app to this site first.");
      const { categories } = z
        .object({
          categories: z
            .array(z.object({ id: z.string(), label: z.string() }))
            .default([]),
        })
        .parse(data);
      const authors = members.map((m) => ({
        id: m.id,
        name: m.profile?.nickname || "Member " + m.id.slice(0, 8),
      }));
      return {
        platform: "wix",
        site,
        author: authors[0] ?? { id: "owner", name: title },
        authors,
        categories: categories.map((c) => ({ id: c.id, name: c.label })),
        tags: [],
        publish: true,
        upload: true,
      };
    },
  };
}
