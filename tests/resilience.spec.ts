import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { button, create, email, register } from "./helpers";

test("offline notice preserves edits and never retries a write automatically", async ({
  page,
}) => {
  await register(page, email(), randomUUID());
  const id = await create(page, "Signal Demo", "London");
  await page.goto("/workspace/automation/" + id + "/pilot");
  const input = page.getByLabel("Blocking issue");
  await input.fill("Check connection");
  let writes = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/client-pilot") && r.method() === "POST") writes++;
  });
  await page.context().setOffline(true);
  try {
    await expect(
      page.getByText("You’re offline.", { exact: true }),
    ).toBeVisible();
    await button(page, "Save changes").click();
    await expect(page.locator("main").getByRole("alert")).toContainText(
      "Offline",
    );
    await expect(input).toHaveValue("Check connection");
  } finally {
    await page.context().setOffline(false);
  }
  await expect(page.getByText("You’re offline.", { exact: true })).toHaveCount(
    0,
  );
  expect(writes).toBe(0);
  await button(page, "Save changes").click();
  await expect(button(page, "Save changes")).toBeDisabled();
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(/Saved ·/)).toBeVisible();
  expect(writes).toBe(1);
  await page.reload();
  await expect(input).toHaveValue("Check connection");
});
test("a non-JSON registration response keeps the form and reports recovery", async ({
  page,
}) => {
  await page.route("**/api/auth/sign-up/email", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<p>Upstream unavailable</p>",
    }),
  );
  await page.goto("/account");
  await button(page, "Create an account").click();
  const address = email();
  await page.getByLabel("Full name").fill("Demo operator");
  await page.getByLabel("Email address").fill(address);
  await page.getByLabel("Password", { exact: true }).fill(randomUUID());
  await button(page, "Create account").click();
  await expect(page.locator("p[role=alert]")).toContainText(/try again/i);
  await expect(page.getByLabel("Email address")).toHaveValue(address);
  await expect(page.getByText(/Check your inbox/)).toHaveCount(0);
});

test("a delayed failed refresh cannot clear a newer workspace selection", async ({
  page,
}) => {
  test.setTimeout(90000);
  await register(page, email(), randomUUID());
  const id = await create(page, "North Studio", "London");
  const selector = page.getByLabel("Active workspace");
  await expect(selector).toHaveValue(id);
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let intercepted = false;
  await page.route("**/v1/workspaces", async (route) => {
    if (intercepted) return route.continue();
    intercepted = true;
    await delayed;
    await route.fulfill({
      status: 503,
      json: { message: "Older request unavailable" },
    });
  });
  const refresh = () =>
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await refresh();
  await expect.poll(() => intercepted).toBe(true);
  await refresh();
  await expect(
    page.getByRole("heading", { name: "North Studio", exact: true }),
  ).toBeVisible();
  const done = page.waitForResponse((r) => r.status() === 503);
  release();
  await done;
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(selector).toHaveValue(id);
  await expect(page.getByText("Older request unavailable")).toHaveCount(0);
});
test("calendar opens on the workspace day at a UTC year boundary", async ({
  page,
}) => {
  test.setTimeout(90000);
  await register(page, email(), randomUUID());
  await button(page, "New workspace").click();
  await page.getByLabel("Business name").fill("Tampa team");
  await page.getByLabel("Time zone", { exact: true }).fill("America/New_York");
  await button(page, "Create workspace").click();
  await expect(
    page.getByRole("heading", { name: "Tampa team", exact: true }),
  ).toBeVisible();
  const id = await page.getByLabel("Active workspace").inputValue();
  await page.clock.setFixedTime(new Date("2027-01-01T02:15:00Z"));
  // The browser's own month may be asked for first and is then cancelled.
  const loaded = page.waitForResponse((r) =>
    r.url().includes("/" + id + "/calendar?from=2026-11-30"),
  );
  await page.goto("/workspace/calendar/" + id);
  expect((await (await loaded).json()).timezone).toBe("America/New_York");
  const date = page.getByLabel("Go to date");
  await expect(date).toHaveValue("2026-12-31");
  await button(page, "Next").click();
  await expect(date).toHaveValue(/^2027-01-/);
  await button(page, "Today").click();
  await expect(date).toHaveValue("2026-12-31");
});

test("planner extracts five posts and requests a single time", async ({
  page,
}) => {
  test.setTimeout(90000);
  await register(page, email(), randomUUID());
  const id = await create(page, "Harbor Wash", "Tampa");
  await page.goto("/workspace/plan/" + id);
  await page
    .getByRole("textbox", { name: /^Command/ })
    .fill("Generate five Facebook posts for next week at noon.");
  await button(page, "Extract fields").click();
  await expect(page.getByLabel("Facebook", { exact: true })).toHaveValue("5");
  await expect(page.getByLabel("Local time", { exact: true })).toHaveValue(
    "12:00",
  );
  await page
    .getByRole("textbox", { name: /^Command/ })
    .fill("Schedule three posts at 10 am and 14:00.");
  await button(page, "Extract fields").click();
  await expect(page.getByText(/Conflicting times/)).toBeVisible();
  await expect(page.getByLabel("Facebook", { exact: true })).toHaveValue("5");
});

test("account status loading preserves the email field position", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/auth/status", async (r) => {
    await hold;
    await r.fulfill({
      json: {
        user: null,
        googleEnabled: false,
        challenge: false,
        googleCallback: "",
        googleIssue: "missing_both",
      },
    });
  });
  await page.goto("/account");
  const input = page.getByLabel("Email address");
  await expect(input).toBeVisible();
  const before = await input.boundingBox();
  release();
  await expect(page.getByText("Set up Google sign-in")).toBeVisible();
  expect(
    Math.abs((await input.boundingBox())!.y - before!.y),
  ).toBeLessThanOrEqual(1);
});
