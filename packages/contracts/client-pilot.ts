import { z } from "zod";
export const checks = [
  "Agree on a fictional brief and an owner",
  "Verify reviewer access and workspace separation",
  "Rehearse changes, approval and revoking access",
  "Check the calendar and test conversion tracking",
  "Test the stop procedure and support contact",
];
const minutes = z.number().finite().min(0).max(10080).nullable();
const person = z.strictObject({
  active: z.boolean(),
  first: minutes,
  posts: z.int().min(0).max(1000).nullable(),
  renew: z.enum(["unknown", "yes", "no"]),
  reviews: z.array(minutes).length(4),
  feedback: z.string().trim().max(400),
});
const fields = {
  checks: z.array(z.boolean()).length(checks.length),
  blocker: z.string().trim().max(300),
  people: z.array(person).length(5),
};
export const phase = z.enum(["preparing", "running", "paused", "closed"]);
export const pilot = z.strictObject({
  ...fields,
  state: phase,
  started: z.iso.datetime().nullable(),
  ended: z.iso.datetime().nullable(),
});
export const command = z.strictObject({
  ...fields,
  revision: z.int().nonnegative(),
  action: z.enum(["save", "start", "pause", "resume", "close"]),
});
export type Pilot = z.infer<typeof pilot>;
export type Action = z.infer<typeof command>["action"];
export type View = { revision: number; pilot: Pilot };
export const initial = (): Pilot => ({
  state: "preparing",
  started: null,
  ended: null,
  checks: checks.map(() => false),
  blocker: "",
  people: Array.from({ length: 5 }, () => ({
    active: false,
    first: null,
    posts: null,
    renew: "unknown",
    reviews: [null, null, null, null],
    feedback: "",
  })),
});
export function advance(
  prev: Pilot,
  raw: z.infer<typeof command>,
  now = new Date(),
): Pilot | null {
  const { action, people, blocker, checks } = raw;
  if (prev.state === "closed") return null;
  if (
    prev.state !== "running" &&
    people.some((person, i) => {
      const old = prev.people[i]!;
      return (
        old.active !== person.active ||
        old.first !== person.first ||
        old.posts !== person.posts ||
        old.renew !== person.renew ||
        old.feedback !== person.feedback ||
        old.reviews.some((n, j) => n !== person.reviews[j])
      );
    })
  )
    return null;
  const ready = checks.every(Boolean) && !blocker;
  const next = { ...prev, people, blocker, checks };
  if (action === "start" && prev.state === "preparing" && ready)
    return { ...next, state: "running", started: now.toISOString() };
  if (action === "pause" && prev.state === "running")
    return { ...next, state: "paused" };
  if (action === "resume" && prev.state === "paused" && ready)
    return { ...next, state: "running" };
  if (action === "close" && prev.started)
    return { ...next, state: "closed", ended: now.toISOString() };
  if (action === "save")
    return !ready && prev.state === "running"
      ? { ...next, state: "paused" }
      : next;
  return null;
}
export function score(p: Pilot, now = Date.now()) {
  const active = p.people.filter((a) => a.active);
  const reviews = active
    .flatMap((a) => a.reviews)
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b);
  const mid = Math.floor(reviews.length / 2);
  const median = !reviews.length
    ? null
    : reviews.length % 2
      ? reviews[mid]!
      : (reviews[mid - 1]! + reviews[mid]!) / 2;
  const days = p.started
    ? Math.max(
        0,
        Math.floor(
          ((p.ended ? Date.parse(p.ended) : now) - Date.parse(p.started)) /
            86400000,
        ),
      )
    : 0;
  const repeat = active.filter((a) => a.posts !== null && a.posts >= 2).length;
  const renew = active.filter((a) => a.renew === "yes").length;
  const complete =
    active.length === 5 &&
    active.every(
      (a) =>
        a.posts !== null &&
        a.renew !== "unknown" &&
        a.reviews.some((n) => n !== null),
    );
  const result =
    p.state === "paused" || p.blocker || !p.checks.every(Boolean)
      ? "On hold"
      : days < 30
        ? "30-day review pending"
        : !complete
          ? "Missing outcomes"
          : repeat >= 3 && renew >= 2 && median !== null && median < 15
            ? "Demo targets met"
            : "Demo targets missed";
  return {
    days,
    active: active.length,
    repeat,
    renew,
    median,
    reviews: reviews.length,
    quick: active.filter((a) => a.first !== null && a.first <= 15).length,
    result,
  };
}
