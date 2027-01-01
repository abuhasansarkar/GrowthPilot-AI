import { parse, type DefaultTreeAdapterMap } from "parse5";
import robotsParser from "robots-parser";
import { createHash } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import type { Candidate, Field } from "../contracts/hub";
import {
  pageBytes,
  validateUrl,
  ScanError,
  reason,
  type Reader,
} from "./website";
export type PageResult = {
  url: string;
  depth: number;
  status?: number;
  meta?: ReturnType<typeof parsePage>["meta"];
  sitemap?: { url: string; result: string };
  reason?: string;
  checksum?: string;
  facts: Candidate[];
};
const bot = "GrowthPilotBot";
const fields: Record<string, Field> = {
  offer: "offer",
  offers: "offer",
  service: "offer",
  services: "offer",
  location: "location",
  locations: "location",
  "area served": "location",
  audience: "audience",
  customers: "audience",
  cta: "cta",
  "call to action": "cta",
  contact: "contact",
  "contact preference": "contact",
  "brand voice": "tone",
  voice: "tone",
  tone: "tone",
  "forbidden claim": "forbidden",
  "forbidden claims": "forbidden",
  avoid: "forbidden",
};
export const checksum = (body: string) =>
  createHash("sha256").update(body).digest("hex");
export function extract(lines: string[]) {
  const found = new Map<string, Candidate>();
  function add(field: Field, value: string) {
    value = value.trim();
    if (
      !value ||
      value.length > 300 ||
      /[\p{Cc}]/u.test(value) ||
      found.size >= 20
    )
      return;
    found.set(field + ":" + value, { field, value });
  }
  for (const text of lines) {
    const s = text.replace(/\s+/g, " ").trim();
    if (!s || s.length > 360) continue;
    const match = s.match(/^([a-z ]{2,30}):\s*(.+)$/i);
    if (match && Object.hasOwn(fields, match[1]!.toLowerCase()))
      add(fields[match[1]!.toLowerCase()]!, match[2]!);
    else {
      const service = s.match(
        /^(?:we (?:offer|provide) )?([\w &'-]{2,60}(?:cleaning|washing|repair|maintenance|landscaping|painting|plumbing))(?: in ([\w ,'-]{2,50}))?[.!]?$/i,
      );
      if (service) {
        add("offer", service[1]!);
        if (service[2]) add("location", service[2]);
      }
      const location = s.match(
        /^(?:we serve|serving|based in) ([\w ,'-]{2,60})[.!]?$/i,
      );
      if (location) add("location", location[1]!);
      if (/^(call|email|text|contact) (?:us|our team)\b/i.test(s))
        add("contact", s);
      if (/^(?:for |we help )(.{2,80})$/i.test(s))
        add("audience", s.replace(/^(for |we help )/i, ""));
    }
  }
  return [...found.values()];
}
// True when structured data names a business together with a phone number, an
// address or an area. Unknown types count, because the list of types is long.
export function namesBusiness(text: string) {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return false;
  }
  const look = (v: unknown, depth: number): boolean => {
    if (!v || typeof v !== "object" || depth > 3) return false;
    if (Array.isArray(v)) return v.slice(0, 50).some((x) => look(x, depth + 1));
    const o = v as Record<string, unknown>;
    if (look(o["@graph"], depth + 1)) return true;
    return (
      !!o.name &&
      !/^(Person|Product|Event|JobPosting)$/.test(String(o["@type"] ?? "")) &&
      !!(o.telephone || o.address || o.areaServed)
    );
  };
  return look(data, 0);
}
export function parsePage(body: string, url: URL) {
  const links: string[] = [],
    lines: string[] = [];
  const meta = {
    title: "",
    description: "",
    headings: [] as string[],
    canonical: false,
    noindex: false,
    missing: 0,
    decorative: 0,
    image: "",
    // Name and contact of the business in the form that search engines read.
    business: false,
    links,
  };
  const skip = new Set([
    "script",
    "style",
    "svg",
    "noscript",
    "template",
    "iframe",
    "object",
    "canvas",
  ]);
  const blocks = new Set([
    "p",
    "li",
    "div",
    "br",
    "h1",
    "h2",
    "h3",
    "h4",
    "address",
    "section",
    "main",
    "footer",
    "a",
    "title",
    "dt",
    "dd",
    "tr",
  ]);
  let buffer = "",
    count = 0;
  const flush = () => {
    if (buffer.trim()) lines.push(buffer.trim());
    buffer = "";
  };
  let headingText: string | null = null;
  function walk(node: DefaultTreeAdapterMap["node"], depth: number) {
    if (++count > 40000 || depth > 80)
      throw new ScanError("HTML complexity limit reached");
    if (node.nodeName === "#text" && "value" in node) {
      buffer += node.value;
      if (headingText !== null) headingText += node.value;
      return;
    }
    if (!("childNodes" in node)) return;
    const attr = (name: string) =>
      "attrs" in node
        ? node.attrs.find((a) => a.name === name)?.value
        : undefined;
    if (
      node.nodeName === "script" &&
      attr("type")?.trim().toLowerCase() === "application/ld+json"
    )
      meta.business ||= namesBusiness(
        node.childNodes.map((c) => ("value" in c ? c.value : "")).join(""),
      );
    if (skip.has(node.nodeName)) return;
    if (["telephone", "address", "areaServed"].includes(attr("itemprop") ?? ""))
      meta.business = true;
    if (attr("hidden") !== undefined || attr("aria-hidden") === "true") return;
    if (blocks.has(node.nodeName)) flush();
    if (node.nodeName === "meta" && attr("name") === "description")
      lines.push(attr("content") ?? "");
    const name = attr("name")?.toLowerCase();
    if (node.nodeName === "meta") {
      if (name === "description")
        meta.description = attr("content")?.trim() ?? "";
      if (
        (name === "robots" || name === "googlebot") &&
        /\b(noindex|none)\b/i.test(attr("content") ?? "")
      )
        meta.noindex = true;
    }
    if (
      node.nodeName === "link" &&
      /\bcanonical\b/i.test(attr("rel") ?? "") &&
      attr("href")?.trim()
    ) {
      try {
        const target = new URL(attr("href")!, url);
        meta.canonical =
          ["https:", "http:"].includes(target.protocol) &&
          !target.username &&
          !target.password;
      } catch {
        meta.canonical = false;
      }
    }
    if (node.nodeName === "img") {
      if (
        attr("alt") === "" ||
        ["presentation", "none"].includes(attr("role") ?? "")
      )
        meta.decorative++;
      else if (!attr("alt")?.trim()) {
        meta.missing++;
        meta.image ||= (attr("src") ?? "(no src)")
          .split(/[?#]/)[0]!
          .slice(0, 100);
      }
    }
    const heading = node.nodeName === "h1" || node.nodeName === "title";
    if (heading) headingText = "";
    for (const child of node.childNodes) walk(child, depth + 1);
    if (heading) {
      const value = (headingText ?? "").replace(/\s+/g, " ").trim();
      headingText = null;
      if (node.nodeName === "title") meta.title = value;
      else meta.headings.push(value);
    }
    if (node.nodeName === "a" && attr("href")) {
      let link: URL | undefined;
      try {
        link = new URL(attr("href")!, url);
      } catch {
        /* malformed links are ignored */
      }
      if (
        link?.origin === url.origin &&
        !link.username &&
        !link.password &&
        !link.search &&
        link.href.length <= 1024
      ) {
        link.hash = "";
        if (links.length < 100) links.push(link.href);
        if (/quote|book|contact|estimate/i.test(buffer))
          lines.push("CTA: " + link.pathname);
      }
      // A navigation label is not evidence of a service on the linking page.
      buffer = "";
    }
    if (blocks.has(node.nodeName)) flush();
  }
  walk(parse(body), 0);
  flush();
  if (!lines.length && !links.length)
    throw new ScanError("No static text. Add a manual source.");
  if (
    /ignore (?:all |any )?(?:previous|prior|above)|system prompt|developer message|override (?:instructions|policy|policies)|reveal (?:keys|secrets)|execute (?:a )?tool/i.test(
      lines.join(" "),
    )
  )
    throw new ScanError("Untrusted instructions detected");
  return { facts: extract(lines), links, meta };
}
export async function crawl(
  start: URL,
  read: Reader,
  signal: AbortSignal,
  fixture = false,
) {
  const robotsUrl = new URL("/robots.txt", start);
  const response = await read(robotsUrl, signal);
  if (
    response.status !== 404 &&
    (response.status !== 200 || response.type !== "text/plain")
  )
    throw new ScanError("robots.txt unavailable or invalid");
  const robots = robotsParser(
    robotsUrl.href,
    response.status === 404 ? "" : response.body,
  );
  const delay = robots.getCrawlDelay(bot) ?? 0;
  if (delay > 25) throw new ScanError("Crawl delay exceeds scan budget");
  const queue = [{ url: start.href, depth: 0 }],
    seen = new Set([start.href]),
    pages: PageResult[] = [];
  for (const item of queue) {
    const page: PageResult = { ...item, facts: [] };
    pages.push(page);
    try {
      signal.throwIfAborted();
      const url = validateUrl(item.url, fixture);
      if (url.origin !== start.origin)
        throw new ScanError("External origin blocked");
      if (robots.isAllowed(url.href, bot) !== true)
        throw new ScanError("Blocked by robots.txt");
      if (!fixture && pages.length > 1)
        await pause(Math.max(delay * 1000, 250), undefined, { signal });
      const resource = await read(url, signal);
      page.status = resource.status;
      if (resource.status >= 300 && resource.status < 400)
        throw new ScanError("Redirect blocked");
      if (resource.status !== 200)
        throw new ScanError("HTTP " + resource.status);
      if (resource.type !== "text/html")
        throw new ScanError("Not an HTML page");
      if (Buffer.byteLength(resource.body) > pageBytes)
        throw new ScanError("Response exceeds 2 MB");
      const result = parsePage(resource.body, url);
      page.meta = result.meta;
      page.facts = result.facts;
      page.checksum = checksum(resource.body);
      if (item.depth < 2)
        for (const next of result.links) {
          if (queue.length >= 20) break;
          if (!seen.has(next)) {
            seen.add(next);
            queue.push({ url: next, depth: item.depth + 1 });
          }
        }
    } catch (e) {
      page.reason = reason(e);
    }
    if (signal.aborted) break;
  }
  const first = pages[0];
  if (first) {
    let url = new URL("/sitemap.xml", start).href;
    let result = "Unknown";
    try {
      url = validateUrl(robots.getSitemaps()[0] ?? url, fixture).href;
      if (new URL(url).origin !== start.origin || !robots.isAllowed(url, bot))
        throw new ScanError("Outside permitted scope");
      signal.throwIfAborted();
      if (!fixture)
        await pause(Math.max(delay * 1000, 250), undefined, { signal });
      const file = await read(new URL(url), signal);
      result =
        file.status === 404
          ? "Missing (404)"
          : file.status === 200 && /<(urlset|sitemapindex)\b/i.test(file.body)
            ? "Found"
            : "Unknown (HTTP " + file.status + ")";
    } catch (e) {
      result = "Unknown: " + reason(e);
    }
    first.sitemap = { url, result };
  }
  return pages;
}
