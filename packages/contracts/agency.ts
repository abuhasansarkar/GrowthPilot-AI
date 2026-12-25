import { z } from "zod";
import { instants, wall, type Status } from "./calendar";
import { brand } from "./access";
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const inside = (time: string, from: string, to: string) =>
  from === to
    ? false
    : from < to
      ? time >= from && time < to
      : time >= from || time < to;
export const preferences = z
  .strictObject({
    mode: z.enum(["off", "instant", "daily"]),
    digest: clock,
    quiet_start: clock,
    quiet_end: clock,
    timezone: brand.shape.timezone,
  })
  .refine(
    (p) => p.mode !== "daily" || !inside(p.digest, p.quiet_start, p.quiet_end),
  );
export type Preferences = z.infer<typeof preferences>;
export const defaults = (timezone: string): Preferences => ({
  mode: "daily",
  digest: "09:00",
  quiet_start: "21:00",
  quiet_end: "07:00",
  timezone,
});
const next = (date: string, n: number) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
// A skipped hour moves to the next valid hour. A repeated one uses the first.
export function at(date: string, time: string, timezone: string) {
  for (let i = 0; i < 4; i++) {
    const value = new Date(Date.parse(date + "T" + time + "Z") + i * 3600000)
      .toISOString()
      .slice(0, 16);
    const [found] = instants(value, timezone);
    if (found !== undefined) return found;
  }
  throw Error("Invalid local time");
}
function following(after: number, time: string, timezone: string) {
  const today = wall(after, timezone).slice(0, 10);
  for (let i = 0; i < 3; i++) {
    const ms = at(next(today, i), time, timezone);
    if (ms > after) return ms;
  }
  throw Error("Invalid local time");
}
// When mail about the oldest pending notice may go out.
export function emailAt(p: Preferences, oldest: number, now: number) {
  if (p.mode === "off") return null;
  if (p.mode === "daily") return following(oldest, p.digest, p.timezone);
  return inside(wall(now, p.timezone).slice(11), p.quiet_start, p.quiet_end)
    ? following(now, p.quiet_end, p.timezone)
    : now;
}
export function nextWeekly(
  weekday: number,
  time: string,
  timezone: string,
  after: number,
) {
  const today = wall(after, timezone).slice(0, 10);
  for (let i = 0; i < 9; i++) {
    const date = next(today, i);
    if (new Date(date).getUTCDay() !== weekday) continue;
    const ms = at(date, time, timezone);
    if (ms > after) return ms;
  }
  throw Error("Invalid schedule");
}
const change = { id: z.uuid(), revision: z.int() };
export const automation = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("batch"),
    name: z.string().trim().min(1).max(80),
    items: z
      .array(z.strictObject({ id: z.uuid(), hash: z.string().max(64) }))
      .min(1)
      .max(30),
  }),
  z.strictObject({
    action: z.literal("batch_state"),
    ...change,
    state: z.enum(["active", "paused", "revoked"]),
  }),
  z.strictObject({
    action: z.literal("rule"),
    campaign: z.uuid(),
    reviewer: z.uuid(),
    weekday: z.int().min(0).max(6),
    time: clock,
    cap: z.int().min(1).max(100),
  }),
  z.strictObject({
    action: z.literal("rule_state"),
    ...change,
    state: z.enum(["active", "paused", "revoked"]),
  }),
  z.strictObject({ action: z.literal("rule_run"), ...change }),
  z.strictObject({
    action: z.literal("reviewer"),
    reviewer: z.uuid().nullable(),
  }),
]);
export type AutomationCommand = z.infer<typeof automation>;
export type AutomationData = {
  name: string;
  timezone: string;
  reviewers: { id: string; email: string; role: string }[];
  defaultReviewer: string | null;
  campaigns: { id: string; label: string }[];
  candidates: {
    id: string;
    hash: string;
    state: string;
    channel: string;
    title: string;
    destination: string;
    planned: string;
    timezone: string;
  }[];
  batches: {
    id: string;
    name: string;
    state: string;
    revision: number;
    items: {
      id: string;
      title: string;
      channel: string;
      planned: string;
      state: string;
      status: Status | null;
      reason: string | null;
    }[];
  }[];
  rules: {
    id: string;
    state: string;
    reason: string | null;
    revision: number;
    campaign: string;
    reviewer: string;
    weekday: number;
    time: string;
    timezone: string;
    cap: number;
    used: number;
    next: string;
    runs: { at: string; created: number; reason: string | null }[];
  }[];
};
export type Notice = {
  id: string;
  kind: string;
  title: string;
  at: string;
  read: boolean;
};
export type Inbox = {
  role: string;
  unread: number;
  items: Notice[];
  preferences: Preferences;
};
export const noticeText: Record<string, string> = {
  review_requested: "Review requested",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
  revoked: "Approval withdrawn",
  comment: "New comment",
  time_requested: "Confirm a new time",
  delivery_confirmed: "Delivered",
  delivery_failed: "Delivery failed",
  delivery_blocked: "Delivery blocked",
  delivery_uncertain: "Delivery result unknown",
  automation: "Automation needs attention",
  report: "Weekly summary",
  search: "Search Console needs attention",
};
export type PortalItem = {
  id: string;
  version: number;
  revision: number;
  state: string;
  channel: string;
  title: string;
  html: string;
  caption: string;
  link: string;
  alt: string | null;
  destination: string;
  simulated: boolean;
  planned: string;
  timezone: string;
  previous: { revision: number; title: string; text: string[] } | null;
  text: string[];
  comments: {
    id: string;
    parent: string | null;
    by: string;
    at: string;
    text: string;
    open: boolean;
  }[];
  history: { at: string; by: string; action: string }[];
  schedule: {
    id: string;
    revision: number;
    status: Status;
    local: string;
    due: string;
  } | null;
};
export type PortalData = { name: string; role: string; items: PortalItem[] };
