import { request } from "node:https";
import type { IncomingMessage } from "node:http";
import { resolve4 } from "node:dns/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import { publicAddress, ScanError, validateUrl } from "./website";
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
export const denied = "Credential revoked or permission denied. Reconnect.";
// WordPress stores an ampersand in a title or excerpt as an entity.
const plain = (text: string) => text.replaceAll("&", "&amp;");
// Drafts and publishing are allowed separately. Both are off by default.
export function stagingBlock(
  op: "draft" | "publish",
  env: Record<string, string | undefined> = process.env,
) {
  if (env.DEMO_ENABLED === "true")
    return "WordPress staging is unavailable in demo mode.";
  if (env.WP_STAGING_WRITES !== "true") return "Staging writes are off.";
  if (op === "publish" && env.WP_STAGING_PUBLISH !== "true")
    return "Publishing from this app is off. Review and publish the draft in WordPress.";
}
// Says what to correct without repeating the address or credentials.
export function explain(e: unknown) {
  if (e instanceof WpError || e instanceof ScanError) return e.message;
  const { code = "", name = "" } = e as { code?: unknown; name?: string };
  if (/CERT|TLS|SSL|SELF_SIGNED|VERIFY|ISSUER/.test(String(code)))
    return "The HTTPS certificate of the site is not valid.";
  if (/^(ENOTFOUND|ENODATA|ESERVFAIL)$/.test(String(code)))
    return "The domain has no public IPv4 address.";
  if (/Timeout|Abort/.test(name) || code === "ETIMEDOUT")
    return "The site did not answer in time.";
  if (name === "ZodError" || (e as Error).message === "Invalid response")
    return "The answer did not come from the WordPress REST API.";
  return "The site could not be reached.";
}
export function respond(
  res: IncomingMessage,
  resolve: (value: unknown) => void,
  reject: (error: Error) => void,
) {
  const status = res.statusCode ?? 0;
  if (status === 401 || status === 403) {
    res.resume();
    reject(new WpError("paused", denied));
    return;
  }
  if (status < 200 || status >= 300) {
    res.resume();
    reject(
      new WpError(
        status >= 500 ? "uncertain" : "conflict",
        status >= 300 && status < 400
          ? "The address redirects. Use its final HTTPS address."
          : status === 404
            ? "WordPress REST address not found. Check that the REST API is on."
            : "WordPress HTTP " + status + ". Inspect the site before retry.",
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
}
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
      "Check the site address and Application Password.",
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
            "User-Agent": "GrowthPilotBot/1.0",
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
        (res) => respond(res, resolve, reject),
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
      "Unexpected author, layout or URL. Inspect the post in WordPress.",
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
// Nothing has been sent yet, so a failed read is safe to try again.
async function before<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (e instanceof WpError && e.status !== "uncertain") throw e;
    throw new WpError("paused", explain(e));
  }
}
// Read back only the approved post. Never infer publication from a write response.
export async function inspectPost(
  call: Transport,
  target: Target,
  item: Item,
  remote: Remote,
) {
  const user = await account(call);
  if (user.author.id !== target.author.id)
    throw new WpError("paused", "Reconnect the reviewed author.");
  return inspectContent(call, target, item, remote);
}
async function inspectContent(
  call: Transport,
  target: Target,
  item: Item,
  remote: Remote,
) {
  const verified = post.parse(
    await call("posts/" + remote.id + "?context=edit"),
  );
  const current = read(verified, target);
  const url = new URL(current.link);
  if (
    verified.id !== remote.id ||
    !["publish", "draft"].includes(verified.status) ||
    verified.content.raw !== html(item) ||
    verified.title.raw !== plain(item.title) ||
    verified.excerpt.raw !== plain(item.excerpt) ||
    verified.slug !== item.slug ||
    verified.featured_media !== remote.media ||
    // read() pins the exact origin. The production transport requires HTTPS.
    url.protocol !== new URL(target.site).protocol ||
    url.username ||
    url.password ||
    (target.category &&
      !verified.categories.includes(Number(target.category.id))) ||
    (target.tag && !verified.tags.includes(Number(target.tag.id)))
  )
    throw new WpError(
      "conflict",
      "The post differs from the approved version. Inspect WordPress.",
    );
  if (item.graphic) {
    const image = z
      .object({ alt_text: z.string() })
      .parse(await call("media/" + remote.media + "?context=edit"));
    if (image.alt_text !== item.graphic.alt)
      throw new WpError("conflict", "Remote image description changed.");
  }
  await revision(call, current);
  if (
    verified.status === "draft" &&
    (current.fingerprint !== remote.fingerprint ||
      (remote.revisionId && current.revisionId !== remote.revisionId))
  )
    throw new WpError(
      "conflict",
      "The original draft changed. Inspect WordPress.",
    );
  return {
    status:
      verified.status === "publish"
        ? ("published" as const)
        : ("draft" as const),
    remote: current,
  };
}
export async function deliver(
  call: Transport,
  target: Target,
  item: Item,
  remote?: Remote,
  png?: Buffer,
): Promise<Remote> {
  const user = await before(() => account(call));
  if (user.author.id !== target.author.id)
    throw new WpError("paused", "Reconnect the reviewed author.");
  if (remote) {
    if (!user.publish)
      throw new WpError("paused", "Author lacks publish_posts.");
    const path = "posts/" + remote.id;
    const current = await before(async () =>
      revision(call, read(await call(path + "?context=edit"), target)),
    );
    if (remote.revisionId && current.revisionId !== remote.revisionId)
      throw new WpError(
        "conflict",
        "Remote revision changed. Compare the post in WordPress.",
      );
    if (item.graphic) {
      const image = await before(async () =>
        z
          .object({ alt_text: z.string() })
          .parse(await call("media/" + remote.media + "?context=edit")),
      );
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
    try {
      const verified = await inspectContent(call, target, item, remote);
      if (
        verified.status !== "published" ||
        published.content.raw !== html(item)
      )
        throw Error("Verification failed");
      return verified.remote;
    } catch {
      throw new WpError(
        "uncertain",
        "WordPress accepted the request but verification failed. Check the saved post before trying again.",
      );
    }
  }
  const matches = await before(async () =>
    z
      .array(z.unknown())
      .parse(
        await call(
          "posts?context=edit&status=publish,draft,pending,future,private&slug=" +
            encodeURIComponent(item.slug),
        ),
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
      title: plain(item.title),
      content: html(item),
      excerpt: plain(item.excerpt),
      featured_media: media,
      ...(target.category ? { categories: [target.category.id] } : {}),
      tags: target.tag ? [target.tag.id] : [],
    }),
  );
  if (
    created.status !== "draft" ||
    created.slug !== item.slug ||
    created.featured_media !== media ||
    (target.category &&
      !created.categories.includes(Number(target.category.id))) ||
    (target.tag && !created.tags.includes(Number(target.tag.id))) ||
    created.content.raw !== html(item) ||
    created.title.raw !== plain(item.title) ||
    created.excerpt.raw !== plain(item.excerpt)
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
      title: { raw: plain(item.title) },
      content: { raw: html(item) },
      excerpt: { raw: plain(item.excerpt) },
      featured_media: existing?.media ?? (item.graphic ? seed + 1 : 0),
      categories: target.category ? [target.category.id] : [],
      tags: target.tag ? [target.tag.id] : [],
    };
  };
}
