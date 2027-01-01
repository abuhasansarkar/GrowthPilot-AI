import { z } from "zod";
import { brand, role, type Detail, type Summary } from "./access";
import { preferences, type Inbox } from "./agency";
import { plans, type Allowance, type Plan } from "./billing";
import { metrics, reportPlan, type ReportView } from "./reports";
import {
  stages,
  type Activity,
  type Found,
  type Idea,
  type Overview,
} from "./tools";
// What the shared workspace routes return. Each shape must fit the type that
// the web app already uses, and tests/office.test.ts parses real answers.
const text = z.string(),
  id = z.uuid(),
  date = z.iso.datetime(),
  count = z.int().nonnegative(),
  obj = z.strictObject,
  seat = z.enum(["owner", ...role.options]);
export const created = obj({ id });
export const done = obj({ ok: z.literal(true) });
export const workspaceList = z.array(
  obj({ id, name: text, role: seat }),
) satisfies z.ZodType<Summary[]>;
export const workspaceDetail = obj({
  ...brand.shape,
  // Older rows and demo seeds can hold no value here.
  city: text.nullable(),
  service: text.nullable(),
  cta: text.nullable(),
  id,
  role: seat,
  revision: z.int().positive(),
  members: z.array(obj({ id, email: text, role: seat, mfa: z.boolean() })),
  invitations: z.array(obj({ id, email: text, role: seat, expiresAt: date })),
}) satisfies z.ZodType<
  Omit<Detail, "city" | "service" | "cta"> & {
    [K in "city" | "service" | "cta"]: Detail[K] | null;
  }
>;
export const allowance = obj({
  next: z.enum(["trial", "plan", "none"]),
  workspace: obj({ id, name: text }).nullable(),
  message: text,
}) satisfies z.ZodType<Allowance>;
export const overview = obj({
  plan: obj({
    name: z.enum(Object.keys(plans) as [Plan]),
    status: z.enum(["trial", "active", "grace", "cancelled", "refunded"]),
    ends: date,
    days: count,
    readonly: z.boolean(),
    unstarted: z.boolean(),
    renews: z.boolean().nullable(),
  }),
  credits: obj({ used: z.number(), limit: z.number(), plan: text }).nullable(),
  leads: count.nullable(),
  awaiting: count,
  waiting: count.nullable(),
  last: obj({ id, title: text, channel: text, at: text }).nullable(),
  issues: z.array(obj({ text, href: text })),
  channels: z.array(
    obj({
      name: text,
      state: z.enum(["connected", "reconnect", "off"]),
      demo: z.boolean(),
    }),
  ),
  runs: z.array(obj({ id: text, text, state: text, at: text })),
}) satisfies z.ZodType<Overview>;
export const found = z.array(
  obj({
    kind: z.enum(["campaign", "post", "idea"]),
    id: text,
    title: text,
    note: text,
  }),
) satisfies z.ZodType<Found[]>;
export const activity = obj({
  items: z.array(obj({ id, action: text, by: text, at: date })),
  nextCursor: id.nullable(),
}) satisfies z.ZodType<Activity>;
export const ideas = z.array(
  obj({
    id,
    title: text,
    note: text,
    tags: z.array(text),
    stage: z.enum(stages),
    source: text.nullable(),
    by: text,
    revision: z.int().positive(),
    updated_at: date,
  }),
) satisfies z.ZodType<Idea[]>;
export const notices = obj({
  role: text,
  unread: count,
  items: z.array(
    obj({
      id,
      kind: text,
      title: text,
      at: date,
      read: z.boolean(),
      review: id.nullable(),
    }),
  ),
  nextCursor: id.nullable(),
  preferences,
}) satisfies z.ZodType<Inbox>;
const digest = obj({ from: text, to: text, timezone: text, counts: metrics });
export const weeklyReports = obj({
  plan: reportPlan,
  timezone: text,
  next: text.nullable(),
  issue: text.nullable(),
  preview: digest,
  history: z.array(digest),
}) satisfies z.ZodType<ReportView>;
