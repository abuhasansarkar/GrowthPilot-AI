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
// In the words of the screen, where the first channel is called "Website".
export const channelList =
  ["Website", ...channels.slice(1, -1)].join(", ") + " or " + channels.at(-1);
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
  // Weekdays from Sunday 0. Briefs saved before this field use Tuesday and Thursday.
  days: z.array(z.int().min(0).max(6)).min(1).max(7).optional(),
  WordPress: z.int().min(0).max(4),
  Facebook: z.int().min(0).max(12),
  Instagram: z.int().min(0).max(12),
  LinkedIn: z.int().min(0).max(12).optional(),
  "Google Business": z.int().min(0).max(12).optional(),
  Threads: z.int().min(0).max(12).optional(),
  Pinterest: z.int().min(0).max(12).optional(),
});
export type Brief = z.infer<typeof briefSchema>;
export const defaultDays = [2, 4];
export const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
// "not on Friday" is an exclusion, so that part of the sentence is skipped.
function namedDays(command: string) {
  const wanted = command.replace(
    /\b(?:not|except|avoid|never|no)\b[^.;]*/gi,
    "",
  );
  if (/\bweekdays\b/i.test(wanted)) return [1, 2, 3, 4, 5];
  return weekdays.flatMap((name, i) =>
    new RegExp("\\b" + name + "s?\\b", "i").test(wanted) ? [i] : [],
  );
}
export const sample =
  "Plan four weeks for Harbor Wash. Use the verified driveway service page. Create one helpful website article, two Facebook posts and two Instagram captions from the same source. Use my photo. Send traffic to /quote. Avoid price claims. Prepare previews and schedule the approved versions for Tuesday and Thursday at 10 am local time. Report quote submissions after seven days.";
export const day = (date: string, n: number) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
// Also runs on what somebody typed, where day() would throw.
export const within = (from: string, to: string, days: number) =>
  to >= from && Date.parse(to) - Date.parse(from) <= days * 86400000;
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
  marketingAI?: boolean;
  // Folder and tags of the newest draft version, by campaign.
  labels: Record<string, { folder: string; tags: string }>;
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
  // Every screen counts from this day, so it has to be one.
  brief: briefSchema
    .refine((b) => !b.start || !Number.isNaN(Date.parse(b.start)), {
      path: ["start"],
    })
    .optional(),
  weeks: z.array(week).length(4).optional(),
  index: z.int().min(0).max(3).optional(),
});
export class Correction extends Error {}
export function parseCommand(command: string) {
  const written = command.match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
  const start = z.iso.date().safeParse(written).data ?? "";
  // Compare local wall times after normalizing 12-hour, 24-hour and named forms.
  const times = new Set<string>();
  for (const match of command.matchAll(
    /\b(?:(\d{1,2}):(\d{2})(?:\s*(am|pm))?|(\d{1,2})\s*(am|pm)|noon|midnight)\b/gi,
  )) {
    const period = (match[3] ?? match[5])?.toLowerCase();
    let hour = Number(
      match[1] ?? match[4] ?? (match[0].toLowerCase() === "noon" ? 12 : 0),
    );
    const minutes = match[2] ?? "00";
    if (Number(minutes) > 59 || (period ? hour < 1 || hour > 12 : hour > 23))
      throw new Correction("Specify one valid local time.");
    if (period) hour = (hour % 12) + (period === "pm" ? 12 : 0);
    times.add(String(hour).padStart(2, "0") + ":" + minutes);
  }
  if (times.size > 1)
    throw new Correction("Conflicting times. Specify one local time.");
  const time = [...times][0] ?? "";
  // "Post on Monday" names a day, not a channel.
  const target = command.match(
    /\b(?:post|publish|share)\s+(?:on|to)\s+(?:(?:my|our|the)\s+)?(?!weekdays|(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b)(google business|[a-z]+)/i,
  )?.[1];
  if (
    target &&
    !/^(?:(?:web)?site|blog)$/i.test(target) &&
    !channels.some((c) => c.toLowerCase() === target.toLowerCase())
  )
    throw new Correction("Unsupported channel. Choose " + channelList + ".");
  if (
    /\b(tiktok|twitter|youtube|snapchat|reddit|mastodon|bluesky|whatsapp|x)\b/i.test(
      command,
    )
  )
    throw new Correction("Choose only " + channelList + ".");
  const count = (name: string) => {
    const match = command.match(
      new RegExp(
        "\\b(?:(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\d+)\\s+(?:helpful\\s+)?)?" +
          name +
          "\\b",
        "i",
      ),
    );
    if (!match) return 0;
    const n = match[1]?.toLowerCase() ?? "one";
    return /^\d+$/.test(n)
      ? Number(n)
      : [
          "zero",
          "one",
          "two",
          "three",
          "four",
          "five",
          "six",
          "seven",
          "eight",
          "nine",
          "ten",
          "eleven",
          "twelve",
        ].indexOf(n);
  };
  const days = namedDays(command);
  return {
    start,
    time,
    ...(days.length ? { days } : {}),
    cta: command.match(/(?:^|\s)(\/[\w/-]+)/)?.[1] ?? "",
    // The website channel keeps its first name. People also call it a blog.
    WordPress: count("(?:WordPress|(?:website|blog) (?:article|post)s?)"),
    Facebook: count("Facebook"),
    Instagram: count("Instagram"),
    LinkedIn: count("LinkedIn"),
    "Google Business": count("Google Business"),
    Threads: count("Threads"),
    Pinterest: count("Pinterest"),
    goal: /quote/i.test(command) ? "Quote requests" : "",
  };
}
