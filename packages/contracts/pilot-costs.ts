import { z } from "zod";
const cents = z.int().min(0).max(1000000000).nullable();
const interview = z
  .strictObject({
    workflow: z.enum(["manual", "scheduled", "mixed", "none", "other"]),
    minutes: z.int().min(0).max(44640),
    bottleneck: z.enum([
      "brief",
      "draft",
      "review",
      "assets",
      "publishing",
      "measurement",
      "none",
      "other",
    ]),
  })
  .nullable();
const group = z.array(interview).length(5);
const schema = z.strictObject({
  agencies: group,
  localBusinesses: group,
  acceptedCampaigns: z.int().min(0).max(100000).nullable(),
  realizedRevenueCents: cents,
  directCents: z.strictObject({
    model: cents,
    humanQA: cents,
    retries: cents,
    provider: cents,
    storage: cents,
    payment: cents,
    support: cents,
  }),
});
export function reviewPilot(raw: unknown) {
  const data = schema.parse(raw);
  const costs = Object.values(data.directCents);
  const total = costs.every((n): n is number => n !== null)
    ? costs.reduce((s, n) => s + n, 0)
    : null;
  const revenue = data.realizedRevenueCents;
  const summarize = (rows: typeof data.agencies) => {
    const done = rows.filter((r) => r !== null);
    return {
      completed: done.length,
      minutes: done.length ? done.reduce((s, r) => s + r.minutes, 0) : null,
      bottlenecks: done.reduce<Record<string, number>>((acc, r) => {
        acc[r.bottleneck] = (acc[r.bottleneck] ?? 0) + 1;
        return acc;
      }, {}),
    };
  };
  return {
    mode: "Rehearsal only",
    agencies: summarize(data.agencies),
    localBusinesses: summarize(data.localBusinesses),
    totalDirectCents: total,
    perAcceptedCents:
      total !== null && data.acceptedCampaigns
        ? Math.round(total / data.acceptedCampaigns)
        : null,
    budgetCents: revenue === null ? null : Math.floor((revenue * 3) / 10),
    costTarget:
      total === null || !revenue || data.acceptedCampaigns === null
        ? "pending"
        : !data.acceptedCampaigns
          ? "no accepted campaigns"
          : total * 10 <= revenue * 3
            ? "within 30%"
            : "review pricing or limits",
  };
}
