import { z } from "zod";
import { month as monthShape, shift } from "./customer-sources";
import { source } from "./leads";
import { day } from "./planner";
import { goalView, verdicts, type Verdict } from "./strategy";
// Three months on one page: what the records say and what the owner changes.
export const quarter = z.string().regex(/^20\d{2}-Q[1-4]$/);
export const quarterOf = (date: string) =>
  date.slice(0, 5) + "Q" + Math.ceil(Number(date.slice(5, 7)) / 3);
export const monthsOf = (q: string) => {
  const first =
    q.slice(0, 5) + String(Number(q.slice(6)) * 3 - 2).padStart(2, "0");
  return [first, shift(first, 1), shift(first, 2)];
};
export const moveQuarter = (q: string, by: number) =>
  quarterOf(shift(monthsOf(q)[0]!, by * 3));
export const spanOf = (q: string) => {
  const [first] = monthsOf(q);
  return { from: first + "-01", to: day(shift(first!, 3) + "-01", -1) };
};
export const quarterName = (q: string) =>
  "Q" + q.slice(6) + " " + q.slice(0, 4);
const answer = z.string().trim().max(600);
export const reviewContent = z.strictObject({
  keep: answer,
  stop: answer,
  start: answer,
});
export type ReviewContent = z.infer<typeof reviewContent>;
export const reviewInput = z.strictObject({
  quarter,
  revision: z.int().nonnegative(),
  content: reviewContent.refine((c) => Object.values(c).some((v) => v)),
});
export const reviewQuery = z.strictObject({ quarter: quarter.optional() });
const count = z.int().nonnegative(),
  money = z.int().nullable();
const numbers = {
  net: money,
  spend: money,
  customers: count.nullable(),
  asked: count,
  won: count,
  published: count,
};
const total = z.strictObject(numbers);
export type Total = z.infer<typeof total>;
export const outcomes = ["worked", "mixed", "failed"] as const;
export const quarterView = z.strictObject({
  quarter,
  // The quarter that has not ended counts up to today.
  current: z.boolean(),
  // The first quarter with a record. Null before the first one.
  first: quarter.nullable(),
  months: z.array(total.extend({ month: monthShape })),
  total,
  before: total,
  sources: z.array(
    z.strictObject({
      source: source.nullable(),
      asked: count,
      won: count,
      value: count,
    }),
  ),
  goals: z.array(goalView.extend({ closed: z.boolean() })),
  decisions: z.strictObject({
    accepted: count,
    dismissed: count,
    // Accepted, and nobody has recorded the result yet.
    open: count,
    results: z.array(
      z.strictObject({
        title: z.string(),
        outcome: z.enum(outcomes),
        note: z.string(),
      }),
    ),
  }),
  tests: z.array(
    z.strictObject({
      name: z.string(),
      verdict: z.enum(Object.keys(verdicts) as [Verdict]),
      note: z.string(),
    }),
  ),
  // Questions that the numbers raise. They hold no answer.
  questions: z.array(z.string()),
  revision: count,
  content: reviewContent.nullable(),
});
export type QuarterView = z.infer<typeof quarterView>;
export function ask(
  v: Pick<QuarterView, "total" | "before" | "sources" | "goals" | "decisions">,
) {
  const list: string[] = [];
  const { total: t, before: b } = v;
  if (t.net !== null && b.net !== null && t.net < b.net)
    list.push("Net sales are below the quarter before. What changed?");
  if (t.spend && b.spend && t.net !== null && b.net !== null)
    if (t.net * b.spend < b.net * t.spend * 0.8)
      list.push(
        "Each marketing dollar brought over a fifth less sales than before. Which cost can go?",
      );
  if (t.asked >= 10 && t.won * 4 < t.asked)
    list.push(
      "Fewer than one in four requests became a job. Is it price, speed or the wrong people?",
    );
  const best = v.sources.find((s) => s.source && s.won);
  const named = v.sources.reduce((n, s) => n + (s.source ? s.asked : 0), 0);
  if (best && named >= 10 && best.asked * 3 > named * 2)
    list.push(
      "Most people found you in one way. What happens when it stops working?",
    );
  if (v.goals.some((g) => g.state === "missed"))
    list.push(
      "A goal was missed. Was the number wrong, or the work behind it?",
    );
  if (v.decisions.open)
    list.push("Some accepted decisions have no result. Did they work?");
  if (!list.length && t.net === null && !t.asked)
    list.push("There are few records here. What should be written down first?");
  return list.slice(0, 4);
}
