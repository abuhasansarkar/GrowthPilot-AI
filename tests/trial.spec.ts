import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { button, buy, capture, create, email, register } from "./helpers";
test("one free trial with one workspace, and more workspaces with a paid plan", async ({
  page: p,
}) => {
  test.setTimeout(90000);
  p.setDefaultTimeout(9000);
  await register(p, email(), randomUUID());
  await button(p, "New workspace").click();
  await expect(
    p.getByText("Your free trial starts with this workspace. It lasts 7 days"),
  ).toBeVisible();
  await button(p, "Cancel").click();
  const first = await create(p, "Harbor Wash", "Tampa");
  // In the trial the page explains the rule and leads to the plans.
  await p.goto("/workspace");
  await button(p, "New workspace").click();
  const more = p.getByRole("region", { name: "Another workspace" });
  await expect(more).toContainText("The free trial covers one workspace.");
  await expect(p.getByLabel("Business name")).toHaveCount(0);
  await capture(p, "trial-one-workspace");
  await more
    .getByRole("link", { name: "Open Billing for Harbor Wash" })
    .click();
  await expect(p).toHaveURL(new RegExp("/workspace/billing/" + first));
  await expect(
    p.getByText("Each account gets one 7-day trial with 12 credits"),
  ).toBeVisible();
  await buy(p, first);
  // With a paid plan the form opens. The new workspace starts at its own plans.
  await p.goto("/workspace");
  await button(p, "New workspace").click();
  await expect(
    p.getByText("Your account has already used its free trial"),
  ).toBeVisible();
  await p.getByLabel("Business name").fill("North Studio");
  await button(p, "Create workspace").click();
  await p.waitForURL(/\/workspace\/billing\//);
  const second = new URL(p.url()).pathname.split("/").at(-1)!;
  expect(second).not.toBe(first);
  const card = p.getByRole("region", { name: "Current plan" });
  await expect(
    card.getByRole("heading", { name: "No plan yet" }),
  ).toBeVisible();
  await expect(card.getByText("Read only", { exact: true })).toBeVisible();
  await expect(card.getByText(/credits used/)).toBeHidden();
  await capture(p, "trial-used");
  await p.goto("/workspace/ideas/" + second);
  const line = p.getByText("This workspace has no plan yet");
  await expect(line).toBeVisible();
  await expect(p.getByText("credits left")).toHaveCount(0);
  await buy(p, second);
  await p.reload();
  await expect(p.getByText("24")).toBeVisible();
  await expect(line).toHaveCount(0);
});
