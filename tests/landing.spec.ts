import { expect, test, type Page } from "@playwright/test";
import { button } from "./helpers";
const card = (page: Page) =>
  page.getByRole("region", { name: "Sample post for Harbor Wash" });
test("a visitor approves the sample posts on the home page", async ({
  page,
}) => {
  await page.goto("/");
  const post = card(page),
    status = post.getByRole("status");
  await expect(page).toHaveTitle(/^GrowthPilot: /);
  await expect(post).toContainText("Waiting for approval");
  await expect(post).toContainText("Version 3");
  await post.getByRole("button", { name: "Ask for changes" }).click();
  await expect(post).toContainText("Version 4");
  await expect(post).toContainText("Waiting for approval");
  await expect(status).toHaveText(
    "Version 3 can no longer go out. Version 4 is waiting.",
  );
  // The keyboard alone is enough: the focus moves to the next button each time.
  await post.getByRole("button", { name: "Approve" }).focus();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText(
    "Approved and on its way. In the app it would leave on Tuesday at 10:00.",
  );
  await expect(post).not.toContainText("Waiting for approval");
  await expect(post.getByRole("button", { name: "Next post" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(post).toContainText("WordPress");
  await expect(post).toContainText("Version 2");
  await expect(post.getByRole("button", { name: "Approve" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(post).toContainText("Instagram");
  await page.keyboard.press("Enter");
  await expect(status).toHaveText(
    "All three are out. Nothing left without your approval.",
  );
  await post.getByRole("button", { name: "Start over" }).click();
  await expect(post).toContainText("Facebook");
  await expect(post).toContainText("Waiting for approval");
});
test("a changed word removes the approval on the home page", async ({
  page,
}) => {
  await page.goto("/");
  const text = page.getByLabel("Change a word in this approved post"),
    before = await text.inputValue();
  await expect(button(page, "Approve version 3")).toBeDisabled();
  await text.fill(before + " Call today.");
  await expect(
    page.getByText("the approval is gone. Version 4 has to be approved."),
  ).toBeVisible();
  // The earlier text is still the approved one.
  await text.fill(before);
  await expect(page.getByText("Version 3 is approved.")).toBeVisible();
  await text.fill("   ");
  await expect(button(page, "Approve version 4")).toBeDisabled();
  await text.fill(before + " Call today.");
  await button(page, "Approve version 4").click();
  await expect(page.getByText("Version 4 is approved.")).toBeVisible();
});
test("the sample schedule stops and the screens change", async ({ page }) => {
  await page.goto("/");
  await button(page, "Pause all").click();
  await expect(
    page.getByText("Nothing leaves until you resume."),
  ).toBeVisible();
  await expect(page.getByText("Paused", { exact: true })).toHaveCount(3);
  await button(page, "Resume").click();
  await expect(page.getByText("Posts leave at their time.")).toBeVisible();
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await tab("CMO desk").click();
  for (const [name, text] of [
    ["Calendar", "Drag a post to another day"],
    ["Client report", "Your logo and colors"],
    ["Portfolio", "Every client on one page"],
  ] as const) {
    await page.keyboard.press("ArrowRight");
    await expect(tab(name)).toBeFocused();
    await expect(tab(name)).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByRole("tabpanel").getByRole("img", { name: text }),
    ).toBeVisible();
    await expect(page.getByText(text)).toBeVisible();
  }
  const picture = page.getByRole("tabpanel").getByRole("img").first();
  await expect
    .poll(() => picture.evaluate((x: HTMLImageElement) => x.naturalWidth))
    .toBeGreaterThan(0);
});
test("the home page works without 3D graphics", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/", { waitUntil: "networkidle" });
  const harbor = page.getByRole("img", { name: /^A lighthouse harbor/ });
  await expect(harbor).toBeVisible();
  expect(
    await harbor.evaluate((x: HTMLImageElement) => x.naturalWidth),
  ).toBeGreaterThan(0);
  await expect(page.locator("[data-ready]")).toHaveCount(0);
  await card(page).getByRole("button", { name: "Approve" }).click();
  await expect(card(page)).toContainText("Approved and on its way.");
  expect(errors).toEqual([]);
});
for (const motion of ["no-preference", "reduce"] as const)
  test("the harbor appears, motion " + motion, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto("/");
    test.skip(
      !(await page.evaluate(
        () => !!document.createElement("canvas").getContext("webgl2"),
      )),
      "This browser has no WebGL",
    );
    await expect(page.locator("[data-ready]")).toHaveCount(1, {
      timeout: 30000,
    });
    // The label stands above the waiting plane, left of the lighthouse.
    const label = page.getByText("Held", { exact: true });
    await expect(label).toHaveCSS("opacity", "1");
    const { x, y } = (await label.boundingBox())!;
    expect(x / 1280).toBeGreaterThan(0.55);
    expect(x / 1280).toBeLessThan(0.75);
    expect(y / 720).toBeGreaterThan(0.6);
    expect(y / 720).toBeLessThan(0.85);
    await card(page).getByRole("button", { name: "Approve" }).click();
    await page.getByRole("heading", { name: "Set the times once" }).click();
    await page
      .getByRole("heading", { name: "Stop hunting for the yes" })
      .click();
    expect(errors).toEqual([]);
  });
for (const width of [320, 360, 768, 1024, 1920])
  test("the home page fits at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    // The page clips what is too wide, so the controls are measured as well.
    const outside = await page
      .locator("main :is(a, button, textarea, h1, h2, h3, p), header a")
      .evaluateAll((all) =>
        all
          .filter((x) => {
            const box = x.getBoundingClientRect();
            return box.width && (box.left < -1 || box.right > innerWidth + 1);
          })
          .map((x) => x.textContent?.slice(0, 40)),
      );
    expect(outside).toEqual([]);
  });
