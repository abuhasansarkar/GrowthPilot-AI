import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { channels } from "../packages/contracts/planner";
import { platformIds, platforms } from "../packages/contracts/website";
import { brands } from "../packages/ui/lib/brands";
import { button, email, register, root } from "./helpers";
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
  await expect(
    page
      .getByText("Now with your own posts:")
      .getByRole("link", { name: "Start free for 7 days" }),
  ).toHaveAttribute("href", "/account?signup");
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
  for (const [who, last, screens] of [
    [
      "My business",
      "Where customers came from",
      [
        ["Quote requests", "Every request in one list"],
        ["Photo to post", "One or two photos from the job"],
        ["Google reviews", "Everybody with a finished job"],
      ],
    ],
    [
      "My clients",
      "CMO desk",
      [
        ["Portfolio", "Every client on one page"],
        ["Calendar", "Drag a post to another day"],
        ["Client report", "Your logo and colors"],
      ],
    ],
  ] as const) {
    await button(page, who).click();
    await expect(button(page, who)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("tab")).toHaveCount(4);
    await expect(tab(screens[0][0])).toHaveAttribute("aria-selected", "true");
    await tab(last).click();
    for (const [name, text] of screens) {
      await page.keyboard.press("ArrowRight");
      await expect(tab(name)).toBeFocused();
      await expect(tab(name)).toHaveAttribute("aria-selected", "true");
      const picture = page
        .getByRole("tabpanel")
        .getByRole("img", { name: text });
      await expect(picture).toBeVisible();
      await expect(page.getByText(text)).toBeVisible();
      await expect
        .poll(() => picture.evaluate((x: HTMLImageElement) => x.naturalWidth))
        .toBeGreaterThan(0);
    }
  }
});
test("a typed business plans a month and fills in the first workspace", async ({
  page,
}) => {
  await page.goto("/");
  const plan = page.getByRole("table", { name: "The first four weeks" });
  await expect(plan).toContainText("Driveway cleaning in Tampa: how it works");
  await page.getByLabel("What do you do?").fill("HVAC repair");
  await expect(plan).toContainText("Before you book HVAC repair");
  // The city of the example is not the city of the visitor.
  await expect(plan).toContainText("HVAC repair: how it works");
  await page.getByLabel("Where?").fill("Austin");
  await page.getByLabel("What do you do?").fill("Gutter cleaning");
  await expect(plan).toContainText("Gutter cleaning in Austin: how it works");
  await expect(plan).toContainText("A checklist for gutter cleaning");
  await expect(plan).not.toContainText("Tampa");
  await expect(plan.getByRole("row")).toHaveCount(8);
  const last = page.getByRole("region").or(page.locator("main section")).last();
  await expect(
    page.getByRole("heading", {
      name: "Four weeks for gutter cleaning in Austin could be planned today",
    }),
  ).toBeVisible();
  await expect(last).toContainText("We fill in what you typed above.");
  await last.getByRole("link", { name: "Start free for 7 days" }).click();
  await expect(page).toHaveURL(/account\?signup$/);
  await expect(page.getByText("Your free week starts here.")).toBeVisible();
  await expect(
    page.getByText("We keep “Gutter cleaning, Austin” for the next step."),
  ).toBeVisible();
  // The first workspace asks for nothing twice.
  await register(page, email(), randomUUID());
  await expect(page.getByLabel("Service")).toHaveValue("Gutter cleaning");
  await expect(page.getByLabel("City")).toHaveValue("Austin");
  await page.getByLabel("Business name").fill("Rain Ready");
  await button(page, "Create workspace").click();
  await expect(page.getByLabel("Business name")).toHaveCount(0);
  const active = page.getByLabel("Active workspace");
  await expect(active.locator("option:checked")).toHaveText("Rain Ready");
  const { service, city } = await (
    await page.request.get(root + "/" + (await active.inputValue()))
  ).json();
  expect([service, city]).toEqual(["Gutter cleaning", "Austin"]);
  expect(
    await page.evaluate(() => sessionStorage.getItem("growthpilot.start")),
  ).toBeNull();
});
test("without a typed business nothing opens by itself", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Where?").fill("Austin");
  await page.getByLabel("Where?").fill("");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Sign in" })
    .click();
  await expect(page.getByText("One team.")).toBeVisible();
  await register(page, email(), randomUUID());
  await expect(page.getByLabel("Business name")).toHaveCount(0);
});
test("the home page follows a request and says what a job is worth", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Win customers" }).click();
  const customers = page.locator("#customers");
  await expect(customers.getByRole("heading", { level: 2 })).toBeInViewport();
  await expect(customers.locator("ol > li")).toHaveCount(5);
  await expect(customers).toContainText("An example with a fictional business");
  await expect(
    customers.getByRole("link", { name: "BrightLocal, 2026" }),
  ).toHaveAttribute("href", /^https:\/\/www\.brightlocal\.com\//);
  await nav.getByRole("link", { name: "Pricing" }).click();
  const prices = page.locator("#pricing"),
    job = prices.getByLabel("Value of one job");
  await expect(prices.getByRole("heading", { level: 2 })).toBeInViewport();
  for (const [key, answer] of [
    ["Home", "pays for 1 month of Solo."],
    ["ArrowRight", "pays for 2 months of Solo."],
    ["End", "pays for more than 2 years of Solo."],
  ] as const) {
    await job.press(key);
    await expect(prices).toContainText("One extra job " + answer);
  }
  await expect(prices).toContainText("Nobody can promise you that job.");
  await expect(
    prices.getByRole("link", { name: "Start free for 7 days" }),
  ).toHaveCount(2);
  await prices.getByRole("link", { name: /^Compare plans/ }).click();
  await expect(page).toHaveURL(/\/pricing$/);
});
test("every channel and website shows its real logo", async ({ page }) => {
  await page.goto("/");
  const board = page.locator("#channels");
  await expect(board.locator(".channel")).toHaveCount(7);
  const shown = await board
    .locator(".channel-icon")
    .evaluateAll((all) =>
      all.map((x) => x.querySelector("path")?.getAttribute("d")),
    );
  expect(shown).toEqual(
    [...channels, ...platformIds.map((id) => platforms[id].name)].map(
      (name) => brands[name]!.parts[0]![0],
    ),
  );
});
test("the picture for shared links is there", async ({ page }) => {
  await page.goto("/");
  const address = await page
    .locator('meta[property="og:image"]')
    .getAttribute("content");
  expect(address).toBe(process.env.APP_URL + "/share.jpg");
  const picture = await page.request.get(address!);
  expect(picture.headers()["content-type"]).toBe("image/jpeg");
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    "content",
    "summary_large_image",
  );
});
for (const width of [390, 1280])
  test(
    "the sign-up with its promises is accessible at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/account?signup");
      await expect(page.getByLabel("Full name")).toBeVisible();
      await expect(
        page.getByText("7 days free, no card needed").last(),
      ).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((x) => x.id)).toEqual([]);
    },
  );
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
      .locator("main :is(a, button, input, textarea, h1, h2, h3, p), header a")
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
