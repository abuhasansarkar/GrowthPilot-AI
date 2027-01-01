import { expect, it } from "vitest";
import {
  cohorts,
  command,
  checkEntries,
  moveError,
  summarize,
  type Sale,
  type Entry,
  type Book,
} from "../packages/contracts/sales";
const day = "2026-01-01",
  today = "2026-03-02";
const sale: Sale = {
  id: "a",
  revision: 1,
  ref: "A",
  title: "Project",
  customer: "b",
  campaign: "c",
  value: 100,
  history: [{ stage: "Won", day, reason: "Fit" }],
};
const payment: Entry = {
    sale: "A",
    ref: "P",
    day,
    currency: "USD",
    kind: "payment",
    amount: 100,
  },
  refund: Entry = {
    ...payment,
    ref: "R",
    day: "2026-02-01",
    amount: 30,
    kind: "refund",
  };
it("rejects non-USD, fractions, extra fields and invalid dates", () => {
  const input = { ...payment, action: "record", ref: "abc" };
  expect(command.parse(input)).toMatchObject({ ref: "ABC" });
  for (const invalid of [
    { currency: "EUR" },
    { amount: 0 },
    { amount: 0.05 },
    { day: "2026-02-29" },
    { extra: 1 },
  ])
    expect(command.safeParse({ ...input, ...invalid }).success).toBe(false);
});
it("validates historical balances regardless of import order", () => {
  expect(checkEntries(sale, [refund, payment], today)).toBeNull();
  for (const rows of [
    [refund],
    [payment, payment],
    [{ ...payment, day: today }, refund],
    [{ ...payment, day: "2027-01-01" }],
  ])
    expect(checkEntries(sale, rows, today)).toBeTruthy();
});
it("requires correct sales path, decision reason and refund before cancellation", () => {
  const change = { stage: "Won" as const, reason: null, day };
  expect(
    moveError(
      { ...sale, history: [{ ...change, stage: "Proposal" }] },
      change,
      today,
      0,
    ),
  ).toBeTruthy();
  expect(moveError(sale, change, today, 0)).toBeTruthy();
  expect(
    moveError(
      { ...sale, history: [{ ...change, stage: "Ordered" }] },
      { ...change, stage: "Cancelled", reason: "Price" },
      today,
      20,
    ),
  ).toMatch(/Refund/);
});
it("separates segments and campaigns, counts acquisitions once, counts distinct paid orders and posts refunds in their own month", () => {
  const c = {
    id: "b",
    name: "Acme",
    decision: "Buyer",
    due: null,
    blocked: false,
    erased: false,
    revision: 1,
    email: null,
    phone: null,
  };
  const data: Book = {
    customers: [
      { ...c, segment: "B2B" },
      { ...c, id: "d", segment: "B2C" },
    ],
    campaigns: [],
    sales: [
      sale,
      { ...sale, ref: "B", campaign: null },
      { ...sale, ref: "C", customer: "d" },
    ],
    entries: [
      payment,
      refund,
      { ...payment, sale: "C" },
      { ...payment, sale: "B", amount: 40 },
      { ...payment, sale: "B", amount: 20 },
    ],
  };
  expect(summarize(data, "B2B", "2026-01")).toMatchObject({
    month: { customers: 1, net: 160 },
    customers: [{ paid: 2, net: 130 }],
    campaigns: [
      { id: "c", net: 100 },
      { id: "", net: 60 },
    ],
  });
  expect(summarize(data, "B2B", "2026-02").month).toEqual({
    sales: 0,
    refunds: 30,
    customers: 0,
    net: -30,
  });
  expect(summarize(data, "B2C", "2026-01").month.net).toBe(100);
});
it("groups buyers by first payment and waits before it shows a return rate", () => {
  const buyer = (id: string, segment: "B2B" | "B2C" = "B2C") => ({
    id,
    segment,
    revision: 1,
    name: id,
    decision: "",
    email: null,
    phone: null,
    due: null,
    blocked: false,
    erased: false,
  });
  const order = (ref: string, customer: string): Sale => ({
    ...sale,
    id: ref,
    ref,
    customer,
  });
  const pay = (sale: string, day: string, amount = 100): Entry => ({
    ...payment,
    ref: sale + day,
    sale,
    day,
    amount,
  });
  const data: Book = {
    campaigns: [],
    customers: [buyer("x"), buyer("y"), buyer("z"), buyer("w", "B2B")],
    sales: [
      order("X1", "x"),
      order("X2", "x"),
      order("Y1", "y"),
      order("Y2", "y"),
      order("Z1", "z"),
      order("W1", "w"),
    ],
    entries: [
      pay("X1", "2026-01-31"),
      // Two payments of one order are not a return.
      pay("X1", "2026-02-03", 50),
      pay("X2", "2026-05-01"),
      { ...pay("X2", "2026-05-02", 20), kind: "refund" },
      pay("Y1", "2026-01-05"),
      // One day after the window.
      pay("Y2", "2026-04-06"),
      pay("Z1", "2026-04-10"),
      pay("W1", "2026-01-10"),
    ],
  };
  // x returned after exactly 90 days. January closes 90 days after its last day.
  expect(cohorts(data, "B2C", "2026-05-01")).toEqual([
    { month: "2026-04", buyers: 1, returned: 0, net: 100, open: true },
    { month: "2026-01", buyers: 2, returned: 1, net: 430, open: true },
  ]);
  expect(cohorts(data, "B2C", "2026-05-02")[1]!.open).toBe(false);
  expect(cohorts(data, "B2B", "2026-05-02")).toEqual([
    { month: "2026-01", buyers: 1, returned: 0, net: 100, open: false },
  ]);
  expect(cohorts({ ...data, entries: [] }, "B2C", today)).toEqual([]);
});
