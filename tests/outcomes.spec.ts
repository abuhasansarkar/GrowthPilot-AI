import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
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
import { empty, report } from "../packages/contracts/outcomes";
test("owner checks real monthly arithmetic, isolated markets and revision conflicts", async ({
  page: p,
}) => {
  test.setTimeout(100000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const other = await create(p, "Second business", "London");
  const wid = await create(p, "Green Hill Services", "Tampa");
  const path = root + "/" + wid + "/outcomes";
  const base = {
    month: "2026-01",
    segment: "B2B",
    revision: 0,
    figures: { ...empty(), sales: 125000, refunds: 5000 },
  };
  const post = (data: object) => p.request.post(path, { headers, data });
  expect((await post({ ...base, segment: "Other" })).status()).toBe(400);
  expect(
    (
      await post({ ...base, figures: { ...empty(), first: 1, last: 2 } })
    ).status(),
  ).toBe(400);
  const writes = await Promise.all([post(base), post(base)]);
  expect(writes.map((r) => r.status()).sort()).toEqual([201, 409]);
  const otherReport = await p.request.get(
    root + "/" + other + "/outcomes?month=2026-01&segment=B2B",
  );
  expect(report.parse(await otherReport.json())).toEqual({
    current: null,
    previous: null,
  });
  await p.goto("/workspace/insights/" + wid);
  await p
    .getByRole("link", { name: "Marketing performance", exact: true })
    .click();
  const input = (name: string) => p.getByLabel(name, { exact: true });
  await expect(input("Gross sales")).toBeVisible();
  await input("Report month").fill("2026-02");
  await expect(p.getByText("Sales vs January 2026")).toBeVisible();
  for (const [name, value] of Object.entries({
    "Gross sales": "2500.35",
    Refunds: "100.10",
    "Direct costs": "300",
    "Marketing spend": "150",
    "Spend budget": "200",
    "Net sales target": "2300",
    "New customers": "3",
    Leads: "20",
    Qualified: "9",
    Proposals: "6",
    "Deals won": "7",
  }))
    await input(name).fill(value);
  await expect(button(p, "Save figures")).toBeDisabled();
  await expect(
    p.getByText("Cannot exceed the previous recorded stage."),
  ).toBeVisible();
  await p.locator("input[aria-invalid=true]").fill("4");
  await expect(p.getByText("$1,950.25", { exact: true })).toBeVisible();
  await expect(p.getByText("$1,200.25", { exact: true })).toBeVisible();
  await expect(p.getByText("20.0%", { exact: true })).toBeVisible();
  await button(p, "Save figures").click();
  await expect(p.getByText("Figures saved")).toBeVisible();
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    button(p, "Export JSON").click(),
  ]);
  const archive = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(archive.record).toMatchObject({
    month: "2026-02",
    segment: "B2B",
    revision: 1,
    figures: { sales: 250035, refunds: 10010 },
  });
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await capture(p, "owner-performance");
  await button(p, "B2C").click();
  await expect(input("Gross sales")).toHaveValue("");
  await input("Visits").fill("120");
  await input("Purchased").fill("6");
  await expect(p.getByText("5.0%", { exact: true })).toBeVisible();
  p.once("dialog", (d) => d.dismiss());
  await button(p, "B2B").click();
  await expect(input("Purchased")).toHaveValue("6");
  await button(p, "Save figures").click();
  await expect(p.getByText("Figures saved")).toBeVisible();
  await button(p, "B2B").click();
  await expect(input("Gross sales")).toHaveValue("2500.35");
  expect(
    (await post({ ...base, month: "2026-02", revision: 1 })).status(),
  ).toBe(201);
  await input("Gross sales").fill("1");
  await button(p, "Save figures").click();
  await expect(p.getByText(/A newer version exists/)).toBeVisible();
  await expect(input("Gross sales")).toHaveValue("1");
  p.once("dialog", (d) => d.accept());
  await button(p, "Reload figures").click();
  await expect(input("Gross sales")).toHaveValue("1250.00");
  await p.setViewportSize({ width: 320, height: 720 });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
