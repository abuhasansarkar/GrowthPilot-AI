import { automationArchive } from "../packages/contracts/automation-archive";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  register,
  button,
  create,
  origin,
  email,
  headers,
  capture,
} from "./helpers";
import { wall } from "../packages/contracts/calendar";
import type { ReportView } from "../packages/contracts/reports";
test("scheduled worker persists one quote snapshot and renders its private history", async ({
  page: p,
}) => {
  test.setTimeout(165000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const w = await create(p, "Cedar House", "London"),
    base = "/workspace/automation/" + w,
    root = "/v1/workspaces/" + w,
    path = root + "/weekly-reports";
  await p.goto(base);
  await expect(
    p.getByRole("link", { name: "Weekly reports", exact: true }),
  ).toBeVisible();
  for (const width of [320, 360, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 830 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  const read = async () =>
    (await (await p.request.get(path)).json()) as ReportView;
  const view = await read();
  expect(view.history).toEqual([]);
  const start = Date.now();
  const quote = await p.request.post(root + "/insights/demo", {
    headers,
    data: {
      type: "form_success",
      consent: false,
      id: randomUUID(),
      at: new Date(start).toISOString(),
    },
  });
  expect(quote.ok()).toBeTruthy();
  const due = Math.ceil((Date.now() + 12000) / 60000) * 60000;
  const local = wall(due, view.timezone);
  const save = await p.request.post(path, {
    headers,
    data: {
      revision: 0,
      active: true,
      weekday: new Date(local.slice(0, 10) + "T00:00:00Z").getUTCDay(),
      clock: local.slice(11),
    },
  });
  expect(save.ok()).toBeTruthy();
  expect((await read()).next).toBe(new Date(due).toISOString());
  await expect
    .poll(async () => (await read()).history.length, {
      timeout: 95000,
      intervals: [1000, 3000, 5000],
    })
    .toBe(1);
  const archive = automationArchive.parse(
    await (await p.request.get(root + "/billing/automation-export")).json(),
  );
  expect(archive.reports).toHaveLength(1);
  expect(archive.reports[0]!.summary.quotes).toBe(1);
  const next = await read();
  expect(next.history[0]?.counts).toEqual({
    quotes: 1,
    updates: 0,
    confirmations: 0,
    withdrawals: 0,
  });
  expect(Date.parse(next.next!)).toBeGreaterThan(due);
  await p.goto(base + "/reports");
  await p.getByText(/Week ending/).click();
  await expect(p.locator("details dd").first()).toHaveText("1");
  await capture(p, "report-history");
  await button(p, "Pause reports").click();
  await expect(button(p, "Resume reports")).toBeVisible();
});
