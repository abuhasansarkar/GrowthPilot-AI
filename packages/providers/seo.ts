import type { Finding, Report } from "../contracts/seo";
import { checksum, type PageResult } from "./crawl";
export function auditSeo(pages: PageResult[], previous: Report | null): Report {
  const at = new Date().toISOString();
  const issues: Finding[] = [],
    topics: Report["topics"] = [];
  const byUrl = new Map(pages.map((p) => [p.url, p]));
  const titles = new Map<string, string>();
  const checks = pages.map((p) => ({
    url: p.url,
    result: [
      p.status,
      p.reason &&
        (p.status === 404 || p.status === 410
          ? p.reason
          : "Unknown: " + p.reason),
    ]
      .filter(Boolean)
      .join(" "),
  }));
  const map = pages[0]?.sitemap;
  if (map) checks.push(map);
  for (const p of pages) {
    const page = p.url;
    function add(
      rule: string,
      evidence: string,
      impact: string,
      action: string,
      related = "",
    ) {
      const id = checksum(JSON.stringify([page, rule, related]));
      issues.push({
        id,
        page,
        rule,
        evidence,
        impact,
        action,
        related,
        ignored: previous?.issues.find((i) => i.id === id)?.ignored ?? false,
        unknown: false,
      });
    }
    if (p === pages[0] && map && map.result.startsWith("Missing"))
      add(
        "Sitemap",
        map.url + " " + map.result,
        "Discovery may be slower.",
        "Provide a sitemap or declare its location in robots.txt.",
      );
    if (p.status === 404 || p.status === 410) {
      const sources = pages
        .filter((s) => s.meta?.links.includes(page))
        .map((s) => s.url);
      add(
        sources.length ? "Broken internal link" : "Unavailable page",
        "HTTP " +
          p.status +
          (sources.length ? " linked from " + sources.join(", ") : ""),
        "Visitors cannot reach this page.",
        "Restore the page or correct the referring links.",
      );
    }
    const m = p.meta;
    if (!m) continue;
    if (!m.title)
      add(
        "Missing title",
        "No nonempty title",
        "Search listings may be unclear.",
        "Write a unique page title.",
      );
    else {
      const key = m.title.toLowerCase();
      const other = titles.get(key);
      if (other)
        add(
          "Duplicate title",
          m.title.slice(0, 180) + " also on " + other,
          "Pages may compete for the same intent.",
          "Describe the unique service on each page.",
          other,
        );
      else titles.set(key, page);
    }
    if (!m.description)
      add(
        "Missing description",
        "No meta description",
        "Search snippets may lack context.",
        "Summarize the page benefit.",
      );
    if (m.headings.length !== 1 || !m.headings[0])
      add(
        "Review H1",
        m.headings.length +
          " H1 elements, " +
          m.headings.filter(Boolean).length +
          " with text",
        "The main topic may be unclear.",
        "Use one descriptive main heading.",
      );
    if (!m.canonical)
      add(
        "Canonical",
        "Missing or invalid canonical URL",
        "Similar URLs may split indexing signals.",
        "Choose a preferred URL.",
      );
    if (m.noindex)
      add(
        "Noindex",
        "Robots meta excludes indexing",
        "This page may be absent from search.",
        "Remove the directive only if the page should appear in search.",
      );
    if (m.missing)
      add(
        "Missing image alt",
        m.missing +
          " without alt, first image " +
          m.image +
          "; " +
          m.decorative +
          " decorative excluded",
        "Screen readers may miss useful content.",
        "Describe informative images. Use empty alt for decoration.",
      );
    if (!m.noindex && m.headings[0])
      topics.push({
        query: m.headings[0].slice(0, 100) + " pricing and FAQs",
        source: page,
      });
  }
  const resolved: Report["history"] = [];
  for (const old of previous?.issues ?? []) {
    if (issues.some((i) => i.id === old.id)) continue;
    const current = byUrl.get(old.page);
    const confirmed =
      old.rule === "Sitemap"
        ? map?.result === "Found"
        : current?.meta && (!old.related || byUrl.get(old.related)?.meta);
    if (confirmed) resolved.push({ ...old, resolved: at });
    else issues.push({ ...old, unknown: true });
  }
  return {
    version: "seo-1",
    competitors: previous?.competitors ?? [],
    at,
    issues,
    checks,
    topics,
    history: [...resolved, ...(previous?.history ?? [])].slice(0, 100),
  };
}
