import { expect, test } from "@playwright/test";
test("pilot renders sign-in after the private dashboard redirects", async ({
  page,
}) => {
  await page.goto("/workspace");
  await expect(page).toHaveURL(/\/account$/);
  await expect(
    page.getByRole("heading", { name: "Welcome back", exact: true }),
  ).toBeVisible();
  await expect(page.locator("input[type=email]")).toBeEditable();
  await expect(page.locator("input[type=password]")).toBeEditable();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});
