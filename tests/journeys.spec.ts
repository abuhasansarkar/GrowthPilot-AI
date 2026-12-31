import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  button,
  register,
  create,
  email,
  root,
  origin,
  headers,
  capture,
} from "./helpers";
import { preset, type Overview } from "../packages/contracts/journeys";

test("visual workflow • dry run, owner approval, pause, deduplication and cancellation", async ({
  page: p,
}) => {
  test.setTimeout(120000);
  p.setDefaultTimeout(12500);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const other = await create(p, "Other studio", "Paris"),
    wid = await create(p, "Shoreline Studio", "London");
  const path = root + "/" + wid + "/journeys",
    sales = root + "/" + wid + "/sales",
    day = "2026-01-01";
  const post = (data: object, url = path) =>
    p.request.post(url, { data, headers });
  const read = async (): Promise<Overview> =>
    (await p.request.get(path)).json();
  const customer = randomUUID();
  expect(
    (
      await post(
        {
          action: "create",
          id: customer,
          segment: "B2B",
          name: "Aspen",
          decision: "Buyer",
          email: null,
          due: null,
          blocked: false,
        },
        sales,
      )
    ).ok(),
  ).toBeTruthy();
  const deal = {
    action: "open",
    ref: "A",
    title: "Launch",
    customer,
    day,
    value: 90000,
    currency: "USD",
    campaign: null,
  };
  expect((await post(deal, sales)).ok()).toBeTruthy();
  const click = (name: string) => button(p, name).click();
  await p.goto("/workspace/automation/" + wid);
  await p.getByRole("link", { name: "Workflow builder" }).click();
  await p.getByLabel("Workflow name").fill("Priority accounts");
  await p.getByRole("button", { name: /^Edit condition/i }).click();
  await p.getByLabel("Minimum opportunity value (USD)").fill("1000");
  await click("Dry run");
  await expect(p.getByText("Below minimum")).toBeVisible();
  await p.getByLabel("Minimum opportunity value (USD)").fill("500");
  await click("Add branch");
  await p.getByLabel("Branch 1 minimum (USD)").fill("850");
  await p.getByLabel("Branch 1 instructions").fill("Prepare a priority review");
  await click("Add branch");
  await p.getByLabel("Branch 2 minimum (USD)").fill("800");
  await p
    .getByLabel("Branch 2 instructions")
    .fill("Escalate to the account lead");
  await click("Dry run");
  await expect(p.getByText(/in increasing order/)).toBeVisible();
  await p.getByLabel("Branch 2 minimum (USD)").fill("1500");
  await capture(p, "journey-branches");
  await click("Dry run");
  await expect(p.getByText("Ready now")).toBeVisible();
  await expect(
    p.getByText("Branch 1 · Prepare a priority review"),
  ).toBeVisible();
  expect((await read()).flows).toHaveLength(0);
  await click("Save draft");
  await expect(p.getByText("Draft saved")).toBeVisible();
  const flow = (await read()).flows[0]!;
  expect(
    (
      await post({
        action: "save",
        id: flow.id,
        revision: 0,
        design: flow.design,
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await post(
        { action: "save", id: randomUUID(), revision: 0, design: flow.design },
        root + "/" + other + "/journeys",
      )
    ).status(),
  ).toBe(409);
  p.once("dialog", (d) => d.accept());
  await click("Enable workflow");
  await expect(button(p, "Approve task")).toBeVisible({ timeout: 20000 });
  const before = (await read()).runs[0]!;
  expect(before.task).toBe("Prepare a priority review");
  await click("Pause workflow");
  await expect(button(p, "Enable workflow")).toBeVisible();
  expect(
    (
      await post({
        action: "approve",
        id: before.id,
        revision: before.revision,
      })
    ).status(),
  ).toBe(409);
  p.once("dialog", (d) => d.accept());
  await click("Enable workflow");
  await click("Approve task");
  await expect(button(p, "Mark complete")).toBeVisible();
  expect(
    (
      await post({
        action: "approve",
        id: before.id,
        revision: before.revision,
      })
    ).status(),
  ).toBe(409);
  await click("Mark complete");
  await expect(p.getByText(/Completed internally/)).toBeVisible();
  await click("Run checks now");
  expect((await post({ ...deal, ref: "B" }, sales)).ok()).toBeTruthy();
  await expect(button(p, "Cancel task")).toBeVisible({ timeout: 20000 });
  p.once("dialog", (d) => d.accept());
  await click("Cancel task");
  await expect(p.getByText(/Cancelled by owner/)).toBeVisible();
  await p.getByRole("button", { name: /^Edit assignment/i }).click();
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await capture(p, "journeys-builder");
  await click("Run checks now");
  await expect.poll(async () => (await read()).next).toBeNull();
  expect((await read()).runs.map((r) => r.state).sort()).toEqual([
    "cancelled",
    "done",
  ]);
  await click("New workflow");
  await p
    .getByRole("combobox", { name: "Start from a template" })
    .selectOption("reactivate");
  await p.getByRole("button", { name: /^Edit approval/i }).click();
  await expect(
    p.getByRole("combobox", { name: "Approval policy" }),
  ).toBeDisabled();
});

test("retention • paid orders reschedule and withdrawals cancel pending reviews", async ({
  page: p,
}) => {
  test.setTimeout(85000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const wid = await create(p, "Market Grove", "Tampa");
  const path = root + "/" + wid + "/journeys",
    sales = root + "/" + wid + "/sales";
  const post = async (data: object, url = sales) => {
    const r = await p.request.post(url, { headers, data });
    expect(r.status(), await r.text()).toBe(201);
    return r.json();
  };
  const read = async (): Promise<Overview> =>
    (await p.request.get(path)).json();
  const assignee = (await read()).team[0]!.id;
  const customer = randomUUID(),
    profile = {
      id: customer,
      name: "Casey",
      email: "casey@example.test",
      decision: "",
      due: null,
      blocked: false,
    };
  await post({ ...profile, action: "create", segment: "B2C" });
  const id = randomUUID();
  await post(
    { action: "save", id, revision: 0, design: preset("reorder", assignee) },
    path,
  );
  await post({ action: "enable", id, revision: 1 }, path);
  async function order(ref: string, ago: number) {
    const day = new Date(Date.now() - ago * 86400000)
      .toISOString()
      .slice(0, 10);
    const sale = await post({
      action: "open",
      customer,
      ref,
      title: "Order",
      value: 4500,
      day,
      currency: "USD",
      campaign: null,
    });
    await post({
      action: "advance",
      id: sale.id,
      revision: 1,
      stage: "Ordered",
      reason: null,
      day,
    });
    await post({
      action: "record",
      ref: "PAY" + ref,
      sale: ref,
      amount: 3000,
      kind: "payment",
      day,
      currency: "USD",
    });
  }
  await order("ONE", 5);
  await expect
    .poll(async () => (await read()).runs.map((r) => r.state), {
      timeout: 15000,
    })
    .toEqual(["waiting"]);
  await order("TWO", 2);
  await expect
    .poll(async () => (await read()).runs.map((r) => r.state), {
      timeout: 15000,
    })
    .toEqual(["cancelled", "waiting"]);
  await post({ ...profile, action: "edit", revision: 1, blocked: true });
  // Suppression is transactional. The worker clears its workspace lease asynchronously.
  expect((await read()).runs.map((r) => r.state)).toEqual([
    "cancelled",
    "cancelled",
  ]);
  await expect
    .poll(async () => (await read()).next, { timeout: 15000 })
    .toBeNull();
  expect((await read()).runs.map((r) => r.state)).toEqual([
    "cancelled",
    "cancelled",
  ]);
});
