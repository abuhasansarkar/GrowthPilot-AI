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
test("owner previews a private weekly report, edits the time and pauses it", async ({
  page: p,
}) => {
  test.setTimeout(120000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const w = await create(p, "Eastside Design", "London"),
    base = "/workspace/automation/" + w,
    path = "/v1/workspaces/" + w + "/weekly-reports";
  await p.goto(base);
  await p.getByRole("link", { name: "Weekly reports", exact: true }).click();
  await expect(p.getByText("Not scheduled", { exact: true })).toBeVisible();
  // The page is the same for real customers, so it never speaks of test data.
  await expect(p.getByText(/The totals count events/)).toBeVisible();
  await expect(p.getByText(/local test/i)).toHaveCount(0);
  const day = p.getByLabel("Day of week"),
    clock = p.getByLabel("Report time");
  await day.selectOption("4");
  await clock.fill("11:15");
  await button(p, "Enable weekly reports").click();
  await expect(button(p, "Pause reports")).toBeVisible();
  await expect(p.getByText(/Next report ·/)).toContainText("11:15 AM");
  const r = await p.request.post(path, {
    headers,
    data: { revision: 0, active: false, clock: "09:00", weekday: 1 },
  });
  expect(r.status()).toBe(409);
  await capture(p, "weekly-report");
  await p.setViewportSize({ width: 320, height: 720 });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await clock.fill("13:30");
  await button(p, "Save schedule").click();
  await expect(p.getByText(/Next report ·/)).toContainText("1:30 PM");
  await button(p, "Pause reports").click();
  await expect(button(p, "Resume reports")).toBeVisible();
  await p.reload();
  await expect(day).toHaveValue("4");
  await expect(clock).toHaveValue("13:30");
  await expect(button(p, "Resume reports")).toBeVisible();
});
