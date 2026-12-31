import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  button,
  email,
  inbox,
  patient,
  signIn,
  submitAuth,
  waiting,
} from "./helpers";
test.beforeEach(() => {
  expect(process.env.APP_ENV).toBe("local");
});
async function signUp(p: Page, address: string, password: string) {
  await p.goto("/account");
  await button(p, "Create an account").click();
  await p.getByLabel("Full name").fill("Demo user");
  await p.getByLabel("Email address").fill(address);
  await p.getByLabel("Password", { exact: true }).fill(password);
  await submitAuth(p, "Create account", "sign-up/email");
  await expect(
    p.getByRole("heading", { name: "Confirm your email" }),
  ).toBeVisible();
}
// Waits until this many emails arrived and reads the newest one.
async function code(address: string, count = 1) {
  let found: { ID: string }[] = [];
  await expect
    .poll(async () => {
      const answer = await fetch(
        inbox + "search?query=" + encodeURIComponent("to:" + address),
      );
      found = (await answer.json()).messages;
      return found.length;
    })
    .toBe(count);
  const { Text } = await (
    await fetch(inbox + "message/" + found[0]!.ID)
  ).json();
  return /code is (\d{6})\b/.exec(Text)![1]!;
}
const field = (p: Page) => p.getByLabel("Code from the email");
// Every test signs in from this computer, and one address may do that only three
// times in a row. The sign-in that follows a code then waits for its turn.
async function opens(p: Page) {
  await p.route("**/api/auth/sign-in/email", async (route) =>
    route.fulfill({ response: await patient(() => route.fetch(), waiting) }),
  );
  await button(p, "Confirm email").click();
  await expect(p).toHaveURL(/\/workspace/, { timeout: 20000 });
}
test("the code from the email opens the workspace without another sign-in", async ({
  page: p,
}) => {
  const address = email();
  await signUp(p, address, randomUUID());
  await expect(p.getByRole("status")).toContainText(address);
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 940 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: "docs/evidence/Email/code-" + width + ".png",
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
  }
  const right = await code(address);
  await field(p).fill(right === "000000" ? "111111" : "000000");
  await button(p, "Confirm email").click();
  await expect(p.locator("p[role=alert]")).toContainText("Invalid OTP");
  // People copy spaces along.
  await field(p).fill(right.slice(0, 3) + " " + right.slice(3));
  await opens(p);
  await expect(p.getByText("My workspaces")).toBeVisible();
});
test("a sign-in before the confirmation leads to the code, and a new one can be sent", async ({
  page: p,
}) => {
  const address = email(),
    password = randomUUID();
  await signUp(p, address, password);
  await code(address);
  await p.clock.install();
  await p.goto("/account");
  await p.getByLabel("Email address").fill(address);
  await p.getByLabel("Password", { exact: true }).fill(password);
  await button(p, "Sign in").click();
  await expect(field(p)).toBeVisible();
  await code(address, 2);
  const again = p.getByRole("button", { name: /Send a new code/ });
  await expect(again).toBeDisabled();
  await expect
    .poll(
      async () => {
        await p.clock.runFor(1000);
        return again.isEnabled();
      },
      { intervals: [50], timeout: 20000 },
    )
    .toBe(true);
  await again.click();
  await field(p).fill(await code(address, 3));
  await opens(p);
});
test("a second sign-up keeps the first password and says so", async ({
  page: p,
}) => {
  const address = email(),
    first = randomUUID();
  await signUp(p, address, first);
  await signUp(p, address, randomUUID());
  await field(p).fill(await code(address, 2));
  await button(p, "Confirm email").click();
  await expect(p.getByRole("status")).toContainText("Email verified");
  await signIn(p, address, first);
  await expect(p.getByText("My workspaces")).toBeVisible();
});
test("the page says when no email can be sent", async ({ page: p }) => {
  await p.route("**/api/auth/status", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), mailIssue: true },
    });
  });
  await signUp(p, email(), randomUUID());
  await expect(p.locator("p[role=alert]")).toContainText(
    "cannot send emails right now",
  );
  await expect(p.getByText("Check your inbox")).toHaveCount(0);
});
test("a reset says when no email can be sent, and keeps the address", async ({
  page: p,
}) => {
  let fails = true;
  await p.route("**/api/auth/status", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), mailIssue: fails },
    });
  });
  await p.goto("/account");
  await button(p, "Forgot password?").click();
  const address = email(),
    box = p.getByLabel("Email address"),
    send = p.locator("form").getByRole("button", { name: /reset/i });
  await box.fill(address);
  await send.click();
  await expect(p.locator("p[role=alert]")).toContainText(
    "cannot send emails right now",
  );
  await expect(box).toHaveValue(address);
  fails = false;
  await send.click();
  await expect(p.getByRole("status")).toContainText("If an account exists");
});
