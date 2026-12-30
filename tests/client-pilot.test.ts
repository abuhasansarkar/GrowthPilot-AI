import { it, expect } from "vitest";
import {
  advance,
  command,
  initial,
  score,
} from "../packages/contracts/client-pilot";
import { reviewPilot } from "../packages/contracts/pilot-costs";
import blank from "../docs/qa/pilot-input.example.json";
it("keeps missing costs separate from zero, rejects contact fields and counts interviews separately", () => {
  expect(reviewPilot(blank)).toMatchObject({
    costTarget: "pending",
    totalDirectCents: null,
    perAcceptedCents: null,
  });
  const item = { workflow: "mixed", minutes: 35, bottleneck: "review" };
  const data = { ...blank, agencies: [item, null, null, null, null] };
  expect(reviewPilot(data)).toMatchObject({
    agencies: { completed: 1, bottlenecks: { review: 1 } },
    localBusinesses: { completed: 0 },
  });
  expect(() =>
    reviewPilot({
      ...data,
      agencies: [{ ...item, name: "Demo" }, null, null, null, null],
    }),
  ).toThrow();
});
it("checks the exact cost limit and avoids division by zero", () => {
  const row = {
    ...blank,
    realizedRevenueCents: 4900,
    acceptedCampaigns: 2,
    directCents: {
      model: 670,
      humanQA: 500,
      retries: 100,
      provider: 50,
      storage: 50,
      payment: 50,
      support: 50,
    },
  };
  expect(reviewPilot(row)).toMatchObject({
    costTarget: "within 30%",
    budgetCents: 1470,
    perAcceptedCents: 735,
  });
  expect(reviewPilot({ ...row, realizedRevenueCents: 4899 }).costTarget).toBe(
    "review pricing or limits",
  );
  expect(reviewPilot({ ...row, realizedRevenueCents: 0 }).costTarget).toBe(
    "pending",
  );
  expect(
    reviewPilot({ ...row, acceptedCampaigns: 0 }).perAcceptedCents,
  ).toBeNull();
});
const start = new Date("2026-01-01T00:00:00Z");
const all = { ...initial(), checks: initial().checks.map(() => true) };
const input = command.parse({
  action: "start",
  revision: 0,
  checks: all.checks,
  blocker: "",
  people: all.people,
});
it("requires preparation, pauses on a blocker and locks closed pilots", () => {
  expect(advance(initial(), { ...input, checks: initial().checks })).toBeNull();
  const running = advance(initial(), input, start)!;
  const paused = advance(running, {
    ...input,
    action: "save",
    blocker: "Access issue",
  })!;
  expect(paused.state).toBe("paused");
  expect(
    advance(paused, { ...input, action: "resume", blocker: "open" }),
  ).toBeNull();
  const resumed = advance(paused, { ...input, action: "resume" })!;
  expect(resumed.started).toBe(start.toISOString());
  const closed = advance(resumed, { ...input, action: "close" }, start)!;
  expect(advance(closed, input)).toBeNull();
  expect(score(closed).days).toBe(0);
});
it("never accepts forged dates, recipients or malformed cohorts", () => {
  for (const bad of [
    { started: start.toISOString() },
    { state: "running" },
    { recipient: "x" },
    { people: [] },
    { people: Array(5).fill({ ...all.people[0], posts: -1 }) },
  ])
    expect(command.safeParse({ ...input, ...bad }).success).toBe(false);
});
it("separates missing data, elapsed days and the strict median threshold", () => {
  const p = advance(initial(), input, start)!;
  const day30 = start.getTime() + 30 * 86400000;
  expect(score(p, day30).result).toBe("Missing outcomes");
  p.people.forEach((a, i) => {
    a.active = true;
    a.first = 15;
    a.posts = i < 3 ? 2 : 0;
    a.renew = i < 2 ? "yes" : "no";
    a.reviews = [10 + i * 2, null, null, null];
  });
  expect(score(p, day30 - 1).result).toBe("30-day review pending");
  expect(score(p, day30)).toMatchObject({
    median: 14,
    repeat: 3,
    renew: 2,
    quick: 5,
    result: "Demo targets met",
  });
  p.people[0]!.reviews[1] = 30;
  expect(score(p, day30)).toMatchObject({
    median: 15,
    result: "Demo targets missed",
  });
  p.people[0]!.active = false;
  expect(score(p, day30).active).toBe(4);
});
