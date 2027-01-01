import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { button, create, email, register, website } from "./helpers";
// Text that somebody typed stays, is sent, or is given up on purpose.
async function workspace(p: Page) {
  p.setDefaultTimeout(10000);
  await register(p, email(), randomUUID());
  const wid = await create(p, "Harbor Wash", "Tampa");
  const pool = new Pool({
    connectionString: process.env.MIGRATION_DATABASE_URL,
  });
  try {
    const { campaign } = await website(pool, wid);
    await pool.query(
      "UPDATE workspaces SET cta='/quote' WHERE workspace_id=$1",
      [wid],
    );
    return { wid, campaign };
  } finally {
    await pool.end();
  }
}
// Counts the questions of the page and answers each one the same way.
function questions(p: Page) {
  const seen = { count: 0, answer: false };
  p.on("dialog", (d) => {
    seen.count++;
    void (seen.answer ? d.accept() : d.dismiss());
  });
  return seen;
}
const comeBack = (p: Page) =>
  p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

test("Studio saves while somebody keeps writing", async ({ page: p }) => {
  test.setTimeout(90000);
  const { wid, campaign } = await workspace(p);
  await p.goto("/workspace/studio/" + wid + "/" + campaign);
  await button(p, "Generate drafts").click();
  await expect(p.getByText("Saved version 1")).toBeVisible();
  // A slow line, so that some words arrive while a version is on its way.
  await p.route("**/studio", async (route) => {
    if (route.request().method() === "POST")
      await new Promise((done) => setTimeout(done, 500));
    await route.continue();
  });
  const box = p.getByLabel("Draft text");
  await box.click();
  await p.keyboard.press("Control+End");
  // A line of their own, so that the words never wrap and the box never grows.
  await p.keyboard.press("Enter");
  const words = [" alpha", " bravo", " charlie", " delta "];
  for (const word of words) {
    await p.keyboard.type(word, { delay: 40 });
    await p.waitForTimeout(1350);
  }
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(/ alpha bravo charlie delta $/);
  await expect(p.getByText(/^Saved version [2-9]$/)).toBeVisible();
  // Saving in the background never moves the cursor or the box.
  const top = async () => (await box.boundingBox())!.y;
  const place = await top();
  await p.keyboard.type("echo");
  await expect(box).toHaveValue(/ alpha bravo charlie delta echo$/);
  await expect(p.getByText("Unsaved changes")).toBeVisible();
  expect(await top()).toBe(place);
  await expect(p.getByText(/^Saved version [2-9]$/)).toBeVisible();
  expect(await top()).toBe(place);
  await p.reload();
  await expect(box).toHaveValue(/ alpha bravo charlie delta echo$/);
  await button(p, "Undo").click();
  await expect(box).not.toHaveValue(/echo$/);
});
test("Studio keeps the text when a save fails", async ({ page: p }) => {
  test.setTimeout(90000);
  const { wid, campaign } = await workspace(p);
  await p.goto("/workspace/studio/" + wid + "/" + campaign);
  await button(p, "Generate drafts").click();
  await expect(p.getByText("Saved version 1")).toBeVisible();
  await p.route("**/studio", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  const title = p.getByLabel("Title", { exact: true });
  await title.fill("A calmer title");
  await expect(p.locator("main").getByRole("alert")).toContainText(
    "Connection interrupted",
  );
  await expect(title).toHaveValue("A calmer title");
  await p.unroute("**/studio");
  await button(p, "Save now").click();
  await expect(p.getByText("Saved version 2")).toBeVisible();
  await p.reload();
  await expect(title).toHaveValue("A calmer title");
});
test("the planner asks before it drops unsaved edits", async ({ page: p }) => {
  test.setTimeout(90000);
  const { wid, campaign } = await workspace(p);
  await p.goto("/workspace/plan/" + wid);
  const asked = questions(p),
    goal = p.getByLabel("Week 1 goal"),
    saved = p.getByLabel("Saved campaigns");
  const planned = await goal.inputValue();
  await goal.fill("My own weekly goal");
  await saved.selectOption("");
  expect(asked.count).toBe(1);
  await expect(saved).toHaveValue(campaign);
  await expect(goal).toHaveValue("My own weekly goal");
  await button(p, "Duplicate campaign").click();
  expect(asked.count).toBe(2);
  await expect(goal).toHaveValue("My own weekly goal");
  asked.answer = true;
  await saved.selectOption("");
  expect(asked.count).toBe(3);
  await expect(saved).toHaveValue("");
  // Nothing was typed into the new brief, so nobody is asked.
  await saved.selectOption(campaign);
  await expect(goal).toHaveValue(planned);
  expect(asked.count).toBe(3);

  asked.answer = false;
  await saved.selectOption("");
  const brief = p.getByLabel("Goal", { exact: true });
  await brief.fill("A brief that took a while");
  const calendar = p.getByRole("link", { name: "Calendar", exact: true });
  await calendar.click();
  expect(asked.count).toBe(4);
  await expect(p).toHaveURL(/\/plan\//);
  await expect(brief).toHaveValue("A brief that took a while");
  asked.answer = true;
  await calendar.click();
  await expect(p).toHaveURL(/\/calendar\//);
  expect(asked.count).toBe(5);
});
test("a failed background check keeps the open form", async ({ page: p }) => {
  test.setTimeout(90000);
  const { wid } = await workspace(p);
  await p.goto("/workspace/insights/" + wid + "/sales");
  const name = p.getByLabel("Company name");
  await name.fill("Half typed company");
  // The computer wakes up before its network does.
  const list = /\/v1\/workspaces$/,
    detail = new RegExp("/v1/workspaces/" + wid + "$");
  for (const [address, answer] of [
    [list, 0],
    [list, 503],
    [detail, 0],
    [detail, 500],
  ] as const) {
    await p.route(address, (route) =>
      answer
        ? route.fulfill({ status: answer, json: { message: "Later" } })
        : route.abort(),
    );
    const tried = p.waitForEvent("request", (r) => address.test(r.url()));
    await comeBack(p);
    await tried;
    await p.waitForTimeout(300);
    await expect(name).toHaveValue("Half typed company");
    await p.unroute(address);
  }
  await comeBack(p);
  await expect(name).toHaveValue("Half typed company");
  // A lost seat is no outage. Then the data of the client leaves the screen.
  await p.route(detail, (route) =>
    route.fulfill({
      status: 404,
      json: { code: "not_found", message: "Not Found" },
    }),
  );
  await comeBack(p);
  await expect(name).toHaveCount(0);
  await p.unroute(detail);

  await p.goto("/workspace/brand/" + wid);
  const facts = p.getByRole("heading", { name: "Driveway cleaning" });
  await expect(facts.first()).toBeVisible();
  await p.route("**/brand", (route) => route.abort());
  await comeBack(p);
  await expect(p.locator("main").getByRole("alert")).toContainText(
    "Unable to connect",
  );
  await expect(facts.first()).toBeVisible();
});
test("a comment goes out together with the decision", async ({ page: p }) => {
  test.setTimeout(90000);
  const { wid, campaign } = await workspace(p);
  await p.goto("/workspace/studio/" + wid + "/" + campaign);
  await button(p, "Generate drafts").click();
  await expect(p.getByText("Saved version 1")).toBeVisible();
  for (const [slot, screen, box, decision] of [
    ["0", "portal", "Your comment", "Request changes"],
    ["1", "reviews", "Review comment", "Reject"],
  ] as const) {
    await p.goto(
      "/workspace/reviews/" + wid + "?campaign=" + campaign + "&slot=" + slot,
    );
    await button(p, "Submit selected").click();
    await expect(
      p.getByRole("button", { name: /version 1 In review/ }).first(),
    ).toBeVisible();
    await p.goto("/workspace/" + screen + "/" + wid);
    const text = "Name the area we serve, from " + screen;
    await p.getByLabel(box).fill(text);
    // An approval would leave this comment behind.
    await expect(
      p.getByRole("button", { name: /^Approve( selected)?$/ }),
    ).toBeDisabled();
    await button(p, decision).click();
    // The box is gone, so the text now stands among the comments.
    await expect(p.getByLabel(box)).toHaveCount(0);
    await expect(
      p.getByText(text, { exact: true }).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(p.getByText("Resolve open review comments")).toHaveCount(0);
  }
});
