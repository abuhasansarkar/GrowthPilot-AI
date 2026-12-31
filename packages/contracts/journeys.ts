import { z } from "zod";
import { wall, instants } from "./calendar";
import { current, totals, type Book } from "./sales";
export const triggers = [
  "lead",
  "proposal",
  "welcome",
  "reorder",
  "reactivate",
] as const;
export type Trigger = (typeof triggers)[number];
export const recipes = {
  lead: {
    title: "Lead routing",
    event: "New opportunity",
    days: 0,
    task: "Review the lead and identify the decision maker.",
  },
  proposal: {
    title: "Proposal reminder",
    event: "Proposal still open",
    days: 3,
    task: "Review the proposal and prepare the next step.",
  },
  welcome: {
    title: "Customer onboarding",
    event: "First paid order",
    days: 0,
    task: "Prepare a welcome note with product care tips.",
  },
  reorder: {
    title: "Repeat purchase",
    event: "Latest paid order",
    days: 30,
    task: "Review the last purchase and prepare a reorder suggestion.",
  },
  reactivate: {
    title: "Reactivation",
    event: "No newer purchase",
    days: 90,
    task: "Check purchase history and prepare a return offer.",
  },
} as const;
export const isBusiness = (t: Trigger) => t === "lead" || t === "proposal";
const instruction = z.string().trim().min(1).max(380);
export const design = z
  .strictObject({
    name: z.string().trim().min(1).max(72),
    trigger: z.enum(triggers),
    minimum: z.int().min(0).max(999999999999),
    audience: z.enum(["any", "first", "repeat"]),
    days: z.int().min(0).max(365),
    assignee: z.uuid(),
    approval: z.boolean(),
    task: instruction,
    branches: z
      .array(
        z.strictObject({
          atLeast: z.int().positive().max(999999999999),
          task: instruction,
        }),
      )
      .max(3)
      .optional(),
  })
  .refine(
    (d) =>
      !isBusiness(d.trigger)
        ? d.approval && !(d.trigger === "welcome" && d.audience === "repeat")
        : d.audience === "any",
    { message: "Review the buyer filter and approval policy." },
  )
  .refine(
    (d) => {
      const list = d.branches ?? [];
      return (
        list.every((b, i) => b.atLeast > (list[i - 1]?.atLeast ?? d.minimum)) &&
        new Set([d.task, ...list.map((b) => b.task)]).size === list.length + 1
      );
    },
    {
      message:
        "Use increasing amounts above the minimum and distinct instructions.",
    },
  );
export type Design = z.infer<typeof design>;
export function preset(trigger: Trigger, assignee: string): Design {
  const r = recipes[trigger];
  return {
    name: r.title,
    trigger,
    assignee,
    minimum: 0,
    audience: "any",
    days: r.days,
    approval: true,
    task: r.task,
  };
}
export const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("preview"), id: z.uuid(), design }),
  z.strictObject({
    action: z.literal("save"),
    id: z.uuid(),
    revision: z.int().nonnegative(),
    design,
  }),
  z.strictObject({
    action: z.enum(["enable", "pause"]),
    id: z.uuid(),
    revision: z.int().positive(),
  }),
  z.strictObject({
    action: z.enum(["approve", "cancel", "complete"]),
    id: z.uuid(),
    revision: z.int().positive(),
  }),
  z.strictObject({ action: z.literal("retry") }),
]);
export const states = [
  "waiting",
  "review",
  "assigned",
  "done",
  "cancelled",
] as const;
export type State = (typeof states)[number];
const run = z.strictObject({
  id: z.uuid(),
  revision: z.int(),
  flow: z.uuid(),
  ref: z.string(),
  customer: z.string(),
  trigger: z.enum(triggers),
  due: z.iso.datetime(),
  state: z.enum(states),
  note: z.string(),
  assignee: z.uuid(),
  task: z.string(),
});
export const journeyBoard = z.strictObject({
  timezone: z.string(),
  team: z.array(
    z.strictObject({ id: z.uuid(), label: z.string(), owner: z.boolean() }),
  ),
  flows: z.array(
    z.strictObject({
      id: z.uuid(),
      revision: z.int(),
      active: z.boolean(),
      design,
    }),
  ),
  runs: z.array(run),
  next: z.iso.datetime().nullable(),
});
export type Overview = z.infer<typeof journeyBoard>;
export type Flow = Overview["flows"][number];
const candidate = z.strictObject({
  customer: z.uuid(),
  sale: z.uuid(),
  ref: z.string(),
  day: z.string(),
  reason: z.string(),
  due: z.number(),
  branch: z.int().min(0).max(3),
  task: instruction,
});
export type Candidate = z.infer<typeof candidate>;
export const journeyPreview = z.strictObject({
  rows: z.array(candidate.extend({ name: z.string() })),
  eligible: z.int(),
  waiting: z.int(),
  excluded: z.int(),
});
export type Preview = z.infer<typeof journeyPreview>;
export const assignedTasks = z.array(
  run.pick({ id: true, task: true, revision: true, due: true, trigger: true }),
);
export function dueTime(day: string, days: number, zone: string) {
  const date = new Date(Date.parse(day + "T00:00:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);
  return (
    instants(date + "T09:00", zone)[0] ?? instants(date + "T10:00", zone)[0]!
  );
}
export function quietUntil(now: number, zone: string) {
  const local = wall(now, zone),
    h = Number(local.slice(11, 13));
  return h < 9 || h >= 18
    ? dueTime(local.slice(0, 10), h >= 18 ? 1 : 0, zone)
    : now;
}

// Customer tasks stay internal. Never treat a purchase as email consent.
export function retentionWindow(
  now: number,
  timezone: string,
  previous: number | null,
) {
  return windowFor(timezone, now)(now, previous ?? undefined);
}
export function windowFor(zone: string, now: number) {
  const windows = new Map<number, number>();
  return (due: number, previous?: number) => {
    const earliest = Math.max(now, due, (previous ?? -Infinity) + 7 * 86400000);
    if (!windows.has(earliest))
      windows.set(earliest, quietUntil(earliest, zone));
    return windows.get(earliest)!;
  };
}
export function previewRows(
  data: Book,
  d: Design,
  zone: string,
  now: number,
  used: Set<string>,
  recent: Map<string, number>,
): Preview {
  const release = windowFor(zone, now);
  const names = new Map(data.customers.map((c) => [c.id, c.name]));
  const rows = candidates(data, d, zone).map((c) => ({
    ...c,
    name: names.get(c.customer)!,
    reason: c.reason || (used.has(c.sale) ? "Already enrolled" : ""),
    due: isBusiness(d.trigger) ? c.due : release(c.due, recent.get(c.customer)),
  }));
  const eligible = rows.filter((r) => !r.reason);
  return {
    rows,
    eligible: eligible.length,
    waiting: eligible.filter((r) => r.due > now).length,
    excluded: rows.length - eligible.length,
  };
}
export function candidates(
  data: Pick<Book, "sales" | "customers" | "entries">,
  d: Design,
  zone: string,
) {
  const result: Candidate[] = [];
  // All matches in this invocation share a zone and a delay.
  const dates = new Map<string, number>();
  const scheduled = (day: string) => {
    if (!dates.has(day)) dates.set(day, dueTime(day, d.days, zone));
    return dates.get(day)!;
  };
  const business = isBusiness(d.trigger);
  const byCustomer = new Map<string, Book["sales"]>(),
    bySale = new Map<string, Book["entries"]>();
  for (const s of data.sales) {
    if (!byCustomer.has(s.customer)) byCustomer.set(s.customer, []);
    byCustomer.get(s.customer)!.push(s);
  }
  for (const e of data.entries) {
    if (!bySale.has(e.sale)) bySale.set(e.sale, []);
    bySale.get(e.sale)!.push(e);
  }
  for (const c of data.customers) {
    if (c.erased || c.segment !== (business ? "B2B" : "B2C")) continue;
    const history = byCustomer.get(c.id) ?? [];
    // Returned purchases still count toward acquisition history, but cannot trigger a new task.
    const purchases = business
      ? 0
      : history.filter((s) =>
          bySale.get(s.ref)?.some((e) => e.kind === "payment"),
        ).length;
    const valid = history
      .flatMap((s) => {
        const last = current(s);
        if (business)
          return last.stage === (d.trigger === "lead" ? "New" : "Proposal")
            ? [{ s, day: last.day, value: s.value }]
            : [];
        if (!["Ordered", "Fulfilled"].includes(last.stage)) return [];
        const entries = bySale.get(s.ref) ?? [],
          value = totals(entries).net;
        const day = entries
          .filter((e) => e.kind === "payment")
          .map((e) => e.day)
          .sort()[0];
        return day && value > 0 ? [{ s, day, value }] : [];
      })
      .sort(
        (a, b) => b.day.localeCompare(a.day) || a.s.ref.localeCompare(b.s.ref),
      );
    for (const { s, day, value } of business ? valid : valid.slice(0, 1)) {
      const reason = c.blocked
        ? "Do not contact"
        : value < d.minimum
          ? "Below minimum"
          : (d.trigger === "welcome" || d.audience === "first") &&
              purchases !== 1
            ? "Existing buyer"
            : d.audience === "repeat" && purchases < 2
              ? "First purchase"
              : "";
      // Match at most one instruction, after checking the common eligibility rules.
      const branches = d.branches ?? [];
      const branch = branches.filter((b) => value >= b.atLeast).length;
      result.push({
        branch,
        task: branches[branch - 1]?.task ?? d.task,
        customer: c.id,
        sale: s.id,
        ref: s.ref,
        day,
        reason,
        due: scheduled(day),
      });
    }
  }
  return result;
}
