import { z } from "zod";
import { instants, wall, type Status } from "./calendar";
import { brand } from "./access";
import type { Features } from "./features";
import { waitingRules, type WaitingRules } from "./waiting";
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
  return quietUntil(p, now);
}
// Now, or the end of the quiet hours this person chose.
export const quietUntil = (p: Preferences, now: number) =>
  inside(wall(now, p.timezone).slice(11), p.quiet_start, p.quiet_end)
    ? following(now, p.quiet_end, p.timezone)
    : now;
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
// A weekly run excludes today and slots already sent for review.
export function draftWindow<T extends { date: string }>(
  items: T[],
  reviewed: ReadonlySet<number>,
  today: string,
  cap: number,
) {
  const end = next(today, 7);
  const window = items.flatMap((item, slot) =>
    item.date > today && item.date <= end ? [slot] : [],
  );
  const fresh = window.filter((slot) => !reviewed.has(slot));
  const due = fresh.slice(0, Math.max(0, cap));
  return {
    end,
    due,
    reviewed: window.length - fresh.length,
    limited: fresh.length - due.length,
  };
}
export const conditions = z.strictObject({
  reviewLimit: z.int().min(1).max(100).nullable(),
  waitForChanges: z.boolean(),
  respectPause: z.boolean(),
});
export type RuleConditions = z.infer<typeof conditions>;
export type ConditionCheck = {
  reasons: string[];
  pending: number | null;
  changes: number | null;
  paused: boolean | null;
};
export function checkConditions(
  settings: RuleConditions,
  counts: { pending: number; changes: number; paused: boolean },
): ConditionCheck {
  const reasons: string[] = [];
  if (settings.reviewLimit !== null && counts.pending >= settings.reviewLimit)
    reasons.push(
      "Reviewer queue has " +
        counts.pending +
        " pending (threshold " +
        settings.reviewLimit +
        ").",
    );
  if (settings.waitForChanges && counts.changes > 0)
    reasons.push(
      "Changes requested on " +
        counts.changes +
        " campaign " +
        (counts.changes === 1 ? "post." : "posts."),
    );
  if (settings.respectPause && counts.paused)
    reasons.push("Workspace publishing is paused.");
  return {
    reasons,
    pending: settings.reviewLimit !== null ? counts.pending : null,
    changes: settings.waitForChanges ? counts.changes : null,
    paused: settings.respectPause ? counts.paused : null,
  };
}
export type RulePreview = {
  check: ConditionCheck;
  next: string;
  timezone: string;
  reviewed: number;
  limited: number;
  continues: boolean;
  drafts: { date: string; channel: string }[];
};
const ruleFields = {
  conditions: conditions.optional(),
  campaign: z.uuid(),
  reviewer: z.uuid(),
  weekday: z.int().min(0).max(6),
  time: clock,
  cap: z.int().min(1).max(100),
};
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
    ...ruleFields,
  }),
  z.strictObject({ action: z.literal("rule_preview"), ...ruleFields }),
  z.strictObject({
    action: z.literal("rule_state"),
    ...change,
    state: z.enum(["active", "paused", "revoked"]),
  }),
  z.strictObject({ action: z.literal("rule_check"), ...change, conditions }),
  z.strictObject({
    action: z.literal("rule_conditions"),
    ...change,
    conditions,
  }),
  z.strictObject({ action: z.literal("rule_run"), ...change }),
  z.strictObject({
    action: z.literal("reviewer"),
    reviewer: z.uuid().nullable(),
  }),
  z.strictObject({ action: z.literal("waiting"), rules: waitingRules }),
]);
export type AutomationCommand = z.infer<typeof automation>;
export type AutomationData = {
  features?: Features;
  name: string;
  timezone: string;
  reviewers: { id: string; email: string; role: string }[];
  defaultReviewer: string | null;
  waiting: WaitingRules;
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
    conditions: RuleConditions;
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
  // The item that a notice about a review opens.
  review: string | null;
  kind: string;
  title: string;
  at: string;
  read: boolean;
};
export type Inbox = {
  role: string;
  unread: number;
  items: Notice[];
  nextCursor: string | null;
  preferences: Preferences;
};
// Sent right away, even to somebody who reads one email a day.
export const urgentNotices = [
  "lead",
  "lead_waiting",
  "plan_ending",
  "plan_payment",
  "plan_ended",
];
// The page that a notice opens when it is not about one post.
export const noticePages: Record<string, string> = {
  report: "insights",
  search: "insights",
  briefing: "cmo",
  task: "tasks",
  client_report: "client-reports",
  lead: "leads",
  lead_waiting: "leads",
  ask: "reputation",
  google_review: "reputation",
  plan_ending: "billing",
  plan_payment: "billing",
  plan_ended: "billing",
};
export const noticeText: Record<string, string> = {
  review_requested: "Review requested",
  review_waiting: "Still waiting for your decision",
  review_handed: "You decide now",
  review_moved: "Given to your second approver",
  review_stuck: "No decision yet from the reviewer",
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
  briefing: "Weekly marketing brief",
  task: "Task for you",
  client_report: "Client report",
  lead: "New quote request",
  lead_waiting: "A quote request is still waiting",
  ask: "Job finished? Ask for a review",
  google_review: "New review on Google",
  plan_ending: "About your plan",
  plan_payment: "The last payment did not go through",
  plan_ended: "Your plan has ended",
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
  delivery: string | null;
  schedule: {
    id: string;
    revision: number;
    status: Status;
    local: string;
    due: string;
  } | null;
};
export type PortalData = { name: string; role: string; items: PortalItem[] };
