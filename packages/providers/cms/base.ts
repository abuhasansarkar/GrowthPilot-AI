import { createHash } from "node:crypto";
import { request } from "node:https";
import { resolve4 } from "node:dns/promises";
import { setTimeout as pause } from "node:timers/promises";
import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import { html, type Remote, type Target } from "../../contracts/review";
import type { Item } from "../../contracts/studio";
import { denied, WpError } from "../wordpress";
import { publicAddress, readPublic, ScanError, validateUrl } from "../website";
// The approved image. Some platforms take the bytes, others fetch the address.
export type Picture = { png: Buffer; url: string };
export type Cms = {
  deliver(
    target: Target,
    item: Item,
    remote?: Remote,
    picture?: Picture,
  ): Promise<Remote>;
  inspect(
    target: Target,
    item: Item,
    remote: Remote,
  ): Promise<{ status: "draft" | "published"; remote: Remote }>;
};
// What the platform holds now. A missing field cannot be read there.
export type Stored = {
  id: string;
  live: boolean;
  link: string;
  revision: string;
  slug: string;
  title: string;
  content: string;
  excerpt?: string;
  alt?: string;
  place?: string;
  media: string;
};
export type Driver = {
  name: string;
  read(id: string, target: Target): Promise<Stored | null>;
  create(target: Target, item: Item, picture?: Picture): Promise<string>;
  publish(now: Stored, target: Target): Promise<void>;
};
type Node = DefaultTreeAdapterMap["node"];
const tidy = (s: string) => s.replace(/[\s\u00a0]+/g, " ").trim();
const blocks = /^(p|h[1-6]|div|li|ul|ol|blockquote|section|article)$/;
// Platforms rewrite markup. Headings, text and link addresses must stay the same.
export function outline(source: string) {
  const lines: string[] = [];
  let buffer = "",
    mark = "";
  const flush = () => {
    if (tidy(buffer)) lines.push(mark + tidy(buffer));
    buffer = "";
  };
  const walk = (node: Node) => {
    if (node.nodeName === "#text" && "value" in node) {
      buffer += node.value;
      return;
    }
    if (!("childNodes" in node)) return;
    if (node.nodeName === "br") buffer += " ";
    const block = blocks.test(node.nodeName);
    if (block) flush();
    const heading = /^h[1-6]$/.test(node.nodeName);
    if (heading) mark = "# ";
    const link =
      node.nodeName === "a" && "attrs" in node
        ? node.attrs.find((a) => a.name === "href")?.value
        : undefined;
    for (const child of node.childNodes) walk(child);
    if (link) buffer += "(" + link + ")";
    if (block) flush();
    if (heading) mark = "";
  };
  walk(parseFragment(source));
  flush();
  return lines.join("\n");
}
export const plain = (source: string) =>
  outline(source).replaceAll("\n", " ").replace(/^# /, "");
export const word = tidy;
// Nothing has been sent yet, so a failed read is safe to try again.
export async function before<T>(name: string, run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (e instanceof WpError && e.status !== "uncertain") throw e;
    throw new WpError("paused", reason(name, e));
  }
}
// Says what to correct without repeating an address, a login or a reply.
export function reason(name: string, e: unknown) {
  if (e instanceof WpError || e instanceof ScanError) return e.message;
  const { code = "", name: kind = "" } = e as { code?: unknown; name?: string };
  if (/CERT|TLS|SSL|SELF_SIGNED|VERIFY|ISSUER/.test(String(code)))
    return "The HTTPS certificate of the address is not valid.";
  if (/^(ENOTFOUND|ENODATA|ESERVFAIL)$/.test(String(code)))
    return "The address has no public IPv4 entry.";
  if (/Timeout|Abort/.test(kind) || code === "ETIMEDOUT")
    return name + " did not answer in time.";
  if (kind === "ZodError" || kind === "SyntaxError")
    return name + " sent an answer that this app does not know.";
  return name + " could not be reached.";
}
// A refusal means that nothing was changed. A server error can mean anything.
export function refused(name: string, status: number) {
  if (status === 401 || status === 403) return new WpError("paused", denied);
  if (status === 429)
    return new WpError(
      "paused",
      name + " limits requests right now. Try again in a minute.",
    );
  if (status >= 500)
    return new WpError(
      "uncertain",
      name + " HTTP " + status + ". Inspect the site before retry.",
    );
  return new WpError(
    "conflict",
    status === 404
      ? name + " has no such record. Check the connection."
      : name + " refused the request (HTTP " + status + ").",
  );
}
type Call = {
  method?: "GET" | "POST" | "PUT" | "PATCH";
  headers?: Record<string, string>;
  json?: unknown;
  form?: Record<string, string> | FormData;
  // Statuses that the caller explains itself.
  allow?: number[];
};
export type Reply = { status: number; data: unknown };
// Only for addresses that are fixed in this code.
export async function api(
  name: string,
  url: string,
  c: Call = {},
): Promise<Reply> {
  const response = await fetch(url, {
    method: c.method ?? (c.json || c.form ? "POST" : "GET"),
    headers: {
      Accept: "application/json",
      ...(c.json ? { "Content-Type": "application/json" } : {}),
      ...c.headers,
    },
    body: c.json
      ? JSON.stringify(c.json)
      : c.form instanceof FormData
        ? c.form
        : c.form && new URLSearchParams(c.form),
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok && !c.allow?.includes(response.status)) {
    await response.body?.cancel();
    throw refused(name, response.status);
  }
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}
export type Pinned = (path: string, c?: Call) => Promise<Reply>;
// For an address that a customer typed. It connects only to the checked public IP.
export function pinned(name: string, origin: string): Pinned {
  const url = validateUrl(origin);
  return async (path, c = {}) => {
    const ip = publicAddress(await resolve4(url.hostname));
    // The platform's own encoder builds the multipart body and its boundary.
    const body = c.json
      ? new Response(JSON.stringify(c.json), {
          headers: { "Content-Type": "application/json" },
        })
      : c.form
        ? new Response(
            c.form instanceof FormData ? c.form : new URLSearchParams(c.form),
          )
        : null;
    const data = body && Buffer.from(await body.arrayBuffer());
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: ip,
          servername: url.hostname,
          port: 443,
          agent: false,
          signal: AbortSignal.timeout(12000),
          path,
          method: c.method ?? (data ? "POST" : "GET"),
          headers: {
            Host: url.hostname,
            Accept: "application/json",
            "User-Agent": "GrowthPilotBot/1.0",
            ...(data
              ? {
                  "Content-Type": body!.headers.get("content-type")!,
                  "Content-Length": data.length,
                }
              : {}),
            ...c.headers,
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if ((status < 200 || status >= 300) && !c.allow?.includes(status)) {
            res.resume();
            reject(
              status >= 300 && status < 400
                ? new WpError(
                    "conflict",
                    "The address redirects. Use its final HTTPS address.",
                  )
                : refused(name, status),
            );
            return;
          }
          const parts: Buffer[] = [];
          let size = 0;
          res.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > 2097152) res.destroy(Error("Response too large"));
            else parts.push(chunk);
          });
          res.on("error", reject);
          res.on("end", () => {
            try {
              const text = Buffer.concat(parts).toString();
              resolve({ status, data: text ? JSON.parse(text) : null });
            } catch (e) {
              reject(e as Error);
            }
          });
        },
      );
      req.on("error", reject);
      req.end(data ?? undefined);
    });
  };
}
// A social post may link to the article, so the page has to open for visitors.
export async function opens(link: string, tries = 3) {
  for (let i = 0; i < tries; i++) {
    if (i) await pause(1500);
    try {
      const page = await readPublic(new URL(link), AbortSignal.timeout(4500));
      if (page.status === 200) return true;
    } catch (e) {
      if (e instanceof ScanError && e.message.startsWith("Response exceeds"))
        return true;
    }
  }
  return false;
}
const print = (s: Stored) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        s.id,
        s.slug,
        s.title,
        s.content,
        s.excerpt ?? null,
        s.alt ?? null,
        s.place ?? null,
      ]),
    )
    .digest("hex");
const receipt = (s: Stored): Remote => ({
  id: s.id,
  link: s.link,
  revision: s.revision,
  media: s.media,
  fingerprint: print(s),
});
function same(s: Stored, target: Target, item: Item) {
  const url = new URL(s.link);
  return (
    s.slug === item.slug &&
    word(s.title) === word(item.title) &&
    s.content === outline(html(item)) &&
    (s.excerpt === undefined || word(s.excerpt) === word(item.excerpt)) &&
    (!item.graphic || s.alt === undefined || s.alt === item.graphic.alt) &&
    (s.place === undefined ||
      !target.category ||
      s.place === String(target.category.id)) &&
    url.origin === target.site &&
    !url.username &&
    !url.password
  );
}
// Draft first, read it back, publish only what is unchanged, then read it again.
export function flow(d: Driver, visible = opens, wait = 1500): Cms {
  const find = async (target: Target, remote: Remote) => {
    const now = await d.read(String(remote.id), target);
    if (!now)
      throw new WpError(
        "conflict",
        "The article no longer exists in " + d.name + ".",
      );
    return now;
  };
  return {
    async deliver(target, item, remote, picture) {
      if (remote) {
        const now = await before(d.name, () => find(target, remote));
        if (now.live)
          throw new WpError(
            "conflict",
            "The article is already public in " + d.name + ". Check it there.",
          );
        if (print(now) !== remote.fingerprint)
          throw new WpError(
            "conflict",
            "Remote draft changed. Compare before publishing.",
          );
        await d.publish(now, target);
        // The platform can need a moment before a read shows the new state.
        for (let i = 0; i < 5; i++) {
          if (i) await pause(wait);
          const after = await d
            .read(String(remote.id), target)
            .catch(() => null);
          if (!after?.live || !same(after, target, item)) continue;
          const open = await visible(after.link);
          return { ...receipt(after), ...(open ? {} : { hidden: true }) };
        }
        throw new WpError(
          "uncertain",
          d.name +
            " accepted the request but verification failed. Check the article before trying again.",
        );
      }
      if (item.graphic && !picture)
        throw new WpError("paused", "Check the image and its rights.");
      const id = await d.create(target, item, picture);
      const made = await find(target, { id } as Remote);
      if (made.live || !same(made, target, item))
        throw new WpError(
          "conflict",
          d.name +
            " saved the article with changes. Compare it there and delete that copy before trying again.",
        );
      return receipt(made);
    },
    async inspect(target, item, remote) {
      const now = await find(target, remote);
      if (!same(now, target, item))
        throw new WpError(
          "conflict",
          "The article differs from the approved version. Inspect it in " +
            d.name +
            ".",
        );
      if (!now.live && print(now) !== remote.fingerprint)
        throw new WpError(
          "conflict",
          "The original draft changed. Inspect it in " + d.name + ".",
        );
      if (!now.live) return { status: "draft", remote: receipt(now) };
      const open = await visible(now.link);
      return {
        status: "published",
        remote: { ...receipt(now), ...(open ? {} : { hidden: true }) },
      };
    },
  };
}
export const taken = () =>
  new WpError(
    "conflict",
    "Slug already exists. Edit the slug and request fresh approval.",
  );
