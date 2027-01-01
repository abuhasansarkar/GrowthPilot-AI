import { it, expect } from "vitest";
import {
  candidates,
  design,
  preset,
  quietUntil,
  dueTime,
} from "../packages/contracts/journeys";
import type { Book } from "../packages/contracts/sales";
import { previewRows, retentionWindow } from "../packages/contracts/journeys";
it("uses the same lifetime paid order count as Sales CRM after a return", () => {
  const data = shop();
  data.sales[0]!.history.push({ stage: "Returned", reason: "Quality", day });
  data.entries.push({ ...data.entries[0]!, ref: "REFUND", kind: "refund" });
  data.sales.push({
    ...data.sales[0]!,
    id: "next",
    ref: "B",
    history: [{ stage: "Ordered", day: "2026-04-05", reason: null }],
  });
  data.entries.push({
    ...data.entries[0]!,
    day: "2026-04-05",
    sale: "B",
    ref: "P2",
  });
  const welcome = candidates(data, preset("welcome", id), "UTC");
  expect(welcome).toMatchObject([{ ref: "B", reason: "Existing buyer" }]);
  expect(
    candidates(data, { ...preset("reorder", id), audience: "repeat" }, "UTC"),
  ).toMatchObject([{ ref: "B", reason: "" }]);
});
function shop() {
  const data = structuredClone(book);
  data.customers[0]!.segment = "B2C";
  data.sales[0]!.history = [{ stage: "Ordered", day, reason: null }];
  data.entries = [
    {
      day,
      ref: "P1",
      sale: "A",
      amount: 200,
      kind: "payment",
      currency: "USD",
    },
  ];
  return data;
}
it("onboards only once, resets inactivity for a later purchase and ignores split payments", () => {
  const data = shop();
  data.entries.push({ ...data.entries[0]!, ref: "P2" });
  expect(candidates(data, preset("welcome", id), "UTC")[0]?.reason).toBe("");
  data.sales.push({ ...data.sales[0]!, ref: "B", id: "second" });
  data.entries.push({
    ...data.entries[0]!,
    ref: "P3",
    sale: "B",
    day: "2026-04-12",
  });
  expect(candidates(data, preset("welcome", id), "UTC")[0]?.reason).toBe(
    "Existing buyer",
  );
  const d = preset("reactivate", id);
  expect(candidates(data, d, "UTC")[0]).toMatchObject({
    ref: "B",
    due: dueTime("2026-04-12", 90, "UTC"),
  });
  expect(
    candidates(data, { ...preset("reorder", id), audience: "repeat" }, "UTC")[0]
      ?.reason,
  ).toBe("");
});
it("blocks opt-outs, erasures, returned and fully refunded orders", () => {
  const data = shop(),
    d = preset("reorder", id);
  data.customers[0]!.blocked = true;
  expect(candidates(data, d, "UTC")[0]?.reason).toBe("Do not contact");
  data.customers[0]!.erased = true;
  expect(candidates(data, d, "UTC")).toHaveLength(0);
  const another = shop();
  another.sales[0]!.history.push({ day, stage: "Returned", reason: "Quality" });
  expect(candidates(another, d, "UTC")).toHaveLength(0);
  const refund = shop();
  refund.entries.push({ ...refund.entries[0]!, kind: "refund", ref: "R" });
  expect(candidates(refund, d, "UTC")).toHaveLength(0);
});
it("keeps previews read-only and respects enrollment, quiet hours and seven day limits", () => {
  const data = shop(),
    original = structuredClone(data),
    now = Date.parse(day + "T12:00Z");
  expect(
    previewRows(
      data,
      preset("welcome", id),
      "UTC",
      now,
      new Set([id]),
      new Map(),
    ),
  ).toMatchObject({ eligible: 0, excluded: 1 });
  expect(
    previewRows(
      data,
      preset("welcome", id),
      "UTC",
      now,
      new Set(),
      new Map([[id, now]]),
    ).waiting,
  ).toBe(1);
  expect(retentionWindow(now, "UTC", now)).toBe(now + 7 * 86400000);
  expect(data).toEqual(original);
});
const id = "bdb7a16c-7eb5-45cf-bda1-552f51d4b2cd",
  day = "2026-03-28";
const book: Book = {
  customers: [
    {
      id,
      revision: 1,
      name: "Example",
      email: null,
      phone: null,
      decision: "",
      blocked: false,
      erased: false,
      due: null,
      segment: "B2B",
    },
  ],
  sales: [
    {
      id,
      customer: id,
      revision: 1,
      title: "Service",
      value: 5000,
      ref: "A",
      campaign: null,
      history: [{ day, stage: "New", reason: null }],
    },
  ],
  entries: [],
  campaigns: [],
};
it("routes a single task by the highest matching amount for B2B and net B2C", () => {
  const branches = [
    { atLeast: 100, task: "Schedule a call" },
    { atLeast: 5000, task: "Prepare priority review" },
  ];
  const d = { ...preset("lead", id), branches };
  expect(design.parse(d)).toEqual(d);
  expect(candidates(book, d, "UTC")[0]).toMatchObject({
    branch: 2,
    task: branches[1]!.task,
  });
  const buyer = { ...preset("reorder", id), branches };
  const data = shop();
  expect(candidates(data, buyer, "UTC")[0]).toMatchObject({
    branch: 1,
    task: branches[0]!.task,
  });
  data.entries.push({
    ...data.entries[0]!,
    kind: "refund",
    ref: "RETURN",
    amount: 101,
  });
  expect(candidates(data, buyer, "UTC")[0]).toMatchObject({
    branch: 0,
    task: buyer.task,
  });
  data.customers[0]!.blocked = true;
  expect(
    previewRows(data, buyer, "UTC", Date.now(), new Set(), new Map()),
  ).toMatchObject({ eligible: 0, excluded: 1 });
  for (const invalid of [
    { ...d, minimum: 100 },
    { ...d, branches: [...branches].reverse() },
    { ...d, branches: [branches[0], branches[0]] },
    { ...d, branches: [{ atLeast: 500, task: d.task }] },
    { ...buyer, approval: false },
  ])
    expect(design.safeParse(invalid).success).toBe(false);
});
it("routes only matching open leads and enforces approval for retention", () => {
  const lead = preset("lead", id);
  expect(design.parse(lead)).toEqual(lead);
  expect(candidates(book, lead, "UTC")[0]?.reason).toBe("");
  expect(candidates(book, { ...lead, minimum: 5001 }, "UTC")[0]?.reason).toBe(
    "Below minimum",
  );
  expect(candidates(book, preset("proposal", id), "UTC")).toHaveLength(0);
  expect(
    design.safeParse({ ...preset("reorder", id), approval: false }).success,
  ).toBe(false);
  expect(design.safeParse({ ...lead, days: -1 }).success).toBe(false);
});
it("uses local calendar days over DST and defers after hours", () => {
  expect(new Date(dueTime(day, 1, "Europe/London")).toISOString()).toBe(
    "2026-03-29T08:00:00.000Z",
  );
  expect(quietUntil(Date.parse(day + "T18:00Z"), "Europe/London")).toBe(
    dueTime(day, 1, "Europe/London"),
  );
  const noon = Date.parse(day + "T12:00Z");
  expect(quietUntil(noon, "UTC")).toBe(noon);
});
