import { it, expect } from "vitest";
import {
  summary,
  empty,
  write,
  readNumber,
  previous,
  guidance,
} from "../packages/contracts/outcomes";
const base = {
  month: "2026-01",
  segment: "B2B",
  revision: 0,
  figures: empty(),
};
it("keeps missing numbers separate from measured zeroes", () => {
  expect(summary(empty())).toEqual({
    net: null,
    balance: null,
    gap: null,
    contribution: null,
    conversion: null,
    acquisition: null,
    delta: null,
  });
  expect(
    summary({
      ...empty(),
      sales: 0,
      refunds: 0,
      customers: 0,
      spend: 500,
      first: 0,
      last: 0,
    }),
  ).toMatchObject({ net: 0, acquisition: null, conversion: null });
  expect(previous("2026-01")).toBe("2025-12");
});
it("uses exact cents, prior net sales, costs and negative refund adjustments", () => {
  expect(readNumber("1.15", true)).toBe(115);
  expect(readNumber("0.1", true)).toBe(10);
  expect(readNumber("1.001", true)).toBeNaN();
  expect(readNumber("2.5", false)).toBeNaN();
  expect(readNumber("", true)).toBeNull();
  const row = {
    ...empty(),
    sales: 3000,
    refunds: 3500,
    cost: 50,
    spend: 200,
    budget: 0,
    target: 500,
    customers: 2,
    first: 40,
    last: 2,
  };
  expect(summary(row, { ...empty(), sales: 500, refunds: 50 })).toEqual({
    net: -500,
    contribution: -750,
    balance: -200,
    gap: 1000,
    delta: -950,
    conversion: 0.05,
    acquisition: 100,
  });
  expect(guidance(row, "B2C")).toContain("over budget");
});
it("rejects incomplete keys, invented metrics and inconsistent cohorts", () => {
  const ok = { ...base, figures: { ...empty(), first: 20, last: 0 } };
  expect(write.safeParse(ok).success).toBe(true);
  for (const v of [
    base,
    { ...ok, month: "2026-13" },
    { ...ok, segment: "all" },
    { ...ok, revision: -1 },
    { ...ok, figures: { ...ok.figures, last: 21 } },
    { ...ok, figures: { ...ok.figures, sales: -1 } },
    { ...ok, figures: { ...ok.figures, net: 11 } },
  ])
    expect(write.safeParse(v).success).toBe(false);
});
it("uses the selected funnel and never infers missing wins", () => {
  const row = {
    ...empty(),
    sales: 0,
    refunds: 0,
    target: 900,
    third: 3,
    last: 0,
  };
  expect(guidance(row, "B2B")).toContain("proposals");
  expect(guidance(row, "B2C")).toContain("checkout");
  expect(guidance({ ...row, last: null }, "B2B")).not.toContain("proposals");
});
