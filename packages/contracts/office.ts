import { z } from "zod";
import { day } from "./planner";
import { segments } from "./outcomes";
const date = z.iso.date().regex(/^20/);
const known = z.int().positive(),
  count = z.int().nonnegative();
export const taskStatus = z.strictObject({
  action: z.enum(["finish", "reopen"]),
  id: z.uuid(),
  revision: known,
});
export const taskCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create"),
    id: z.uuid(),
    title: z.string().trim().min(1).max(160),
    note: z.string().trim().max(1000),
    assignee: z.uuid(),
    due: date,
  }),
  z.strictObject({
    action: z.literal("move"),
    id: z.uuid(),
    revision: known,
    due: date,
    assignee: z.uuid(),
  }),
  taskStatus,
]);
export type TaskCommand = z.infer<typeof taskCommand>;
export const task = z.strictObject({
  id: z.uuid(),
  revision: known,
  title: z.string(),
  note: z.string(),
  assignee: z.uuid(),
  due: z.string(),
  decided: z.boolean(),
  done: z.string().nullable(),
});
export type Task = z.infer<typeof task>;
export const taskReceipt = task.pick({ id: true, revision: true, done: true });
export const taskPage = z.strictObject({
  today: z.iso.date(),
  items: z
    .array(
      task.pick({
        id: true,
        revision: true,
        title: true,
        assignee: true,
        due: true,
      }),
    )
    .max(50),
  nextCursor: z.string().nullable(),
});
export type TaskPage = z.infer<typeof taskPage>;
export const taskBoard = z.strictObject({
  today: z.string(),
  owner: z.boolean(),
  me: z.uuid(),
  team: z.array(
    z.strictObject({ id: z.uuid(), label: z.string(), owner: z.boolean() }),
  ),
  open: z.array(task),
  done: z.array(task),
});
export type TaskBoard = z.infer<typeof taskBoard>;

export const reportBrand = z.strictObject({
  name: z.string().trim().min(1).max(80),
  accent: z.string().regex(/^#[0-9a-f]{6}$/),
  contact: z.string().trim().max(160),
});
export type ReportBrand = z.infer<typeof reportBrand>;
export const defaultAccent = "#0f6357";
// White text sits on the accent, so it needs a contrast of at least 4.5.
export function readable(accent: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(accent.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05) >= 4.5;
}
export const shareDays = 30;
export const reportCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("brand"),
    revision: z.int().nonnegative(),
    brand: reportBrand.refine((b) => readable(b.accent), {
      message: "Choose a darker accent color.",
    }),
  }),
  z.strictObject({
    action: z.literal("create"),
    title: z.string().trim().min(1).max(120),
    from: date,
    to: date,
    note: z.string().trim().max(2000),
    sales: z.boolean(),
  }),
  z.strictObject({
    action: z.enum(["publish", "withdraw"]),
    id: z.uuid(),
    revision: known,
  }),
  z.strictObject({
    action: z.literal("share"),
    id: z.uuid(),
    days: z.int().min(1).max(shareDays),
  }),
]);
export type ReportCommand = z.infer<typeof reportCommand>;
export const revokeShare = z.strictObject({ id: z.uuid() });
export const validRange = (from: string, to: string) =>
  to >= from && to <= day(from, 184);
// Costs, margins, credits and customer names have no field here, so a report cannot leak them.
export const reportContent = z.strictObject({
  title: z.string(),
  business: z.string(),
  from: z.string(),
  to: z.string(),
  created: z.string(),
  note: z.string(),
  brand: reportBrand,
  simulated: z.boolean(),
  posts: z.array(
    z.strictObject({
      title: z.string(),
      channel: z.string(),
      day: z.string(),
      visits: count,
      leads: count,
    }),
  ),
  visits: count.nullable(),
  leads: count.nullable(),
  unknown: count.nullable(),
  search: z
    .strictObject({ clicks: count, impressions: count, through: z.string() })
    .nullable(),
  sales: z
    .array(z.strictObject({ market: z.enum(segments), net: z.int() }))
    .nullable(),
});
export type ReportContent = z.infer<typeof reportContent>;
const share = z.strictObject({
  id: z.uuid(),
  expires: z.string(),
  revoked: z.boolean(),
  views: count,
  last: z.string().nullable(),
});
export const clientReport = z.strictObject({
  id: z.uuid(),
  revision: known,
  state: z.enum(["draft", "published", "withdrawn"]),
  content: reportContent,
  logo: z.string().nullable(),
  shares: z.array(share),
});
export type ClientReport = z.infer<typeof clientReport>;
export const reportDesk = z.strictObject({
  owner: z.boolean(),
  today: z.string(),
  brand: reportBrand.extend({
    revision: z.int().nonnegative(),
    logo: z.string().nullable(),
  }),
  reports: z.array(clientReport),
  // The full address is shown once, straight after it is created.
  link: z.string().nullable(),
});
export type ReportDesk = z.infer<typeof reportDesk>;
export const sharedLink = z.strictObject({
  workspace: z.uuid(),
  id: z.uuid(),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
export const sharedReport = z.strictObject({
  content: reportContent,
  logo: z.string().nullable(),
  expires: z.string(),
});
export type SharedReport = z.infer<typeof sharedReport>;

export const portfolio = z.strictObject({
  clients: z.array(
    z.strictObject({
      id: z.uuid(),
      name: z.string(),
      month: z.string(),
      waiting: count,
      overdue: count,
      upcoming: count,
      visits: count.nullable(),
      leads: count.nullable(),
      net: z.int().nullable(),
      spend: z.int().nullable(),
      goals: z.strictObject({
        good: count,
        behind: count,
        missed: count,
      }),
      risks: z.array(z.string()),
      report: z.string().nullable(),
    }),
  ),
  more: count,
});
export type Portfolio = z.infer<typeof portfolio>;
