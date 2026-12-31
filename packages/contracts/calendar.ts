import { z } from "zod";
import type { Receipt } from "./social";
import { defaultDays } from "./planner";
export const deliveryQueue = "scheduled-deliveries";
export const statuses = [
  "waiting_approval",
  "waiting_dependency",
  "scheduled",
  "sending",
  "confirmed",
  "resolved",
  "failed",
  "uncertain",
  "blocked",
  "cancelled",
] as const;
export type Status = (typeof statuses)[number];
export const pending: Status[] = [
  "waiting_approval",
  "waiting_dependency",
  "scheduled",
];
export const attention: Status[] = [
  "waiting_approval",
  "failed",
  "uncertain",
  "blocked",
];
// Everything that has not reached the provider can move or be cancelled.
export const movable: Status[] = [...pending, "failed", "blocked", "cancelled"];
export const local = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/)
  .refine((v) => z.iso.date().safeParse(v.slice(0, 10)).success);
const items = z
  .array(z.strictObject({ id: z.uuid(), revision: z.int() }))
  .min(1)
  .max(30);
const time = { local, fold: z.enum(["earlier", "later"]).optional() };
export const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("schedule"),
    items,
    local: time.local.optional(),
    fold: time.fold,
  }),
  z.strictObject({ action: z.literal("move"), items: items.max(1), ...time }),
  z.strictObject({ action: z.literal("cancel"), items }),
  z.strictObject({ action: z.literal("confirm_time"), items }),
  z.strictObject({ action: z.literal("pause") }),
  z.strictObject({ action: z.literal("resume") }),
]);
export type Command = z.infer<typeof command>;
export type Publication = {
  id: string;
  review: string;
  revision: number;
  status: Status;
  local: string;
  timezone: string;
  due: string;
  reason: string | null;
  receipt: Receipt | null;
  attempts?: number;
  nextAttempt?: string | null;
  articlePost?: { id: string | number; link: string } | null;
  channel: string;
  title: string;
  destination: string;
  simulated: boolean;
  article: string | null;
  mine: boolean;
  history: { at: string; action: string; text: string }[];
};
export type Ready = {
  id: string;
  version: number;
  channel: string;
  title: string;
  destination: string;
  planned: string;
  simulated: boolean;
  article: string | null;
  timezone: string;
  days?: number[];
};
export type CalendarData = {
  role: string;
  name: string;
  timezone: string;
  paused: boolean;
  pauseReason: string | null;
  overdue: number;
  // Accounts of a demo server are simulated in Approvals, not here.
  demo: boolean;
  items: Publication[];
  ready: Ready[];
};
export function wall(ms: number, timezone: string) {
  const part = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(ms)
      .map((p) => [p.type, p.value]),
  );
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}
// Zero results means the clock skips this time, two means it repeats.
export function instants(value: string, timezone: string) {
  const guess = Date.parse(value + "Z");
  const offset = (ms: number) => Date.parse(wall(ms, timezone) + "Z") - ms;
  const offsets = [offset(guess - 86400000), offset(guess + 86400000)];
  return [...new Set(offsets.map((o) => guess - o))]
    .filter((ms) => wall(ms, timezone) === value)
    .sort((a, b) => a - b);
}
export class TimeError extends Error {}
export function resolve(
  value: string,
  timezone: string,
  fold?: "earlier" | "later",
) {
  const found = instants(value, timezone);
  if (!found.length)
    throw new TimeError(
      "This local time does not exist because clocks move forward. Choose another time.",
    );
  if (found.length > 1 && !fold)
    throw new TimeError(
      "This local time happens twice. Choose the earlier or later one.",
    );
  return found[fold === "later" ? found.length - 1 : 0]!;
}
// The days come from the campaign that planned the post.
export function nextSlot(
  taken: string[],
  hour: string,
  timezone: string,
  now = Date.now(),
  days = defaultDays,
) {
  const today = wall(now, timezone).slice(0, 10);
  for (let i = 0; i < 366; i++) {
    const date = new Date(Date.parse(today) + i * 86400000);
    const value = date.toISOString().slice(0, 10) + "T" + hour;
    if (
      days.includes(date.getUTCDay()) &&
      !taken.some((t) => t.slice(0, 10) === value.slice(0, 10)) &&
      (instants(value, timezone)[0] ?? 0) > now + 60000
    )
      return value;
  }
  return "";
}
export const maxAttempts = 5;
export function backoff(attempt: number, after = 0, random = Math.random()) {
  const base = Math.min(3600, 30 * 2 ** (attempt - 1));
  return Math.max(after, Math.round(base * (0.5 + random / 2)));
}
