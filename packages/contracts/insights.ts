import { z } from "zod";
import { day } from "./planner";
export type Tracking = {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content: string;
};
export function tracked(address: string, tracking?: Tracking) {
  if (!tracking) return address;
  const url = new URL(address);
  for (const [key, value] of Object.entries(tracking))
    url.searchParams.set(key, value);
  return url.href;
}
const base = {
  id: z.string().regex(/^[\w.:-]{8,100}$/),
  at: z.iso.datetime({ offset: true }),
  consent: z.boolean(),
  // A random value made by the website. Never an email or account ID.
  visitor: z
    .string()
    .regex(/^[\w-]{16,100}$/)
    .optional(),
};
const part = z.string().max(200);
// Strict objects refuse form content such as names or email addresses.
export const siteEvent = z.discriminatedUnion("type", [
  z.strictObject({
    ...base,
    type: z.literal("click"),
    utm: z
      .strictObject({
        source: part,
        medium: part,
        campaign: part,
        content: part,
      })
      .optional(),
  }),
  z.strictObject({ ...base, type: z.literal("form_success") }),
]);
export type SiteEvent = z.infer<typeof siteEvent>;
export const attributionDays = 7;
export const channelsTracked = [
  "Facebook",
  "WordPress",
  "Instagram",
  "LinkedIn",
  "Google Business",
  "Threads",
  "Pinterest",
] as const;
export const query = z
  .strictObject({
    from: z.iso.date(),
    to: z.iso.date(),
    campaign: z.uuid().optional(),
    channel: z.enum(channelsTracked).optional(),
  })
  .refine(
    (q) => q.from >= "2020-01-01" && q.to >= q.from && q.to <= day(q.from, 184),
  );
export type Query = z.infer<typeof query>;
export const span = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
export function previous(from: string, to: string) {
  const length = span(from, to);
  return { from: day(from, -length), to: day(from, -1) };
}
export type Totals = {
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
};
type Row = { clicks: number; impressions: number; position: number };
// Rates come from totals. Daily averages are never summed or averaged.
export function totals(rows: Row[]): Totals {
  const clicks = rows.reduce((n, r) => n + r.clicks, 0),
    impressions = rows.reduce((n, r) => n + r.impressions, 0);
  return {
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : null,
    position: impressions
      ? rows.reduce((n, r) => n + r.position * r.impressions, 0) / impressions
      : null,
  };
}
export const change = (now: number, before: number) =>
  before ? (now - before) / before : null;
export type Connection = {
  status: "connected" | "revoked" | "disconnected";
  simulated: boolean;
  property: string;
  reason: string | null;
  importing: boolean;
  lastSync: string | null;
  through: string | null;
};
export function freshness(c: Connection | null, now = Date.now()) {
  if (!c) return { stale: false, note: "Search Console is not connected." };
  const kept = c.through
    ? " Showing saved data through " + c.through + "."
    : " No data was saved.";
  if (c.status === "disconnected")
    return { stale: true, note: "Search Console is disconnected." + kept };
  if (c.status === "revoked")
    return {
      stale: true,
      note: (c.reason ?? "Search Console access ended.") + kept,
    };
  if (!c.lastSync)
    return {
      stale: true,
      note: c.reason ?? "The first import has not finished.",
    };
  if (now - Date.parse(c.lastSync) > 48 * 3600000)
    return {
      stale: true,
      note: "Sync is delayed. " + (c.reason ?? "") + kept,
    };
  if (!c.through || now - Date.parse(c.through) > 6 * 86400000)
    return { stale: true, note: "Google has no recent data." + kept };
  return {
    stale: false,
    note:
      "Final data through " +
      c.through +
      "." +
      (c.importing ? " Older days are still importing." : ""),
  };
}
export const reasons: Record<string, string> = {
  no_consent: "No consent",
  no_click: "No tracked visit in the last seven days",
};
export type Summary = {
  from: string;
  to: string;
  // Null when no website event had arrived by the end of the week.
  visits: number | null;
  leads: number | null;
  attributed: number | null;
  clicks: number | null;
  impressions: number | null;
  through: string | null;
};
export type LinkRow = {
  id: string;
  title: string;
  channel: string;
  campaign: string;
  url: string;
  published: string | null;
  visits: number;
  leads: number;
  assisted: number;
  // Counted from the actual publication time.
  week: { visits: number; leads: number; complete: boolean } | null;
};
export type InsightsData = {
  name: string;
  role: string;
  timezone: string;
  demo: boolean;
  range: { from: string; to: string };
  before: { from: string; to: string };
  campaigns: { id: string; label: string }[];
  search: {
    connection: Connection | null;
    stale: boolean;
    note: string;
    range: { from: string; to: string } | null;
    before: { from: string; to: string } | null;
    current: Totals | null;
    previous: Totals | null;
    pages: ({ key: string } & Totals)[];
    queries: ({ key: string } & Totals)[];
    byImpressions?: ({ key: string } & Totals)[];
  };
  site: {
    since: string | null;
    lastEvent: string | null;
    simulated: number;
    current: Counts;
    previous: Counts;
  };
  links: LinkRow[];
  daily: {
    date: string;
    clicks: number | null;
    impressions: number | null;
    visits: number;
    leads: number;
  }[];
  summaries: Summary[];
  next: { text: string; href: string };
};
export type Counts = {
  visits: number;
  unknownVisits: number;
  leads: number;
  attributed: number;
  assisted: number;
  unattributed: { reason: string; count: number }[];
};
export function nextAction(
  wid: string,
  d: {
    connection: Connection | null;
    stale: boolean;
    lastEvent: string | null;
    leads: number;
    attributed: number;
    visits: number;
    published: number;
    weakest: { key: string; ctr: number; impressions: number } | null;
  },
) {
  const here = "/workspace/insights/" + wid + "#setup";
  if (!d.connection)
    return { text: "Connect Search Console to see search data.", href: here };
  if (d.stale)
    return { text: "Check the Search Console connection.", href: here };
  if (!d.lastEvent)
    return {
      text: "Send a first event from the website form to count leads.",
      href: here,
    };
  if (d.leads && d.attributed * 2 < d.leads)
    return {
      text: "Most leads have no known source. Check the consent choice and that links keep their UTM parameters.",
      href: here,
    };
  if (!d.published)
    return {
      text: "No tracked item is published yet. Schedule an approved item.",
      href: "/workspace/calendar/" + wid,
    };
  if (d.weakest)
    return {
      text:
        "Review the title and description of " +
        d.weakest.key +
        ". It had " +
        d.weakest.impressions +
        " impressions and a " +
        (d.weakest.ctr * 100).toFixed(1) +
        "% click rate.",
      href: "/workspace/brand/" + wid,
    };
  return {
    text: "Plan the next campaign. Compare these numbers after seven days.",
    href: "/workspace/plan/" + wid,
  };
}
// Search queries are untrusted. A leading symbol could run as a formula.
export function cell(value: string | number | null) {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return /[",\n\r]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}
export function csv(d: InsightsData) {
  const lines: (string | number | null)[][] = [
    [
      "section",
      "date",
      "name",
      "channel",
      "campaign",
      "search_clicks",
      "search_impressions",
      "search_ctr",
      "search_position",
      "tracked_visits",
      "leads",
    ],
  ];
  for (const r of d.daily)
    lines.push([
      "day",
      r.date,
      "",
      "",
      "",
      r.clicks,
      r.impressions,
      r.impressions ? (r.clicks ?? 0) / r.impressions : null,
      null,
      r.visits,
      r.leads,
    ]);
  for (const [section, rows] of [
    ["page", d.search.pages],
    ["query", d.search.queries],
  ] as const)
    for (const r of rows)
      lines.push([
        section,
        "",
        r.key,
        "",
        "",
        r.clicks,
        r.impressions,
        r.ctr,
        r.position,
        null,
        null,
      ]);
  for (const l of d.links)
    lines.push([
      "link",
      l.published?.slice(0, 10) ?? "",
      l.title,
      l.channel,
      l.campaign,
      null,
      null,
      null,
      null,
      l.visits,
      l.leads,
    ]);
  for (const u of d.site.current.unattributed)
    lines.push([
      "unattributed",
      "",
      reasons[u.reason] ?? u.reason,
      "",
      "",
      null,
      null,
      null,
      null,
      null,
      u.count,
    ]);
  return lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n";
}
export type SearchState = {
  configured: boolean;
  demo: boolean;
  notice: string;
  options: string[];
  revision: number;
  connection: Connection | null;
};
