import type { Report } from "./seo";
import type { Totals } from "./insights";

export function intent(text: string) {
  if (/\b(quote|cost|price|pricing|book|hire|fees|buy)\b|দাম|মূল্য/i.test(text))
    return "Purchase";
  if (/\b(compare|vs|versus|alternative|alternatives|best)\b|তুলনা/i.test(text))
    return "Comparison";
  if (/\b(near me|nearby|local)\b|কাছাকাছি/i.test(text)) return "Local";
  if (/\b(how|why|when|what|guide|tips|faq)\b|কিভাবে|কেন/i.test(text))
    return "Learning";
  return "Unclear";
}
function words(text: string) {
  return new Set(
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu)
      ?.filter(
        (w) =>
          ![
            "a",
            "the",
            "of",
            "to",
            "and",
            "for",
            "in",
            "is",
            "your",
            "on",
            "with",
          ].includes(w),
      ) ?? [],
  );
}
export function compareTopics(lines: string, topics: Report["topics"]) {
  const known = topics
    .map((t) => ({
      text: t.query.replace(/ pricing and FAQs$/, ""),
      url: t.source,
    }))
    .map((t) => ({ ...t, words: words(t.text) }));
  const seen = new Set<string>();
  const result = [];
  for (const raw of lines.split("\n").slice(0, 20)) {
    const title = raw.trim(),
      keys = words(title),
      signature = [...keys].sort().join(" ");
    if (!keys.size || title.length > 160 || seen.has(signature)) continue;
    seen.add(signature);
    let match = "",
      overlap = 0;
    for (const topic of known) {
      const n = [...keys].filter((w) => topic.words.has(w)).length;
      if (n > overlap) {
        match = topic.text;
        overlap = n;
      }
    }
    result.push({
      title,
      match,
      overlap,
      count: keys.size,
      intent: intent(title),
      status: !known.length
        ? "No headings to compare"
        : overlap === keys.size
          ? "Covered terms"
          : overlap
            ? "Partial overlap"
            : "Potential gap",
    });
  }
  return result.sort((a, b) => a.overlap / a.count - b.overlap / b.count);
}

export function opportunities(
  rows: ({ key: string } & Totals)[],
  stale: boolean,
) {
  if (stale) return [];
  return rows
    .filter(
      (r) =>
        r.impressions >= 100 &&
        r.ctr !== null &&
        r.position !== null &&
        r.position > 0,
    )
    .flatMap((r) => {
      const action =
        r.position! <= 10 && r.ctr! < 0.02
          ? "Test a clearer title and search description"
          : r.position! > 10 && r.position! <= 20
            ? "Improve coverage and internal links"
            : "";
      return action ? [{ ...r, action, intent: intent(r.key) }] : [];
    })
    .sort((a, b) => b.impressions - a.impressions || a.key.localeCompare(b.key))
    .slice(0, 8);
}
