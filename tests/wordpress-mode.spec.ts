import { test, expect } from "@playwright/test";
import { button, capture, email, register } from "./helpers";
import { randomUUID } from "node:crypto";
test("unconfigured WordPress workspaces show export guidance without simulator or credential controls", async ({
  page,
}) => {
  await register(page, email(), randomUUID());
  const wid = randomUUID();
  await page.route("**/v1/workspaces/" + wid + "/reviews", (r) =>
    r.fulfill({
      json: {
        role: "owner",
        membership: randomUUID(),
        demo: false,
        staging: "",
        stagingPublish: false,
        reviewers: [],
        rows: [],
      },
    }),
  );
  await page.route("**/v1/facebook/" + wid, (r) => r.fulfill({ json: null }));
  await page.goto("/workspace/reviews/" + wid);
  await button(page, "Channels").click();
  await expect(
    page.getByRole("heading", { name: "WordPress staging" }),
  ).toBeVisible();
  await expect(page.getByText(/Simulated WordPress/)).toHaveCount(0, {
    timeout: 2000,
  });
  await expect(
    page.getByText(/WordPress staging is not configured/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Check connection" }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Application Password")).toHaveCount(0);
  await capture(page, "wordpress-unconfigured");
});
