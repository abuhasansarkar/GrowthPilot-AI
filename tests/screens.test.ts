import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { describe, splitTags } from "../packages/contracts/tools";
import { clock, when } from "../packages/ui/lib/when";
import { ceiling, group } from "../apps/web/app/workspace/insights/chart";
import { progress, readable } from "../apps/web/app/workspace/ui";
beforeAll(() => {
  vi.useFakeTimers({ now: new Date("2026-12-27T12:00:00Z") });
});
afterAll(() => {
  vi.useRealTimers();
});
it("keeps wall times as written and converts instants to the workspace zone", () => {
  expect(when("2026-12-31T10:00")).toBe("Thu, Dec 31, 10:00 AM");
  expect(when("2027-01-05")).toBe("Tue, Jan 5, 2027");
  expect(when("2026-12-27T20:30:00.000Z", "Asia/Dhaka")).toBe(
    "Mon, Dec 28, 2:30 AM",
  );
  expect(when("soon")).toBe("soon");
  expect(clock("2026-12-31T09:05")).toBe("9:05 AM");
  expect(clock("2030-12-31T16:00")).toBe("4:00 PM");
});
it("labels the year of the workspace zone at a year boundary", () => {
  expect(when("2026-12-31T20:00:00.000Z", "Asia/Dhaka")).toBe(
    "Fri, Jan 1, 2027, 2:00 AM",
  );
  expect(when("2027-01-01T02:15:00.000Z", "America/New_York")).toBe(
    "Thu, Dec 31, 9:15 PM",
  );
});
it("reads stored dates and shows the delivery after an approval", () => {
  expect(readable("Final data through 2026-12-24.")).toBe(
    "Final data through Thu, Dec 24.",
  );
  expect(progress({ state: "approved", delivery: null })).toBe("approved");
  expect(progress({ state: "approved", delivery: { status: "draft" } })).toBe(
    "approved",
  );
  expect(
    progress({ state: "approved", delivery: { status: "published" } }),
  ).toBe("published");
  expect(progress({ state: "revoked", delivery: { status: "paused" } })).toBe(
    "revoked",
  );
  const plan = (delivery: string | null, schedule: string) =>
    progress({
      state: "approved",
      delivery: delivery ? { status: delivery } : null,
      schedule: { status: schedule },
    });
  expect(plan(null, "scheduled")).toBe("scheduled");
  expect(plan("draft", "waiting_approval")).toBe("waiting_approval");
  expect(plan("published", "confirmed")).toBe("published");
  expect(plan(null, "cancelled")).toBe("approved");
});
it("rounds the chart scale up to a readable number", () => {
  expect([0, 1, 2, 3, 7, 23, 41, 100, 101].map(ceiling)).toEqual([
    2, 2, 2, 4, 10, 40, 50, 100, 200,
  ]);
});
it("groups long ranges by week and keeps missing days apart from zero", () => {
  const days = (count: number, clicks: (i: number) => number | null) =>
    Array.from({ length: count }, (_, i) => ({
      date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
      leads: 0,
      visits: 0,
      clicks: clicks(i),
      impressions: null,
    }));
  const short = group(
    days(3, (i) => i),
    "clicks",
  );
  expect(short.map((b) => b.value)).toEqual([0, 1, 2]);
  const long = group(
    days(70, (i) => (i < 7 ? null : 1)),
    "clicks",
  );
  expect(long).toHaveLength(10);
  expect(long[0]).toEqual({
    from: "2026-01-01",
    to: "2026-01-07",
    value: null,
  });
  expect(long[1]!.value).toBe(7);
});
it("explains recorded actions in plain words", () => {
  expect(describe("role:viewer")).toBe("Changed a role to viewer");
  expect(describe("invite:editor")).toBe("Invited a new editor");
  expect(describe("idea_create")).toBe("Added an idea");
  // A name without its own sentence still reads well.
  expect(describe("linkedin_demo_publish")).toBe("Posted to the LinkedIn demo");
  expect(describe("automation_batch_state:paused")).toBe("Paused a batch");
  expect(describe("billing_replay")).toBe("Billing replay");
  expect(splitTags(" Spring, driveway,,SPRING ")).toEqual([
    "spring",
    "driveway",
  ]);
});
