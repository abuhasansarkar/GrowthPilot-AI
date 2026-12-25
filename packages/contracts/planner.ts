import { z } from "zod";
export const channels = [
  "WordPress",
  "Facebook",
  "Instagram",
  "LinkedIn",
  "Google Business",
  "Threads",
  "Pinterest",
] as const;
export const channelList =
  channels.slice(0, -1).join(", ") + " or " + channels.at(-1);
const text = z.string().trim().max(300);
export const briefSchema = z.strictObject({
  command: z.string().trim().max(3000),
  goal: text,
  audience: text,
  source: text,
  start: text,
  timezone: text,
  time: text,
  cta: text,
  budget: z.int().min(0).max(9999),
  frequency: z.int().min(1).max(7),
  blackouts: text,
  WordPress: z.int().min(0).max(4),
  Facebook: z.int().min(0).max(12),
  Instagram: z.int().min(0).max(12),
  LinkedIn: z.int().min(0).max(12).optional(),
  "Google Business": z.int().min(0).max(12).optional(),
  Threads: z.int().min(0).max(12).optional(),
  Pinterest: z.int().min(0).max(12).optional(),
});
export type Brief = z.infer<typeof briefSchema>;
export const sample =
  "Plan four weeks for Harbor Wash. Use the verified driveway service page. Create one helpful WordPress article, two Facebook posts and two Instagram captions from the same source. Use my photo. Send traffic to /quote. Avoid price claims. Prepare previews and schedule the approved versions for Tuesday and Thursday at 10 am local time. Report quote submissions after seven days.";
export const day = (date: string, n: number) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const slot = z.strictObject({
  channel: z.enum(channels),
  date: z.iso.date(),
  locked: z.boolean(),
});
export const week = z.strictObject({
  goal: text.min(1),
  locked: z.boolean(),
  variation: z.int().nonnegative(),
  items: z.array(slot),
});
export const planSchema = z.strictObject({
  mode: z.literal("draft_only"),
  service: text,
  sourceId: z.uuid(),
  revision: z.int(),
  url: z.string(),
  audit: z.array(z.string()),
  credits: z.int(),
  weeks: z.array(week).length(4),
});
export type Plan = z.infer<typeof planSchema>;
export type Source = {
  id: string;
  value: string;
  revision: number;
  url: string;
  audit: string[];
};
export type Snapshot = {
  brief: Brief;
  plan: Plan | null;
  cancelled: boolean;
  trace: {
    fingerprint: string;
    version: string;
    ms: number;
    tokens: number;
    cost: number;
  };
};
export type Campaign = { id: string; revision: number; snapshot: Snapshot };
export type Library = {
  campaigns: Campaign[];
  sources: Source[];
  ctas: string[];
  audience: string;
  live: boolean;
};
export const action = z.strictObject({
  id: z.uuid().optional(),
  revision: z.int().optional(),
  action: z.enum([
    "save",
    "compile",
    "edit",
    "regenerate",
    "duplicate",
    "cancel",
    "undo",
  ]),
  brief: briefSchema.optional(),
  weeks: z.array(week).length(4).optional(),
  index: z.int().min(0).max(3).optional(),
});
export class Correction extends Error {}
export function parseCommand(command: string) {
  const start = command.match(/\b\d{4}-\d\d-\d\d\b/)?.[0] ?? "";
  const times = [...command.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/gi)];
  const t = times[0];
  if (
    (t && (Number(t[1]) > 12 || Number(t[1]) < 1)) ||
    new Set(command.match(/\b\d{1,2}:\d{2}\b/g)).size > 1
  )
    throw new Correction("Specify one valid local time.");
  const target = command.match(
    /\b(?:post|publish|share)\s+(?:on|to)\s+(google business|[a-z]+)/i,
  )?.[1];
  if (target && !channels.some((c) => c.toLowerCase() === target.toLowerCase()))
    throw new Correction("Unsupported channel. Choose " + channelList + ".");
  if (
    new Set(times.map((m) => m[0])).size > 1 ||
    (/\b(?:midnight|noon)\b/i.test(command) && t)
  )
    throw new Correction("Conflicting times. Specify one local time.");
  if (
    /\b(tiktok|twitter|youtube|snapchat|reddit|mastodon|bluesky|whatsapp|x)\b/i.test(
      command,
    )
  )
    throw new Correction("Choose only " + channelList + ".");
  const time = t
    ? String(
        (Number(t[1]) % 12) + (t[3]?.toLowerCase() === "pm" ? 12 : 0),
      ).padStart(2, "0") +
      ":" +
      (t[2] ?? "00")
    : (command.match(/\b\d\d:\d\d\b/)?.[0] ?? "");
  const count = (name: string) => {
    const match = command.match(
      new RegExp(
        "\\b(?:(one|two|three|four|\\d+)\\s+(?:helpful\\s+)?)?" + name + "\\b",
        "i",
      ),
    );
    if (!match) return 0;
    const n = match[1]?.toLowerCase() ?? "one";
    return /^\d+$/.test(n)
      ? Number(n)
      : ["", "one", "two", "three", "four"].indexOf(n);
  };
  return {
    start,
    time,
    cta: command.match(/(?:^|\s)(\/[\w/-]+)/)?.[1] ?? "",
    WordPress: count("WordPress"),
    Facebook: count("Facebook"),
    Instagram: count("Instagram"),
    LinkedIn: count("LinkedIn"),
    "Google Business": count("Google Business"),
    Threads: count("Threads"),
    Pinterest: count("Pinterest"),
    goal: /quote/i.test(command) ? "Quote requests" : "",
  };
}
