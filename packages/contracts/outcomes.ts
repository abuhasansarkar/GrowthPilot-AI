import { z } from "zod";

export const segments = ["B2B", "B2C"] as const;
export type Segment = (typeof segments)[number];
export const stages = {
  B2B: ["Leads", "Qualified", "Proposals", "Deals won"],
  B2C: ["Visits", "Added to cart", "Checkout", "Purchased"],
};
export const fields = {
  budget: "Spend budget",
  target: "Net sales target",
  spend: "Marketing spend",
  sales: "Gross sales",
  refunds: "Refunds",
  cost: "Direct costs",
  customers: "New customers",
  first: "Entry",
  second: "Qualified",
  third: "Offered",
  last: "Converted",
} as const;
export type Field = keyof typeof fields;
export const funnel = ["first", "second", "third", "last"] as const;
export const moneyFields: Field[] = [
  "budget",
  "target",
  "spend",
  "sales",
  "refunds",
  "cost",
];
const amount = z.int().min(0).max(999999999999).nullable();
const count = z.int().min(0).max(999999999).nullable();
export const figures = z
  .strictObject({
    budget: amount,
    target: amount,
    spend: amount,
    sales: amount,
    refunds: amount,
    cost: amount,
    customers: count,
    first: count,
    second: count,
    third: count,
    last: count,
  })
  .superRefine((v, ctx) => {
    let before: number | null = null;
    for (const k of funnel) {
      const n = v[k];
      if (n === null) continue;
      if (before !== null && n > before)
        ctx.addIssue({
          code: "custom",
          path: [k],
          message: "Cannot exceed the previous recorded stage.",
        });
      before = n;
    }
  });
export type Figures = z.infer<typeof figures>;
export const empty = (): Figures => ({
  budget: null,
  target: null,
  spend: null,
  sales: null,
  refunds: null,
  cost: null,
  customers: null,
  first: null,
  second: null,
  third: null,
  last: null,
});
export const period = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/);
export const scope = z.strictObject({
  month: period,
  segment: z.enum(segments),
});
export const write = scope.extend({
  revision: z.int().nonnegative(),
  figures: figures.refine((v) => Object.values(v).some((n) => n !== null)),
});
export const record = scope.extend({
  revision: z.int().positive(),
  figures,
  updated: z.iso.datetime(),
});
export const report = z.strictObject({
  current: record.nullable(),
  previous: record.nullable(),
});
export type Report = z.infer<typeof report>;
export function previous(month: string) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}
export function readNumber(raw: string, money: boolean) {
  const input = raw.trim();
  if (!input) return null;
  if (!(money ? /^\d{1,10}(?:\.\d{1,2})?$/ : /^\d{1,9}$/).test(input))
    return NaN;
  const [whole, fraction = ""] = input.split(".");
  return money
    ? Number(whole) * 100 + Number(fraction.padEnd(2, "0"))
    : Number(whole);
}
const minus = (a: number | null, b: number | null) =>
  a === null || b === null ? null : a - b;
const ratio = (a: number | null, b: number | null) =>
  a === null || !b ? null : a / b;
export function summary(v: Figures, prior?: Figures) {
  const net = minus(v.sales, v.refunds);
  const contribution = minus(minus(net, v.cost), v.spend);
  const balance = minus(v.budget, v.spend);
  const gap = minus(v.target, net);
  const delta = prior ? minus(net, minus(prior.sales, prior.refunds)) : null;
  const conversion = ratio(v.last, v.first);
  const acquisition = ratio(v.spend, v.customers);
  return { net, contribution, balance, gap, delta, conversion, acquisition };
}
export function guidance(v: Figures, segment: Segment) {
  const { balance, contribution, gap } = summary(v);
  if (balance !== null && balance < 0)
    return "Spend is over budget. Check commitments before approving additional spend.";
  if (contribution !== null && contribution < 0)
    return "Contribution is negative. Check refunds, direct costs and marketing spend before expanding.";
  if (v.spend && v.customers === 0)
    return "Spend was recorded without new customers. Check acquisition records and the sales cycle.";
  if (gap !== null && gap > 0 && v.third && v.last === 0)
    return segment === "B2B"
      ? "No proposals have closed. Review open proposals with sales."
      : "No checkout sessions converted. Review payment and shipping friction.";
  if (contribution === null)
    return "Add sales, refunds, direct costs and spend to see contribution. Enter zero only for confirmed zeroes.";
  if (gap === null) return "Set a net sales target to measure progress.";
  return gap > 0
    ? "Sales are below target. Review movement between stages before changing the budget."
    : "Sales are at or above target. Check costs before scaling.";
}
