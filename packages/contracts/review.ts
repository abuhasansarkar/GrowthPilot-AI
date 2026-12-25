import { z } from "zod";
import { body, type Item } from "./studio";
const term = z.strictObject({
  id: z.int().positive(),
  name: z.string().max(300),
});
export const destination = z.strictObject({
  site: z.string().max(512),
  author: term,
  category: term.nullable(),
  tag: term.nullable(),
});
export const auth = z.strictObject({
  mode: z.enum(["demo", "staging"]),
  user: z.string().max(100),
  password: z.string().max(200),
});
export type Auth = z.infer<typeof auth>;
export type Target = z.infer<typeof destination>;
export type Catalog = {
  site: string;
  author: Target["author"];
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
export type Entry = {
  id: string;
  actor: string;
  at: string;
  action: string;
  parent: string | null;
  text: string;
};
export type Remote = {
  id: number;
  link: string;
  revision: string;
  revisionId?: number;
  media: number;
  fingerprint: string;
};
export type Delivery = {
  status:
    "sending" | "paused" | "conflict" | "uncertain" | "draft" | "published";
  remote?: Remote;
  reason?: string;
};
export type Review = {
  id: string;
  campaign_id: string;
  slot: number;
  revision: number;
  reviewer: string;
  hash: string;
  state: string;
  version: number;
  history: Entry[];
  delivery: Delivery | null;
  snapshot: {
    item: Item;
    target: Target | null;
    time: string;
    timezone: string;
    author: string;
  };
};
export type QueueData = {
  role: string;
  membership: string;
  demo: boolean;
  staging: string;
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
export function html(v: Item) {
  return (
    body(v)
      .split(/\n\s*\n/)
      .map((s) => {
        const [heading, ...lines] = s.split("\n");
        return heading && v.outline.includes(heading)
          ? "<h2>" +
              escape(heading) +
              "</h2><p>" +
              escape(lines.join(" ")) +
              "</p>"
          : "<p>" + escape(s).replaceAll("\n", "<br>") + "</p>";
      })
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
