import { expect, it } from "vitest";
import {
  budgetInput,
  emptyBudget,
  lineAdvice,
  per,
  sum,
} from "../packages/contracts/budget";
import {
  carries,
  position,
  statement,
  unproven,
} from "../packages/contracts/positioning";
import {
  ask,
  monthsOf,
  moveQuarter,
  quarterOf,
  reviewInput,
  spanOf,
  type QuarterView,
} from "../packages/contracts/quarter";
const words = {
  who: "homeowners in Tampa",
  need: "want a clean driveway.",
  what: "a local cleaning team",
  instead: "renting a machine",
  difference: "the same two people protect the plants.",
};
it("writes one sentence from five answers", () => {
  expect(statement(words, "Harbor Wash")).toBe(
    "For homeowners in Tampa who want a clean driveway, Harbor Wash is a local cleaning team. Unlike renting a machine, the same two people protect the plants.",
  );
  const id = "00000000-0000-4000-8000-000000000001";
  expect(position.safeParse({ ...words, proof: [id, id] }).success).toBe(false);
  expect(
    position.safeParse({ ...words, who: "one\ntwo", proof: [] }).success,
  ).toBe(false);
});
it("finds claims without an approved fact", () => {
  expect(unproven(["Award winning, 12 years, licensed"], [])).toEqual([
    "award",
    "12",
    "licensed",
  ]);
  expect(unproven(["12 years of work"], ["Working for 12 years"])).toEqual([]);
  expect(unproven(["The same two people do the job"], [])).toEqual([]);
});
it("notices a draft that leaves out the difference", () => {
  expect(carries("We protect your PLANTS.", words.difference)).toBe(true);
  expect(carries("Ask for a quote today.", words.difference)).toBe(false);
  // Only short or common words leave nothing to look for.
  expect(carries("Anything", "we are there")).toBe(true);
});
it("judges a budget line only with enough people", () => {
  const line = {
    source: "google" as const,
    spent: 10000,
    asked: 0,
    won: 0,
    value: 0,
    unpriced: 0,
  };
  expect(lineAdvice(line)).toMatch(/Nobody named this/);
  expect(lineAdvice({ ...line, asked: 4, won: 2, value: 90000 })).toMatch(
    /Too little data/,
  );
  const sold = { ...line, asked: 12, won: 3 };
  expect(lineAdvice({ ...sold, value: 9999 })).toMatch(/less than they cost/);
  // A job without a value may be worth more than it seems.
  expect(lineAdvice({ ...sold, value: 9999, unpriced: 1 })).toMatch(/Hold/);
  expect(lineAdvice({ ...sold, value: 30000 })).toMatch(/three times/);
  expect(lineAdvice({ ...sold, won: 0 })).toMatch(/nobody bought/);
  expect(lineAdvice({ ...sold, spent: null })).toMatch(/Add what it cost/);
  expect(lineAdvice({ ...sold, spent: 0 })).toBe("");
  expect(lineAdvice({ ...sold, source: null })).toBe("");
});
it("keeps an unknown cost apart from zero", () => {
  expect(sum([null, null])).toBeNull();
  expect(sum([null, 0])).toBe(0);
  expect(per(null, 3)).toBeNull();
  expect(per(1000, 0)).toBeNull();
  expect(per(1000, 3)).toBe(333);
  const input = { month: "2027-01", revision: 0, content: emptyBudget() };
  expect(budgetInput.safeParse(input).success).toBe(false);
  input.content.lines.ads.planned = 0;
  expect(budgetInput.safeParse(input).success).toBe(true);
});
it("moves between quarters and across years", () => {
  expect(quarterOf("2026-12-31")).toBe("2026-Q4");
  expect(quarterOf("2027-04")).toBe("2027-Q2");
  expect(monthsOf("2026-Q4")).toEqual(["2026-10", "2026-11", "2026-12"]);
  expect(moveQuarter("2027-Q1", -1)).toBe("2026-Q4");
  expect(moveQuarter("2026-Q4", 1)).toBe("2027-Q1");
  expect(spanOf("2028-Q1")).toEqual({ from: "2028-01-01", to: "2028-03-31" });
  const content = { keep: " ", stop: "", start: "" };
  expect(
    reviewInput.safeParse({ quarter: "2026-Q4", revision: 0, content }).success,
  ).toBe(false);
});
it("raises questions only from numbers that are there", () => {
  const none = {
    net: null,
    spend: null,
    customers: null,
    asked: 0,
    won: 0,
    published: 0,
  };
  const view = {
    total: none,
    before: none,
    sources: [],
    goals: [],
    decisions: { accepted: 0, dismissed: 0, open: 0, results: [] },
  } satisfies Parameters<typeof ask>[0];
  expect(ask(view)).toEqual([
    "There are few records here. What should be written down first?",
  ]);
  const found = ask({
    ...view,
    total: { ...none, net: 50000, spend: 20000, asked: 20, won: 4 },
    before: { ...none, net: 90000, spend: 20000 },
    sources: [
      { source: "google", asked: 18, won: 4, value: 1 },
      { source: null, asked: 2, won: 0, value: 0 },
    ] as QuarterView["sources"],
  });
  expect(found).toHaveLength(4);
  expect(found[0]).toMatch(/below the quarter before/);
  expect(
    ask({ ...view, total: { ...none, net: 90000, spend: 20000 } }),
  ).toEqual([]);
});
