import { createHmac } from "node:crypto";
import { z } from "zod";
import { html, type Catalog } from "../../contracts/review";
import type { Logins } from "../../contracts/website";
import { WpError } from "../wordpress";
import {
  before,
  outline,
  pinned,
  taken,
  type Driver,
  type Pinned,
} from "./base";
// Checked against the Admin API documentation on 2026-12-30. See docs/providers.md.
const name = "Ghost";
const root = "/ghost/api/admin/";
const post = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  html: z.string().nullable(),
  status: z.string(),
  url: z.url(),
  updated_at: z.string(),
  custom_excerpt: z.string().nullable(),
  feature_image: z.string().nullable(),
  feature_image_alt: z.string().nullable(),
});
const posts = z.object({ posts: z.array(post).min(1) });
export function pass(key: string, now = Date.now()) {
  const [kid, secret] = key.split(":") as [string, string];
  const part = (v: object) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const iat = Math.floor(now / 1000);
  const text =
    part({ alg: "HS256", typ: "JWT", kid }) +
    "." +
    part({ iat, exp: iat + 300, aud: "/admin/" });
  return (
    text +
    "." +
    createHmac("sha256", Buffer.from(secret, "hex"))
      .update(text)
      .digest("base64url")
  );
}
export function ghost(
  login: Logins["ghost"],
  open: Pinned = pinned(name, login.url),
) {
  const call = (path: string, c: Parameters<Pinned>[1] = {}) =>
    open(root + path, {
      ...c,
      headers: {
        Authorization: "Ghost " + pass(login.key),
        "Accept-Version": "v5.0",
      },
    });
  const load = async (id: string) => {
    const { status, data } = await call(
      "posts/" + encodeURIComponent(id) + "/?formats=html",
      { allow: [404] },
    );
    return status === 404 ? null : posts.parse(data).posts[0]!;
  };
  const driver: Driver = {
    name,
    async read(id, target) {
      const p = await load(id);
      if (!p) return null;
      const live = p.status === "published";
      return {
        id: p.id,
        live,
        // Before publication Ghost reports a preview or a not-found address.
        link: live ? p.url : target.site + "/" + p.slug + "/",
        revision: p.updated_at,
        slug: p.slug,
        title: p.title,
        content: outline(p.html ?? ""),
        excerpt: p.custom_excerpt ?? "",
        alt: p.feature_image_alt ?? "",
        media: p.feature_image ?? "",
      };
    },
    async create(target, item, picture) {
      const used = await before(name, () =>
        call("posts/slug/" + item.slug + "/", { allow: [404] }),
      );
      if (used.status !== 404) throw taken();
      if (item.graphic && item.graphic.alt.length > 190)
        throw new WpError(
          "paused",
          "Shorten the image description to 190 characters for Ghost.",
        );
      let image = "";
      if (item.graphic && picture) {
        const form = new FormData();
        form.set(
          "file",
          new Blob([new Uint8Array(picture.png)], { type: "image/png" }),
          "growthpilot.png",
        );
        form.set("purpose", "image");
        image = z
          .object({ images: z.array(z.object({ url: z.url() })).min(1) })
          .parse((await call("images/upload/", { form })).data).images[0]!.url;
      }
      const { data } = await call("posts/?source=html&formats=html", {
        json: {
          posts: [
            {
              title: item.title,
              slug: item.slug,
              html: html(item),
              status: "draft",
              custom_excerpt: item.excerpt,
              ...(target.tag ? { tags: [{ name: target.tag.name }] } : {}),
              ...(image
                ? { feature_image: image, feature_image_alt: item.graphic!.alt }
                : {}),
            },
          ],
        },
      });
      return posts.parse(data).posts[0]!.id;
    },
    async publish(now) {
      const { status } = await call(
        "posts/" + encodeURIComponent(now.id) + "/?formats=html",
        {
          method: "PUT",
          // Ghost refuses the change when somebody edited the post meanwhile.
          json: { posts: [{ updated_at: now.revision, status: "published" }] },
          allow: [409],
        },
      );
      if (status === 409)
        throw new WpError(
          "conflict",
          "Remote draft changed. Compare before publishing.",
        );
    },
  };
  return {
    driver,
    async catalog(site: string): Promise<Catalog> {
      const about = z
        .object({ site: z.object({ title: z.string(), url: z.url() }) })
        .parse((await call("site/")).data).site;
      if (new URL(about.url).origin !== site)
        throw new WpError(
          "paused",
          "This Ghost site uses another web address. Verify that address in Brand Hub first.",
        );
      const { tags } = z
        .object({
          tags: z.array(z.object({ id: z.string(), name: z.string() })),
        })
        .parse((await call("tags/?limit=100")).data);
      return {
        platform: "ghost",
        site,
        // Ghost signs the article with the owner of the publication.
        author: { id: "owner", name: about.title || "Site owner" },
        categories: [],
        tags: tags.map(({ id, name }) => ({ id, name })),
        publish: true,
        upload: true,
      };
    },
  };
}
