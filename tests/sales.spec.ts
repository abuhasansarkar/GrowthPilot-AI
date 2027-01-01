import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  button,
  create,
  register,
  email,
  headers,
  root,
  capture,
  origin,
} from "./helpers";
import { book } from "../packages/contracts/sales";
import { empty } from "../packages/contracts/outcomes";
test("Sales CRM • owner pipeline, receipts, reconciliation and repeat orders", async ({
  page: p,
}) => {
  test.setTimeout(120000);
  p.setDefaultTimeout(9000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const second = await create(p, "Another business", "Paris"),
    wid = await create(p, "Bluewater Studio", "London");
  const base = root + "/" + wid,
    path = base + "/sales",
    other = root + "/" + second + "/sales";
  const post = (data: object, url = path) =>
    p.request.post(url, { headers, data });
  const read = async (url = path) =>
    book.parse(await (await p.request.get(url)).json());
  const label = (name: string) => p.getByLabel(name, { exact: true });
  const click = (name: string) => button(p, name).click();
  const day = "2026-01-10";
  await p.goto("/workspace/insights/" + wid);
  await p.getByRole("link", { name: "Sales CRM", exact: true }).click();
  await label("Company name").fill("Discarded draft");
  p.once("dialog", (d) => d.accept());
  await click("B2C");
  await expect(label("Customer name")).toHaveValue("");
  await click("B2B");
  await label("Company name").fill("Atlas Studio");
  await label("Decision makers").fill("Operations lead, Finance lead");
  await label("Next review").fill(day);
  await click("Save account");
  await expect(button(p, "New opportunity")).toBeVisible();
  const customer = (await read()).customers[0]!;
  expect((await read(other)).customers).toEqual([]);
  const start = {
    action: "open",
    customer: customer.id,
    ref: "A1",
    day,
    value: 50000,
    currency: "USD",
    campaign: null,
    title: "Spring launch",
  };
  expect((await post(start, other)).status()).toBe(404);
  expect((await post({ ...start, campaign: randomUUID() })).status()).toBe(400);
  async function open(b: boolean, ref: string) {
    await click(b ? "New opportunity" : "New order");
    await label("Sale reference").fill(ref);
    await label(b ? "Opportunity title" : "Order description").fill(
      b ? "Spring launch" : "Studio kit",
    );
    await label("Sale value (USD)").fill("500");
    await label("Effective date").fill(day);
    await click(b ? "Save opportunity" : "Save order");
    await expect(button(p, "Update stage")).toBeVisible();
  }
  async function advance(stage: string, reason?: string) {
    await click("Update stage");
    await p
      .getByRole("combobox", { name: "Next stage", exact: true })
      .selectOption(stage);
    if (reason)
      await p
        .getByRole("combobox", { name: "Outcome reason", exact: true })
        .selectOption(reason);
    await label("Effective date").fill(day);
    await click("Save stage");
    await expect(button(p, "Save stage")).toHaveCount(0);
  }
  await open(true, "A1");
  expect((await (await post(start)).json()).added).toBe(0);
  const payment = {
    ref: "P1",
    sale: "A1",
    amount: 30000,
    kind: "payment",
    day,
    currency: "USD",
  };
  expect((await post({ ...payment, action: "record" })).status()).toBe(409);
  await advance("Qualified");
  await advance("Proposal");
  await advance("Won", "Fit");
  await click("Record payment");
  await label("Transaction reference").fill("p1");
  await label("Amount (USD)").fill("300");
  await label("Effective date").fill(day);
  p.once("dialog", (d) => d.accept());
  await click("Confirm payment");
  await expect(p.getByText(/Payment · \$300.00 · P1/)).toBeVisible();
  expect(
    (await (await post({ ...payment, action: "record" })).json()).added,
  ).toBe(0);
  expect(
    (await post({ ...payment, action: "record", amount: 1 })).status(),
  ).toBe(409);
  const refund = {
    ...payment,
    ref: "R1",
    kind: "refund",
    amount: 3500,
    day: "2026-02-01",
  };
  const rows = [payment, refund];
  const preview = await (await post(rows, path + "/preview")).json();
  expect(preview.added).toBe(1);
  const batch = {
    action: "import",
    rows,
    expires: preview.expires,
    signature: preview.signature,
  };
  expect((await post({ ...batch, rows: [refund] })).status()).toBe(409);
  expect((await post(batch, other)).status()).toBe(409);
  expect(
    (
      await post(
        [refund, { ...refund, ref: "R2", amount: 30000 }],
        path + "/preview",
      )
    ).status(),
  ).toBe(409);
  expect((await read()).entries.length).toBe(1);
  await click("Import");
  await label("Transaction file").setInputFiles({
    name: "rows.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(rows)),
  });
  await click("Review file");
  await click("Confirm import");
  await expect(p.getByText("1 new entry recorded")).toBeVisible();
  expect((await (await post(batch)).json()).added).toBe(0);
  expect((await read()).entries.length).toBe(2);
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await capture(p, "sales-business");
  const initial = {
    month: "2026-02",
    segment: "B2B",
    revision: 0,
    figures: { ...empty(), sales: 30000, refunds: 100, spend: 5500 },
  };
  expect((await post(initial, base + "/outcomes")).ok()).toBeTruthy();
  await p
    .getByRole("link", { name: "Marketing performance", exact: true })
    .click();
  await label("Report month").fill("2026-02");
  await click("Use recorded totals");
  await expect(label("Refunds")).toHaveValue("35.00");
  await expect(label("Gross sales")).toHaveValue("0.00");
  await expect(label("Marketing spend")).toHaveValue("55.00");
  await click("Save figures");
  await expect(p.getByText("Figures saved")).toBeVisible();
  await p.goto("/workspace/insights/" + wid + "/sales");
  await click("B2C");
  await label("Customer name").fill("Taylor");
  await label("Contact email").fill("taylor@example.test");
  await label("Do not contact").check();
  p.once("dialog", (d) => d.accept());
  await click("Save customer");
  await open(false, "B1");
  await advance("Ordered");
  await advance("Fulfilled");
  const pay = { ...payment, sale: "B1", ref: "P2", action: "record" };
  const writes = await Promise.all([post(pay), post(pay)]);
  expect(
    (await Promise.all(writes.map(async (r) => (await r.json()).added))).sort(),
  ).toEqual([0, 1]);
  await advance("Returned", "Quality");
  expect((await post({ ...pay, kind: "refund", ref: "R2" })).ok()).toBeTruthy();
  await open(false, "B2");
  await advance("Ordered");
  expect((await post({ ...pay, sale: "B2", ref: "P3" })).ok()).toBeTruthy();
  await p.reload();
  await click("B2C");
  await label("Sales month").fill("2026-01");
  await label("Filter profiles").selectOption("repeat");
  await expect(
    p
      .getByText(/Repeat buyer/)
      .filter({ hasText: /paid/ })
      .first(),
  ).toBeVisible();
  expect(
    await (
      await p.request.get(path + "/monthly?month=2026-01&segment=B2C")
    ).json(),
  ).toEqual({ customers: 1, sales: 60000, refunds: 30000, activity: true });
  await p.getByText("Do new customers come back?").click();
  await expect(p.getByRole("row", { name: /^January 2026 1 1/ })).toBeVisible();
  await capture(p, "sales-consumer");
  await click("Remove details");
  await click("Confirm removal");
  await expect(
    p.getByRole("heading", { name: "Removed profile" }),
  ).toBeVisible();
  const clean = await read();
  expect(JSON.stringify(clean)).not.toMatch(/Taylor|taylor@example|Studio kit/);
  expect(clean.entries).toHaveLength(5);
});
