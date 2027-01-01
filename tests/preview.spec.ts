import { evidencePath } from "./helpers";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { Queue, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { queueName } from "../packages/contracts";
test("separate worker processes a real probe", async () => {
  expect(process.env.APP_ENV).toBe("local");
  const connection = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: null,
  });
  const q = new Queue(queueName, { connection }),
    events = new QueueEvents(queueName, { connection });
  try {
    await events.waitUntilReady();
    const job = await q.add(
      "probe",
      {},
      { removeOnComplete: 100, removeOnFail: 100 },
    );
    expect(await job.waitUntilFinished(events, 8000)).toBe("pong");
  } finally {
    await events.close();
    await q.close();
    connection.disconnect();
  }
});
const compose = (...args: string[]) =>
  execFileSync("docker", ["compose", ...args], { stdio: "inherit" });
for (const width of [360, 768, 1440])
  test("overview " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const check = async (name: string) => {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: evidencePath + name + "-" + width + ".png",
        fullPage: true,
      });
      const issues = (await new AxeBuilder({ page }).analyze()).violations;
      expect(issues.map((x) => [x.id, x.nodes.map((n) => n.target)])).toEqual(
        [],
      );
    };
    await page.goto("/");
    await expect(page.getByText("preview only")).toHaveCount(7);
    await check("home");
    await page.goto("/status");
    await expect(page.getByText("Tampa")).toBeVisible();
    await expect(page.getByText("Healthy", { exact: true })).toHaveCount(4);
    await check("demo");
    const selector = page.getByRole("combobox");
    await selector.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("option", { name: "Harbor Wash" }),
    ).toBeFocused();
    await page.keyboard.press("End");
    await expect(
      page.getByRole("option", { name: "North Studio" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Europe/London")).toBeVisible();
    await expect(selector).toBeFocused();
    await expect(page.getByText("Tampa")).toHaveCount(0);
    for (const path of ["privacy", "disconnect", "deletion", "health"])
      expect((await page.request.get("/" + path)).ok()).toBeTruthy();
    for (const path of ["privacy", "disconnect", "deletion"]) {
      const text = await (await page.request.get("/" + path)).text();
      expect(text).toContain("Facebook");
      expect(text).not.toMatch(/stores no|No provider data/);
    }
  });
test("smoke through web and API", () => {
  execFileSync(process.execPath, ["infra/smoke.mjs"], { stdio: "inherit" });
});
test("Redis failure and recovery", async ({ page }) => {
  test.setTimeout(90000);
  expect(process.env.APP_ENV).toBe("local");
  await page.goto("/status");
  await expect(page.getByText("Tampa")).toBeVisible();
  try {
    compose("stop", "redis");
    await expect(page.getByText("Degraded", { exact: true })).toHaveCount(2, {
      timeout: 15000,
    });
    await page.reload();
    await expect(page.getByText("Tampa")).toBeVisible();
    await expect(page.getByText("Degraded", { exact: true })).toHaveCount(2);
    await page.screenshot({
      path: evidencePath + "demo-degraded.png",
      fullPage: true,
    });
  } finally {
    compose("up", "-d", "--wait", "redis");
  }
  await expect(page.getByText("Healthy", { exact: true })).toHaveCount(4, {
    timeout: 30000,
  });
});
