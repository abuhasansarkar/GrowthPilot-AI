import { z } from "zod";
import { month } from "./customer-sources";
import { type Source } from "./leads";
// The money of one month, by the way customers find the business. A request
// keeps what the person said, so cost and result meet in the same line.
export const lines = {
  ads: {
    name: "Paid ads",
    hint: "Google, Facebook, Instagram and other ads",
    source: "ad",
  },
  search: {
    name: "Website and Google profile",
    hint: "Hosting, SEO work, photos for the profile",
    source: "google",
  },
  social: {
    name: "Social media",
    hint: "Photos, videos and help with posts",
    source: "social",
  },
  local: {
    name: "Signs, van and print",
    hint: "Yard signs, lettering, flyers, local events",
    source: "seen",
  },
  referral: {
    name: "Recommendations",
    hint: "Thank-you cards and small gifts",
    source: "friend",
  },
  returning: {
    name: "Past customers",
    hint: "Emails, letters and offers",
    source: "returning",
  },
  people: {
    name: "Agency and freelancers",
    hint: "Fees that serve more than one line",
    source: null,
  },
  tools: {
    name: "Software and tools",
    hint: "Subscriptions, also this one",
    source: null,
  },
  other: { name: "Everything else", hint: "", source: null },
} as const satisfies Record<
  string,
  { name: string; hint: string; source: Source | null }
>;
export type Line = keyof typeof lines;
export const lineKeys = Object.keys(lines) as Line[];
const amount = z.int().min(0).max(999999999999).nullable();
const row = z.strictObject({ planned: amount, spent: amount });
export const budgetContent = z.strictObject({
  lines: z.strictObject(
    Object.fromEntries(lineKeys.map((k) => [k, row])) as Record<
      Line,
      typeof row
    >,
  ),
  note: z.string().trim().max(400),
});
export type BudgetContent = z.infer<typeof budgetContent>;
export const emptyBudget = (): BudgetContent => ({
  lines: Object.fromEntries(
    lineKeys.map((k) => [k, { planned: null, spent: null }]),
  ) as BudgetContent["lines"],
  note: "",
});
export const budgetInput = z.strictObject({
  month,
  revision: z.int().nonnegative(),
  content: budgetContent.refine((c) =>
    Object.values(c.lines).some((l) => l.planned !== null || l.spent !== null),
  ),
});
export const budgetQuery = z.strictObject({ month: month.optional() });
// The owner can plan ahead for a quarter.
export const monthsAhead = 3;
const count = z.int().nonnegative();
const result = { asked: count, won: count, value: count, unpriced: count };
export const budgetView = z.strictObject({
  month,
  today: month,
  revision: count,
  note: z.string(),
  lines: z.array(
    z.strictObject({
      key: z.enum(lineKeys as [Line, ...Line[]]),
      planned: amount,
      spent: amount,
      // The cost comes from the imported ad report.
      imported: z.boolean(),
      ...result,
      perRequest: count.nullable(),
      perJob: count.nullable(),
      advice: z.string(),
    }),
  ),
  // AI assistants, something else and people who did not say.
  elsewhere: z.strictObject(result),
  total: z.strictObject({
    planned: amount,
    spent: amount,
    ...result,
    perRequest: count.nullable(),
    perJob: count.nullable(),
  }),
  // The saved monthly figures of both markets, to compare. Never added.
  figures: z.strictObject({ budget: amount, spend: amount }),
  // The plan of the month before, to start from.
  before: z
    .strictObject(
      Object.fromEntries(lineKeys.map((k) => [k, amount])) as Record<
        Line,
        typeof amount
      >,
    )
    .nullable(),
});
export type BudgetView = z.infer<typeof budgetView>;
export const sum = (list: (number | null)[]) =>
  list.every((n) => n === null)
    ? null
    : list.reduce<number>((n, v) => n + (v ?? 0), 0);
export const per = (cost: number | null, n: number) =>
  cost === null || !n ? null : Math.round(cost / n);
export function lineAdvice(l: {
  source: Source | null;
  spent: number | null;
  asked: number;
  won: number;
  value: number;
  unpriced: number;
}) {
  if (!l.source) return "";
  if (!l.spent)
    return l.asked && l.spent === null
      ? "People came this way. Add what it cost, even when it was nothing."
      : "";
  if (!l.asked)
    return "Nobody named this yet. Ask callers how they found you before you judge it.";
  if (l.won >= 3 && !l.unpriced && l.value < l.spent)
    return "The jobs are worth less than they cost to win. Change the offer or spend less.";
  if (l.won >= 3 && l.value >= l.spent * 3)
    return "The jobs are worth at least three times the cost. Check the margin, then test a small increase.";
  if (l.asked >= 10 && !l.won)
    return "Many asked and nobody bought. Look at price, speed and fit before spending more.";
  if (l.asked < 10 && l.won < 3)
    return "Too little data to judge. Keep the budget unchanged.";
  return "Hold the budget and improve how these requests are answered.";
}
