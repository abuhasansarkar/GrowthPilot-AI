import { z } from "zod";
import { phone } from "./leads";
import { segments, type Segment } from "./outcomes";
const day = z.iso.date().regex(/^20/);
const ref = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/)
  .toUpperCase();
const amount = z.int().positive().max(999999999999);
const label = z.string().trim().min(1).max(100);
export const reasons = [
  "Fit",
  "Price",
  "Timing",
  "Competition",
  "Availability",
  "Quality",
  "Changed mind",
  "Other",
] as const;
const stage = z.enum([
  "New",
  "Qualified",
  "Proposal",
  "Won",
  "Lost",
  "Pending",
  "Ordered",
  "Fulfilled",
  "Cancelled",
  "Returned",
]);
export type Stage = z.infer<typeof stage>;
export const next: Record<Stage, Stage[]> = {
  New: ["Qualified", "Lost"],
  Qualified: ["Proposal", "Lost"],
  Proposal: ["Won", "Lost"],
  Won: [],
  Lost: [],
  Pending: ["Ordered", "Cancelled"],
  Ordered: ["Fulfilled", "Cancelled"],
  Fulfilled: ["Returned"],
  Cancelled: [],
  Returned: [],
};
export const needsReason = (s: Stage) =>
  ["Won", "Lost", "Cancelled", "Returned"].includes(s);
const event = z.strictObject({
  stage,
  day,
  reason: z.enum(reasons).nullable(),
});
export const timeline = z.array(event).min(1);
const market = z.enum(segments);
const profile = z.strictObject({
  name: label,
  decision: z.string().trim().max(180),
  email: z.email().max(254).toLowerCase().nullable(),
  due: day.nullable(),
  blocked: z.boolean(),
});
// Without this field a change keeps the saved number, as in older phone apps.
const contact = profile.extend({ phone: phone.nullable().optional() });
const version = { id: z.uuid(), revision: z.int().positive() };
export const entry = z.strictObject({
  sale: ref,
  ref,
  kind: z.enum(["payment", "refund"]),
  day,
  amount,
  currency: z.literal("USD"),
});
export type Entry = z.infer<typeof entry>;
export const batch = z.array(entry).min(1).max(100);
export const command = z.discriminatedUnion("action", [
  contact.extend({
    action: z.literal("create"),
    id: z.uuid(),
    segment: market,
  }),
  contact.extend({ action: z.literal("edit"), ...version }),
  z.strictObject({ action: z.literal("erase"), ...version }),
  z.strictObject({
    action: z.literal("open"),
    customer: z.uuid(),
    title: label,
    ref,
    day,
    value: amount,
    currency: z.literal("USD"),
    campaign: z.uuid().nullable(),
  }),
  event.extend({ action: z.literal("advance"), ...version }),
  entry.extend({ action: z.literal("record") }),
  z.strictObject({
    action: z.literal("import"),
    rows: batch,
    expires: z.int(),
    signature: z.string().regex(/^[a-f0-9]{64}$/),
  }),
]);
export type Command = z.infer<typeof command>;
export const monthly = z.strictObject({
  sales: z.int().nonnegative(),
  refunds: z.int().nonnegative(),
  customers: z.int().nonnegative(),
  activity: z.boolean(),
});
export type Monthly = z.infer<typeof monthly>;
export const book = z.strictObject({
  customers: z.array(
    profile.extend({
      ...version,
      phone: z.string().nullable(),
      erased: z.boolean(),
      segment: market,
    }),
  ),
  sales: z.array(
    z.strictObject({
      ...version,
      customer: z.uuid(),
      title: label,
      ref,
      value: amount,
      campaign: z.uuid().nullable(),
      history: timeline,
    }),
  ),
  entries: z.array(entry),
  campaigns: z.array(z.strictObject({ id: z.uuid(), title: z.string() })),
});
export type Book = z.infer<typeof book>;
export type Sale = Book["sales"][number];
export const current = (s: Sale) => s.history[s.history.length - 1]!;
export function moveError(
  s: Sale,
  change: z.infer<typeof event>,
  today: string,
  balance: number,
) {
  const last = current(s);
  if (!next[last.stage].includes(change.stage))
    return "Select the next available stage.";
  if (change.day < last.day || change.day > today)
    return "Choose a date between the last stage and today.";
  if (needsReason(change.stage) !== !!change.reason)
    return "Choose a reason for the outcome.";
  if (change.stage === "Cancelled" && balance)
    return "Refund the outstanding payment before cancellation.";
  return null;
}
export function checkEntries(s: Sale, rows: Entry[], today: string) {
  const opened = s.history.find(
    (e) => e.stage === "Won" || e.stage === "Ordered",
  );
  if (!opened)
    return "Record a win or confirm the order before recording money.";
  let net = 0;
  for (const row of [...rows].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      (a.kind === b.kind ? 0 : a.kind === "payment" ? -1 : 1),
  )) {
    if (row.sale !== s.ref || row.day < opened.day || row.day > today)
      return "Use a date from the win or order date through today.";
    net += row.kind === "payment" ? row.amount : -row.amount;
    if (net < 0) return "Refund exceeds payments on that date.";
    if (net > s.value) return "Payments exceed the sale value on that date.";
  }
  return null;
}
export function totals(rows: Entry[]) {
  let sales = 0,
    refunds = 0;
  for (const row of rows)
    if (row.kind === "payment") sales += row.amount;
    else refunds += row.amount;
  if (!Number.isSafeInteger(sales) || !Number.isSafeInteger(refunds))
    throw Error("Total exceeds supported precision.");
  return { sales, refunds, net: sales - refunds };
}
export function summarize(data: Book, segment: Segment, month: string) {
  const customers = data.customers.filter((c) => c.segment === segment);
  const ids = new Set(customers.map((c) => c.id));
  const sales = data.sales.filter((s) => ids.has(s.customer));
  const bySale = new Map(sales.map((s) => [s.ref, s]));
  const first = new Map<string, string>(),
    purchases = new Map<string, Set<string>>(),
    byCampaign = new Map<string, Entry[]>(),
    byCustomer = new Map<string, Entry[]>(),
    monthly: Entry[] = [];
  for (const row of data.entries) {
    const s = bySale.get(row.sale);
    if (!s) continue;
    const id = s.customer;
    if (!byCustomer.has(id)) byCustomer.set(id, []);
    byCustomer.get(id)!.push(row);
    if (row.kind === "payment") {
      if (row.day < (first.get(id) ?? "9999")) first.set(id, row.day);
      if (!purchases.has(id)) purchases.set(id, new Set());
      purchases.get(id)!.add(row.sale);
    }
    if (!row.day.startsWith(month + "-")) continue;
    monthly.push(row);
    const key = s.campaign ?? "";
    if (!byCampaign.has(key)) byCampaign.set(key, []);
    byCampaign.get(key)!.push(row);
  }
  return {
    customers: customers.map((c) => ({
      ...c,
      ...totals(byCustomer.get(c.id) ?? []),
      paid: purchases.get(c.id)?.size ?? 0,
    })),
    sales,
    month: {
      ...totals(monthly),
      customers: [...first.values()].filter((d) => d.startsWith(month + "-"))
        .length,
    },
    campaigns: [...byCampaign].map(([id, rows]) => ({ id, ...totals(rows) })),
  };
}

export const returnDays = 90;
// Groups buyers by the month of their first payment. A second order counts as
// a return when its first payment follows within the window.
export function cohorts(data: Book, segment: Segment, today: string) {
  const people = new Set(
    data.customers.filter((c) => c.segment === segment).map((c) => c.id),
  );
  const buyers = new Map(data.sales.map((s) => [s.ref, s.customer]));
  const orders = new Map<string, Map<string, string>>(),
    paid = new Map<string, number>();
  for (const row of data.entries) {
    const id = buyers.get(row.sale);
    if (!id || !people.has(id)) continue;
    paid.set(
      id,
      (paid.get(id) ?? 0) + (row.kind === "payment" ? row.amount : -row.amount),
    );
    if (row.kind !== "payment") continue;
    if (!orders.has(id)) orders.set(id, new Map());
    const list = orders.get(id)!;
    if (row.day < (list.get(row.sale) ?? "9999")) list.set(row.sale, row.day);
  }
  const groups = new Map<
    string,
    { month: string; buyers: number; returned: number; net: number }
  >();
  for (const [id, list] of orders) {
    const [first, second] = [...list.values()].sort(),
      month = first!.slice(0, 7);
    const group = groups.get(month) ?? {
      month,
      buyers: 0,
      returned: 0,
      net: 0,
    };
    group.buyers++;
    group.net += paid.get(id)!;
    if (
      second &&
      Date.parse(second) - Date.parse(first!) <= returnDays * 86400000
    )
      group.returned++;
    groups.set(month, group);
  }
  return [...groups.values()]
    .sort((a, b) => b.month.localeCompare(a.month))
    .slice(0, 6)
    .map((g) => {
      const [year, month] = g.month.split("-").map(Number) as [number, number];
      // The last buyer of the month still has time to return.
      const settled = Date.UTC(year, month, 0) + returnDays * 86400000;
      return { ...g, open: Date.parse(today) <= settled };
    });
}
