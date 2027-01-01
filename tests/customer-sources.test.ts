import { describe, expect, it } from "vitest";
import {
  advise,
  month,
  shift,
  sourceLabel,
  type CustomerSources,
} from "../packages/contracts/customer-sources";
import { command, type Source } from "../packages/contracts/leads";
type Input = Parameters<typeof advise>[0];
const line = (
  source: Source | null,
  asked: number,
  won = 0,
  value = 0,
): CustomerSources["sources"][number] => ({
  source,
  asked,
  won,
  value,
  unpriced: 0,
});
const report = (
  sources: CustomerSources["sources"],
  part: Partial<Input> = {},
  waiting = 0,
): Input => ({
  sources,
  total: {
    asked: sources.reduce((n, s) => n + s.asked, 0),
    won: sources.reduce((n, s) => n + s.won, 0),
    value: sources.reduce((n, s) => n + s.value, 0),
    unpriced: sources.reduce((n, s) => n + s.unpriced, 0),
    waiting,
  },
  adSpend: null,
  typicalMinutes: null,
  reviewsAsked: 1,
  ...part,
});
const titles = (r: Input) => advise(r).map((a) => a.title);
it("moves between months over the end of a year", () => {
  expect(shift("2026-12", 1)).toBe("2027-01");
  expect(shift("2027-01", -1)).toBe("2026-12");
  expect(shift("2026-03", -13)).toBe("2025-02");
  expect(month.safeParse("2026-13").success).toBe(false);
  expect(month.safeParse("2026-1").success).toBe(false);
});
describe("the next steps", () => {
  it("starts with the form when nobody asked", () => {
    expect(titles(report([]))).toEqual(["Share your quote form"]);
  });
  it("puts people who wait before everything else", () => {
    const r = report([line("google", 4, 1, 50000)], { reviewsAsked: 0 }, 1);
    expect(titles(r)).toEqual(["Answer 1 person", "Ask for reviews"]);
  });
  it("questions ad costs only when they are recorded", () => {
    const list = [line("google", 4)];
    expect(titles(report(list, { adSpend: 30000 }))).toContain(
      "Check your ads before you spend more",
    );
    expect(advise(report(list, { adSpend: 30000 }))[0]!.text).toContain("$300");
    for (const adSpend of [null, 0])
      expect(titles(report(list, { adSpend }))).toEqual([]);
    expect(titles(report([line("ad", 2)], { adSpend: 30000 }))).toEqual([]);
  });
  it("asks for the source when a third did not say", () => {
    expect(titles(report([line("google", 6), line(null, 3)]))).toEqual([
      "Ask how people found you",
    ]);
    expect(titles(report([line("google", 7), line(null, 3)]))).toEqual([]);
    expect(titles(report([line(null, 2)]))).toEqual([]);
  });
  it("builds on the source with the most won jobs", () => {
    const r = report([line("google", 9, 1, 900000), line("friend", 3, 2, 100)]);
    expect(advise(r)).toEqual([
      expect.objectContaining({
        title: "Thank the people who recommend you",
        text: expect.stringMatching(/^Recommended by someone: 2 won jobs/),
      }),
    ]);
  });
  it("has a step for every source and never more than three", () => {
    for (const s of [
      "google",
      "social",
      "friend",
      "returning",
      "seen",
      "ai",
      "ad",
      "other",
    ] as const)
      expect(titles(report([line(s, 2, 1, 100)])), s).toHaveLength(1);
    const r = report(
      [{ ...line("google", 5, 2), unpriced: 2 }, line(null, 5)],
      { adSpend: 100, reviewsAsked: 0 },
      2,
    );
    expect(titles(r)).toEqual([
      "Answer 2 people",
      "Check your ads before you spend more",
      "Ask for reviews",
    ]);
  });
});
it("names a missing answer", () => {
  expect(sourceLabel(null)).toBe("Did not say");
  expect(sourceLabel("ai")).toBe("AI assistant");
});
it("accepts a call without contact details but not without a name", () => {
  const call = {
    action: "add",
    day: "2026-12-30",
    name: "Walk-in",
    phone: null,
    email: null,
    service: "Roof repair",
    area: "",
    message: "",
    heard: null,
  };
  expect(command.safeParse(call).success).toBe(true);
  for (const part of [
    { name: " " },
    { service: "" },
    { day: "2026-02-30" },
    { phone: "12" },
    { email: "x" },
    { heard: "radio" },
    { state: "won" },
  ])
    expect(command.safeParse({ ...call, ...part }).success).toBe(false);
});
