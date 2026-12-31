import { z } from "zod";
import { body, type Item } from "./studio";
import { channelIdentity, type ChannelIdentity } from "./channels";
import { platformIds, type Platform } from "./website";
// WordPress numbers its records. The other platforms use text.
export const recordId = z.union([
  z.int().positive(),
  z.string().regex(/^[\w:/.-]{1,120}$/),
]);
export type RecordId = z.infer<typeof recordId>;
const term = z.strictObject({ id: recordId, name: z.string().max(300) });
export const destination = z.strictObject({
  // Missing means WordPress. Reviews from before the other platforms have none.
  platform: z.enum(platformIds).optional(),
  site: z.string().max(512),
  author: term,
  category: term.nullable(),
  tag: term.nullable(),
});
export const auth = z.strictObject({
  // "site" uses the login that the workspace saved for its own website.
  mode: z.enum(["demo", "staging", "site"]),
  user: z.string().max(100),
  password: z.string().max(200),
});
export const connectInput = auth.extend({ site: z.url().max(512).optional() });
export type Auth = z.infer<typeof auth>;
export type Target = z.infer<typeof destination>;
export type Catalog = {
  platform?: Platform;
  site: string;
  author: Target["author"];
  // Offered when the platform lets the owner choose who signs the article.
  authors?: Target["author"][];
  categories: Target["author"][];
  tags: Target["author"][];
  publish: boolean;
  upload: boolean;
};
export const submit = z.strictObject({
  campaign: z.uuid(),
  revision: z.int(),
  slot: z.int().nonnegative(),
  reviewer: z.uuid().optional(),
  target: destination.nullable(),
  facebook: z
    .strictObject({ id: z.string(), name: z.string(), simulated: z.boolean() })
    .optional(),
  // The connected live account of any other network.
  channel: channelIdentity.optional(),
  linkedin: z.string().min(1).max(50).optional(),
  google: z.string().min(1).max(50).optional(),
  threads: z.string().min(1).max(50).optional(),
  pinterest: z.string().min(1).max(50).optional(),
  instagram: z.string().max(50).optional(),
  article: z.int().nonnegative().optional(),
});
export const decision = z.strictObject({
  id: z.uuid(),
  version: z.int(),
  action: z.enum([
    "comment",
    "resolve",
    "changes_requested",
    "approve",
    "reject",
    "revoke",
    "draft",
    "publish",
  ]),
  text: z.string().trim().max(1200).optional(),
  parent: z.uuid().optional(),
  auth: auth.optional(),
});
export const reconcile = z.strictObject({
  id: z.uuid(),
  version: z.int(),
  outcome: z.enum(["release", "not_sent", "sent"]),
});
export type Entry = {
  id: string;
  actor: string;
  at: string;
  action: string;
  parent: string | null;
  text: string;
};
export type Remote = {
  id: RecordId;
  link: string;
  revision: string;
  revisionId?: number;
  // A media record, or the address of the image when the platform has none.
  media: number | string;
  fingerprint: string;
  // The platform confirmed the article, but its public page did not open yet.
  hidden?: boolean;
};
export type Delivery = {
  status:
    "sending" | "paused" | "conflict" | "uncertain" | "draft" | "published";
  remote?: Remote;
  linkedin?: import("./instagram").InstagramReceipt;
  google?: import("./instagram").InstagramReceipt;
  threads?: import("./instagram").InstagramReceipt;
  pinterest?: import("./instagram").InstagramReceipt;
  instagram?: import("./instagram").InstagramReceipt;
  receipt?: import("./social").Receipt;
  reason?: string;
};
// Provider calls are bounded well below this window.
export function stale(
  delivery: Pick<Delivery, "status"> | null,
  updated: string | Date,
  now = Date.now(),
) {
  return (
    delivery?.status === "sending" &&
    now - new Date(updated).getTime() > 5 * 60000
  );
}
// A late provider result must not replace a decision made after its attempt.
export function accepts(
  row: { version: number; delivery: Pick<Delivery, "status"> | null },
  attempt: number,
) {
  return (
    (row.version === attempt && row.delivery?.status === "sending") ||
    (row.version === attempt + 1 && row.delivery?.status === "uncertain")
  );
}
export type Review = {
  id: string;
  updated_at: string | Date;
  campaign_id: string;
  slot: number;
  revision: number;
  reviewer: string;
  hash: string;
  state: string;
  version: number;
  history: Entry[];
  delivery: Delivery | null;
  // The calendar entry, when the reader asked for it.
  schedule?: { status: string } | null;
  snapshot: {
    item: Item;
    target: Target | null;
    // Missing on reviews from before P10.
    tracking?: import("./insights").Tracking;
    linkedin?: string;
    google?: string;
    threads?: string;
    pinterest?: string;
    instagram?: string;
    facebook?: import("./social").PageIdentity;
    channel?: ChannelIdentity;
    article?: { slot: number; title: string };
    time: string;
    timezone: string;
    author: string;
  };
};
export type QueueData = {
  linkedin?: import("./instagram").InstagramState;
  google?: import("./instagram").InstagramState;
  threads?: import("./instagram").InstagramState;
  pinterest?: import("./instagram").InstagramState;
  instagram?: import("./instagram").InstagramState;
  role: string;
  membership: string;
  demo: boolean;
  staging: string;
  stagingPublish: boolean;
  wordpress?: {
    ready: boolean;
    live: boolean;
    sites: string[];
    connection: {
      platform: Platform;
      site: string;
      health: string;
      catalog: Catalog | null;
    } | null;
  };
  channels?: import("./channels").ChannelStates;
  reviewers: { id: string; email: string }[];
  rows: Review[];
};
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("[", "&#91;");
function link(raw: string, label: string) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password)
    throw Error("Invalid link");
  return '<a href="' + escape(url.href) + '">' + label + "</a>";
}
export function articleSections(v: Item) {
  return body(v)
    .split(/\n\s*\n/)
    .map((s) => {
      const [heading, ...lines] = s.split("\n");
      return heading && v.outline.includes(heading)
        ? { heading, text: lines.join(" ") }
        : { heading: null, text: s };
    });
}
export function html(v: Item) {
  return (
    articleSections(v)
      .map(({ heading, text }) =>
        heading
          ? "<h2>" + escape(heading) + "</h2><p>" + escape(text) + "</p>"
          : "<p>" + escape(text).replaceAll("\n", "<br>") + "</p>",
      )
      .join("\n") +
    "\n<p>" +
    link(v.source, "Service details") +
    " · " +
    link(v.cta, "Contact") +
    "</p>"
  );
}
export function exportHtml(v: Item) {
  return (
    '<!doctype html><meta charset="utf-8"><title>' +
    escape(v.title) +
    "</title><h1>" +
    escape(v.title) +
    "</h1>" +
    html(v)
  );
}
export function unresolved(history: Entry[]) {
  return history.filter(
    (e) =>
      e.action === "comment" &&
      !e.parent &&
      !history.some((x) => x.action === "resolve" && x.parent === e.id),
  );
}
