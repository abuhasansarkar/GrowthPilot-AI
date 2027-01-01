import { z } from "zod";
import { unresolved, type Entry } from "./review";
// Posts that wait for a decision. Somebody is reminded, and after some days a
// second person can take over.
export const waitingRules = z.strictObject({
  // Days without a decision. Null turns the reminder off.
  remind: z.int().min(1).max(14).nullable(),
  backup: z.uuid().nullable(),
  handover: z.int().min(1).max(30),
});
export type WaitingRules = z.infer<typeof waitingRules>;
export const firstRules: WaitingRules = {
  remind: 2,
  backup: null,
  handover: 4,
};
// The reminder has to come first, or the first person never hears about it.
export const rulesProblem = (r: WaitingRules) =>
  r.backup && r.remind && r.handover <= r.remind
    ? "Hand over later than the reminder."
    : "";
export const handOver = z.strictObject({
  id: z.uuid(),
  version: z.int(),
  reviewer: z.uuid(),
});
export type OpenPost = {
  id: string;
  reviewer: string;
  history: Entry[];
  reminded: number | null;
  escalated: number | null;
};
const dayMs = 86400000;
// What is due now. Every sign of life starts the wait again, and a post with an
// open comment waits for the team, not for the person who decides.
export function chase(
  posts: OpenPost[],
  rules: WaitingRules,
  owner: string,
  now: number,
) {
  const remind: OpenPost[] = [],
    give: OpenPost[] = [],
    tell: OpenPost[] = [];
  for (const p of posts) {
    const since = Math.max(0, ...p.history.map((e) => Date.parse(e.at) || 0));
    if (!since || unresolved(p.history).length) continue;
    const waited = now - since,
      reminded = p.reminded !== null && p.reminded >= since,
      escalated = p.escalated !== null && p.escalated >= since;
    if (
      rules.backup &&
      p.reviewer !== rules.backup &&
      waited >= rules.handover * dayMs
    )
      give.push(p);
    else if (rules.remind && !reminded && waited >= rules.remind * dayMs)
      remind.push(p);
    else if (
      rules.remind &&
      reminded &&
      !escalated &&
      p.reviewer !== owner &&
      (!rules.backup || p.reviewer === rules.backup) &&
      waited >= 2 * rules.remind * dayMs
    )
      tell.push(p);
  }
  return { remind, give, tell };
}
// The lock screen shows this line. One post has a name, several have a number.
export const waitingTitle = (titles: string[]) =>
  titles.length === 1 ? titles[0]! : titles.length + " posts";
