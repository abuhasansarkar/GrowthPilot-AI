import { request } from "node:https";
import { resolve4 } from "node:dns/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import { publicAddress, validateUrl } from "./website";
import {
  html,
  type Target,
  type Catalog,
  type Remote,
  type Auth,
} from "../contracts/review";
import type { Item } from "../contracts/studio";
export class WpError extends Error {
  constructor(
    public status: "paused" | "conflict" | "uncertain",
    message: string,
  ) {
    super(message);
  }
}
export type Transport = (path: string, body?: object) => Promise<unknown>;
export const demoSite = "https://wordpress-staging.test";
export function transport(site: string, a: Auth): Transport {
  const url = validateUrl(site);
  if (
    url.origin !== site ||
    !a.user.trim() ||
    a.user.includes(":") ||
    !a.password.trim()
  )
    throw new WpError(
      "paused",
      "Check staging origin and Application Password.",
    );
  return async (path, payload) => {
    const ip = publicAddress(await resolve4(url.hostname));
    const binary = Buffer.isBuffer(payload);
    const data = binary
      ? payload
      : payload
        ? Buffer.from(JSON.stringify(payload))
        : undefined;
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: ip,
          servername: url.hostname,
          port: 443,
          agent: false,
          signal: AbortSignal.timeout(8000),
          path: "/wp-json/wp/v2/" + path,
          method: data ? "POST" : "GET",
          headers: {
            Host: url.hostname,
            Authorization:
              "Basic " +
              Buffer.from(a.user + ":" + a.password).toString("base64"),
            Accept: "application/json",
            ...(data
              ? {
                  "Content-Type": binary ? "image/png" : "application/json",
                  "Content-Length": data.length,
                }
              : {}),
            ...(binary
              ? {
                  "Content-Disposition":
                    'attachment; filename="growthpilot.png"',
                }
              : {}),
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status === 401 || status === 403) {
            res.resume();
            reject(
              new WpError(
                "paused",
                "Credential revoked or permission denied. Reconnect.",
              ),
            );
            return;
          }
          if (status < 200 || status >= 300) {
            res.resume();
            reject(
              new WpError(
                status >= 500 ? "uncertain" : "conflict",
                "WordPress HTTP " + status + ". Inspect staging before retry.",
              ),
            );
            return;
          }
          let size = 0;
          const parts: Buffer[] = [];
          res.on("data", (chunk) => {
            size += chunk.length;
            if (size > 2097152) res.destroy(Error("Response too large"));
            else parts.push(chunk);
          });
          res.on("error", reject);
          res.on("end", () => {
            try {
              resolve(JSON.parse(Buffer.concat(parts).toString()));
            } catch {
              reject(Error("Invalid response"));
            }
          });
        },
      );
      req.on("error", reject);
      req.end(data);
    });
  };
}
const id = z.int().positive();
const term = z.object({ id, name: z.string() });
const me = term.extend({ capabilities: z.record(z.string(), z.boolean()) });
async function account(call: Transport) {
  const user = me.parse(await call("users/me?context=edit"));
  if (!user.capabilities.edit_posts || user.capabilities.manage_options)
    throw new WpError(
      "paused",
      "Use a dedicated non-admin author with edit_posts.",
    );
  return {
    author: term.parse(user),
    publish: !!user.capabilities.publish_posts,
    upload: !!user.capabilities.upload_files,
  };
}
export async function catalog(site: string, call: Transport): Promise<Catalog> {
  const user = await account(call);
  const list = async (type: string) =>
    z.array(term).parse(await call(type + "?per_page=100&_fields=id,name"));
  return {
    site,
    ...user,
    categories: await list("categories"),
    tags: await list("tags"),
  };
}
const post = z.object({
  id,
  status: z.string(),
  author: id,
  modified_gmt: z.string(),
  link: z.url(),
  slug: z.string(),
  title: z.object({ raw: z.string() }),
  content: z.object({ raw: z.string() }),
  excerpt: z.object({ raw: z.string() }),
  featured_media: z.int(),
  categories: z.array(id),
  tags: z.array(id),
  template: z.string().optional(),
  meta: z.unknown().optional(),
});
function read(raw: unknown, target: Target): Remote {
  const p = post.parse(raw);
  if (
    p.author !== target.author.id ||
    new URL(p.link).origin !== target.site ||
    p.template ||
    /elementor/i.test(JSON.stringify([p.meta, p.content]))
  )
    throw new WpError(
      "conflict",
      "Unexpected author, layout or URL. Inspect staging.",
    );
  return {
    id: p.id,
    revision: p.modified_gmt,
    link: p.link,
    media: p.featured_media,
    fingerprint: createHash("sha256").update(JSON.stringify(p)).digest("hex"),
  };
}
async function revision(call: Transport, remote: Remote) {
  try {
    const rows = z
      .array(z.object({ id }))
      .parse(
        await call("posts/" + remote.id + "/revisions?per_page=1&_fields=id"),
      );
    if (rows[0]) remote.revisionId = rows[0].id;
  } catch {
    /* WordPress can disable revisions. Keep the exact edit fingerprint. */
  }
  return remote;
}
export async function deliver(
  call: Transport,
  target: Target,
  item: Item,
  remote?: Remote,
  png?: Buffer,
): Promise<Remote> {
  const user = await account(call);
  if (user.author.id !== target.author.id)
    throw new WpError("paused", "Reconnect the reviewed author.");
  if (remote) {
    if (!user.publish)
      throw new WpError("paused", "Author lacks publish_posts.");
    const path = "posts/" + remote.id;
    const current = await revision(
      call,
      read(await call(path + "?context=edit"), target),
    );
    if (remote.revisionId && current.revisionId !== remote.revisionId)
      throw new WpError(
        "conflict",
        "Remote revision changed. Compare staging.",
      );
    if (item.graphic) {
      const image = z
        .object({ alt_text: z.string() })
        .parse(await call("media/" + remote.media + "?context=edit"));
      if (image.alt_text !== item.graphic.alt)
        throw new WpError("conflict", "Remote image description changed.");
    }
    if (current.fingerprint !== remote.fingerprint)
      throw new WpError(
        "conflict",
        "Remote draft changed. Compare before publishing.",
      );
    const published = post.parse(
      await call(path + "?context=edit", { status: "publish" }),
    );
    if (published.status !== "publish" || published.id !== remote.id)
      throw Error("Publish unconfirmed");
    const verified = post.parse(await call(path + "?context=edit"));
    if (
      verified.id !== remote.id ||
      verified.status !== "publish" ||
      verified.content.raw !== published.content.raw ||
      verified.content.raw !== html(item) ||
      verified.featured_media !== remote.media
    )
      throw Error("Staging verification failed");
    return revision(call, read(verified, target));
  }
  const matches = z
    .array(z.unknown())
    .parse(
      await call(
        "posts?context=edit&status=publish,draft,pending,future,private&slug=" +
          encodeURIComponent(item.slug),
      ),
    );
  if (matches.length)
    throw new WpError(
      "conflict",
      "Slug already exists. Edit the slug and request fresh approval.",
    );
  let media = 0;
  if (item.graphic) {
    if (!user.upload || !png)
      throw new WpError("paused", "Check upload_files and image rights.");
    media = z.object({ id }).parse(await call("media", png)).id;
    const mapped = z
      .object({ alt_text: z.string() })
      .parse(await call("media/" + media, { alt_text: item.graphic.alt }));
    if (mapped.alt_text !== item.graphic.alt)
      throw Error("Check media mapping");
  }
  const created = post.parse(
    await call("posts?context=edit", {
      status: "draft",
      author: target.author.id,
      slug: item.slug,
      title: item.title,
      content: html(item),
      excerpt: item.excerpt,
      featured_media: media,
      ...(target.category ? { categories: [target.category.id] } : {}),
      tags: target.tag ? [target.tag.id] : [],
    }),
  );
  if (
    created.status !== "draft" ||
    created.slug !== item.slug ||
    created.featured_media !== media ||
    (target.category && !created.categories.includes(target.category.id)) ||
    (target.tag && !created.tags.includes(target.tag.id)) ||
    created.content.raw !== html(item) ||
    created.title.raw !== item.title ||
    created.excerpt.raw !== item.excerpt
  )
    throw Error("Compare draft before proceeding");
  return revision(call, read(created, target));
}
export function simulated(
  item?: Item,
  target?: Target,
  existing?: Remote,
  seed = 1,
): Transport {
  let published = false;
  const author = {
    id: 1,
    name: "Demo author",
    capabilities: { edit_posts: true, publish_posts: true, upload_files: true },
  };
  return async (path, payload) => {
    if (path.startsWith("users/me")) return author;
    if (path.startsWith("categories")) return [{ id: 1, name: "Guides" }];
    if (path.startsWith("tags")) return [{ id: 2, name: "Services" }];
    if (path.includes("slug=")) return [];
    if (path === "media") return { id: seed + 1 };
    if (path.includes("/revisions?")) return [{ id: published ? 2 : 1 }];
    if (path.startsWith("media/"))
      return payload ?? { alt_text: item?.graphic?.alt };
    if (!item || !target) throw Error();
    if (existing && payload) published = true;
    const id = existing?.id ?? seed;
    return {
      id,
      status: published ? "publish" : "draft",
      modified_gmt: published ? "demo-2" : "demo-1",
      link: demoSite + "/?p=" + id,
      author: 1,
      slug: item.slug,
      title: { raw: item.title },
      content: { raw: html(item) },
      excerpt: { raw: item.excerpt },
      featured_media: existing?.media ?? (item.graphic ? seed + 1 : 0),
      categories: target.category ? [target.category.id] : [],
      tags: target.tag ? [target.tag.id] : [],
    };
  };
}
