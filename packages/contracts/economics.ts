import { z } from "zod";
import { day } from "./planner";
import { segments, type Segment } from "./outcomes";

export const platforms = [
  "Google Ads",
  "Meta Ads",
  "LinkedIn Ads",
  "Microsoft Ads",
  "Pinterest Ads",
  "TikTok Ads",
  "Other",
] as const;
export type Platform = (typeof platforms)[number];
const date = z.iso.date().regex(/^20/);
const tally = z.int().min(0).max(2000000000).nullable();
export const cost = z.strictObject({
  ref: z.string().regex(/^[a-z0-9][a-z0-9-]{3,79}$/),
  day: date,
  platform: z.enum(platforms),
  market: z.enum(segments),
  campaign: z.uuid().nullable(),
  label: z.string().trim().min(1).max(160),
  currency: z.literal("USD"),
  amount: z.int().min(0).max(999999999999),
  impressions: tally,
  clicks: tally,
});
export type Cost = z.infer<typeof cost>;
export const batchLimit = 300;
export const costBatch = z
  .array(cost)
  .min(1)
  .max(batchLimit)
  .refine((rows) => new Set(rows.map((r) => r.ref)).size === rows.length);
export const costImport = z.strictObject({
  rows: costBatch,
  expires: z.int(),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
});
export const costPreview = z.strictObject({
  rows: costBatch,
  added: z.int(),
  same: z.int(),
  // A platform may correct a past day. The owner sees each change first.
  changed: z.array(
    z.strictObject({
      day: z.string(),
      label: z.string(),
      before: z.int(),
      after: z.int(),
    }),
  ),
  total: z.int(),
  expires: z.int(),
  signature: z.string(),
});
export type CostPreview = z.infer<typeof costPreview>;

function cells(text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false;
  const separator =
    (text.match(/\t/g)?.length ?? 0) > (text.match(/,/g)?.length ?? 0)
      ? "\t"
      : ",";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows.map((r) => r.map((v) => v.trim()));
}
const columns = {
  day: ["day", "date", "reporting starts", "start date (in utc)"],
  label: ["campaign", "campaign name", "campaign group name"],
  amount: [
    "cost",
    "spend",
    "amount spent (usd)",
    "amount spent",
    "total spent",
    "cost (usd)",
  ],
  impressions: ["impr.", "impressions"],
  clicks: ["clicks", "link clicks", "clicks (all)"],
  currency: ["currency code", "currency"],
};
// FNV-1a keeps two long names with the same beginning apart.
function mark(text: string) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return (h >>> 0).toString(36);
}
export function costRef(platform: string, on: string, label: string) {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return [slug(platform), on, slug(label).slice(0, 36), mark(label)]
    .filter(Boolean)
    .join("-");
}
export function readCosts(
  text: string,
  choice: { platform: Platform; market: Segment; campaign: string | null },
) {
  const table = cells(text.replace(/^\uFEFF/, ""));
  const problems: { line: number; reason: string }[] = [];
  const names = (row: string[]) => row.map((c) => c.toLowerCase());
  const find = (row: string[], key: keyof typeof columns) =>
    names(row).findIndex((c) => columns[key].includes(c));
  // Exports can start with a title and a date range above the real header.
  const top = table.findIndex(
    (r) => find(r, "day") >= 0 && find(r, "amount") >= 0,
  );
  if (top < 0)
    return {
      rows: [] as Cost[],
      problems: [
        {
          line: 1,
          reason:
            "No header found. The file needs a Day column and a Cost or Amount spent (USD) column.",
        },
      ],
    };
  const head = table[top]!,
    where = (key: keyof typeof columns) => find(head, key);
  const at = {
    day: where("day"),
    label: where("label"),
    amount: where("amount"),
    impressions: where("impressions"),
    clicks: where("clicks"),
    currency: where("currency"),
  };
  const merged = new Map<string, Cost>();
  const whole = (raw: string | undefined) => {
    const value = (raw ?? "").replaceAll(",", "");
    return value === "" || value === "--"
      ? null
      : /^\d{1,10}$/.test(value)
        ? Number(value)
        : undefined;
  };
  table.slice(top + 1).forEach((r, i) => {
    const line = top + i + 2;
    if (r.every((c) => !c) || /^total\b/i.test(r[0] ?? "")) return;
    const bad = (reason: string) => problems.push({ line, reason });
    const on = r[at.day] ?? "";
    if (!date.safeParse(on).success) return bad("Use dates like 2026-12-01.");
    if (at.currency >= 0 && r[at.currency]?.toUpperCase() !== "USD")
      return bad("Only USD costs can be imported.");
    const raw = (r[at.amount] ?? "").replace(/[$,\s]/g, "");
    if (!/^\d{1,9}(?:\.\d+)?$/.test(raw))
      return bad("The cost is not a positive amount.");
    const impressions = at.impressions < 0 ? null : whole(r[at.impressions]),
      clicks = at.clicks < 0 ? null : whole(r[at.clicks]);
    if (impressions === undefined || clicks === undefined)
      return bad("Impressions and clicks must be whole numbers.");
    const label =
      (at.label < 0 ? "" : (r[at.label] ?? "")).slice(0, 160).trim() ||
      "Unnamed campaign";
    const ref = costRef(choice.platform, on, label);
    const amount = Math.round(Number(raw) * 100);
    const old = merged.get(ref);
    // Device or ad group rows of one campaign and day add up to one record.
    const join = (a: number | null, b: number | null) =>
      a === null && b === null ? null : (a ?? 0) + (b ?? 0);
    merged.set(ref, {
      ref,
      day: on,
      label,
      currency: "USD",
      ...choice,
      amount: (old?.amount ?? 0) + amount,
      impressions: join(old?.impressions ?? null, impressions),
      clicks: join(old?.clicks ?? null, clicks),
    });
  });
  const rows = [...merged.values()];
  if (rows.length > batchLimit)
    problems.push({
      line: 1,
      reason:
        "The file has " +
        rows.length +
        " daily records. Import up to " +
        batchLimit +
        " at a time.",
    });
  if (!rows.length && !problems.length)
    problems.push({ line: 1, reason: "The file has no cost rows." });
  return { rows, problems };
}

export const models = {
  first: "First click",
  last: "Last click",
  linear: "Shared equally",
} as const;
export type Model = keyof typeof models;
// Each lead hands out exactly one credit in every model, so totals always match the lead count.
export function attribute(leads: string[][]) {
  const credit: Record<Model, Map<string, number>> = {
    first: new Map(),
    last: new Map(),
    linear: new Map(),
  };
  const give = (model: Model, key: string, n: number) =>
    credit[model].set(key, (credit[model].get(key) ?? 0) + n);
  for (const touches of leads) {
    if (!touches.length) continue;
    give("first", touches[0]!, 1);
    give("last", touches.at(-1)!, 1);
    for (const t of touches) give("linear", t, 1 / touches.length);
  }
  return credit;
}
export function budgetAdvice(c: {
  spend: number;
  leads: number;
  customers: number;
  net: number;
}) {
  if (!c.spend) return "No paid spend in this period.";
  if (c.leads < 10 && c.customers < 3)
    return "Too little data to judge. Keep the budget unchanged.";
  if (c.customers >= 3 && c.net < c.spend)
    return "Recorded sales are below spend. Review the offer or reduce the budget.";
  if (c.customers >= 3 && c.net >= c.spend * 3)
    return "Recorded sales are at least three times spend. Consider a small increase after checking margin.";
  return "Hold the budget and improve the step with the largest drop.";
}

export const range = z
  .strictObject({ from: date, to: date })
  .refine((q) => q.to >= q.from && q.to <= day(q.from, 184));
const share = z.strictObject({
  name: z.string(),
  first: z.number(),
  last: z.number(),
  linear: z.number(),
});
export const economics = z.strictObject({
  from: z.string(),
  to: z.string(),
  demo: z.boolean(),
  total: z.strictObject({
    spend: z.int(),
    leads: z.int(),
    unknown: z.int(),
    net: z.int(),
    unassigned: z.int(),
  }),
  platforms: z.array(
    z.strictObject({
      name: z.string(),
      spend: z.int(),
      impressions: z.int().nullable(),
      clicks: z.int().nullable(),
    }),
  ),
  campaigns: z.array(
    z.strictObject({
      id: z.uuid(),
      title: z.string(),
      // The markets with ad costs, or both when nothing was spent.
      markets: z.array(z.enum(segments)),
      spend: z.int(),
      leads: z.int(),
      customers: z.int(),
      net: z.int(),
      // Net sales of this campaign in a market without ad costs.
      other: z.int(),
      advice: z.string(),
    }),
  ),
  channels: z.array(share),
  months: z.array(
    z.strictObject({
      month: z.string(),
      market: z.enum(segments),
      imported: z.int(),
      saved: z.int().nullable(),
    }),
  ),
  choices: z.array(z.strictObject({ id: z.uuid(), title: z.string() })),
  costs: z.array(cost),
});
export type Economics = z.infer<typeof economics>;

type Rule = { max: number; soft?: number };
export const formats = {
  "Google Search": {
    source: "google",
    medium: "cpc",
    headline: { max: 30 } as Rule,
    headlines: [3, 15],
    text: { max: 90 } as Rule,
    texts: [2, 4],
  },
  "Meta feed": {
    source: "meta",
    medium: "paid_social",
    headline: { max: 255, soft: 27 } as Rule,
    headlines: [1, 1],
    text: { max: 2200, soft: 150 } as Rule,
    texts: [1, 1],
  },
  "LinkedIn feed": {
    source: "linkedin",
    medium: "paid_social",
    headline: { max: 200, soft: 70 } as Rule,
    headlines: [1, 1],
    text: { max: 600, soft: 150 } as Rule,
    texts: [1, 1],
  },
} as const;
export type Format = keyof typeof formats;
const copy = z.string().trim().min(1).max(2200);
export const adDraft = z.strictObject({
  format: z.enum(Object.keys(formats) as [Format]),
  name: z.string().trim().min(1).max(80),
  url: z.url({ protocol: /^https$/ }).max(500),
  audience: z.uuid().nullable(),
  headlines: z.array(copy).min(1).max(15),
  texts: z.array(copy).min(1).max(4),
  // Cents per day. A preview never spends it.
  daily: z.int().min(100).max(100000000),
  days: z.int().min(1).max(90),
});
export type AdDraft = z.infer<typeof adDraft>;
// Google counts double-width characters twice. The same rule is safe for the others.
export const width = (text: string) =>
  [...text].reduce(
    (n, c) =>
      n +
      (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/.test(
        c,
      )
        ? 2
        : 1),
    0,
  );
export function checkAd(d: AdDraft, facts: string[]) {
  const f = formats[d.format];
  const errors: string[] = [],
    notes: string[] = [];
  const each = (
    kind: string,
    list: string[],
    rule: Rule,
    [least, most]: readonly number[],
  ) => {
    if (list.length < least! || list.length > most!)
      errors.push(
        d.format +
          " needs " +
          (least === most ? least : least + " to " + most) +
          " " +
          kind +
          (most === 1 ? "." : "s."),
      );
    if (new Set(list.map((t) => t.toLowerCase())).size < list.length)
      errors.push("Each " + kind + " must be different.");
    list.forEach((t, i) => {
      const n = width(t);
      if (n > rule.max)
        errors.push(
          kind[0]!.toUpperCase() +
            kind.slice(1) +
            " " +
            (i + 1) +
            " has " +
            n +
            " of " +
            rule.max +
            " characters.",
        );
      else if (rule.soft && n > rule.soft)
        notes.push(
          kind[0]!.toUpperCase() +
            kind.slice(1) +
            " " +
            (i + 1) +
            " may be cut after " +
            rule.soft +
            " characters.",
        );
    });
  };
  each("headline", d.headlines, f.headline, f.headlines);
  each("text", d.texts, f.text, f.texts);
  // A number, price or superlative needs an approved brand fact that contains it.
  const known = facts.join("\n").normalize("NFKC").toLowerCase();
  const claims = [...d.headlines, ...d.texts]
    .join("\n")
    .normalize("NFKC")
    .toLowerCase()
    .match(
      /[$€£]?\p{N}[\p{N}.,]*%?|discount|guarantee\w*|certif\w*|cheapest|best in|award\w*|top.rated|fully insured|licensed|free\b|money.back|half.off|testimon\w*|voted|clinically|proven|number one|#1/giu,
    );
  const missing = [...new Set(claims ?? [])].filter((c) => !known.includes(c));
  if (missing.length)
    errors.push(
      "Not found in approved brand facts: " +
        missing.join(", ") +
        ". Remove it or approve the fact in Brand Hub first.",
    );
  return { errors, notes };
}
export function landing(d: AdDraft) {
  const url = new URL(d.url),
    f = formats[d.format];
  url.searchParams.set("utm_source", f.source);
  url.searchParams.set("utm_medium", f.medium);
  url.searchParams.set(
    "utm_campaign",
    d.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "campaign",
  );
  return url.href;
}
const yes = z.literal(true);
export const signoff = z.strictObject({
  creative: yes,
  targeting: yes,
  claims: yes,
  spend: yes,
});
export const adCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("save"),
    id: z.uuid(),
    revision: z.int().nonnegative(),
    draft: adDraft,
  }),
  z.strictObject({
    action: z.literal("approve"),
    id: z.uuid(),
    revision: z.int().positive(),
    signoff,
  }),
  z.strictObject({
    action: z.enum(["withdraw", "archive"]),
    id: z.uuid(),
    revision: z.int().positive(),
  }),
]);
export const adView = z.strictObject({
  id: z.uuid(),
  revision: z.int(),
  draft: adDraft,
  landing: z.string(),
  notes: z.array(z.string()),
  approved: z.string().nullable(),
});
export type AdView = z.infer<typeof adView>;
export const adDesk = z.strictObject({
  sites: z.array(z.string()),
  audiences: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
  ads: z.array(adView),
});
export type AdDesk = z.infer<typeof adDesk>;
