import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  button,
  capture,
  create,
  email,
  headers,
  mail,
  person,
  register,
  root,
  website,
} from "./helpers";
test("ideas, command bar, filters, profile, activity log and leaving", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(170000);
  expect(process.env.APP_ENV).toBe("local");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  const editor = await person(browser);
  try {
    await register(p, email(), randomUUID());
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.setViewportSize({ width: 1440, height: 900 });
    const wid = await create(p, "Harbor Wash", "Tampa");
    const base = root + "/" + wid;
    const { campaign } = await website(db, wid);
    await db.query(
      "INSERT INTO brand_facts(workspace_id,page_id,field,value,original,state) SELECT workspace_id,page_id,'cta','/quote','/quote','approved' FROM brand_facts WHERE workspace_id=$1",
      [wid],
    );
    const nav = p.getByRole("navigation", { name: "Workspace" });
    const heading = p.locator("main h1");
    // The textarea sits inside its label, so its text becomes part of the label.
    const command = p.getByRole("textbox", { name: /^Command/ });
    const call = (
      who: Page,
      method: "get" | "post" | "put",
      path: string,
      data?: object,
    ) =>
      who.request[method](base + path, { headers, data }).then((r) =>
        r.status(),
      );

    // An idea is saved, edited, found and planned.
    await nav.getByRole("link", { name: "Ideas" }).click();
    await expect(p.getByText("No ideas saved yet")).toBeVisible();
    await button(p, "Add idea").click();
    await p.getByLabel("Idea", { exact: true }).fill("Before and after photos");
    await p.getByLabel(/^Tags/).fill("Spring, driveway, spring");
    await button(p, "Save idea").click();
    const board = p.getByRole("region", { name: "New", exact: true });
    await expect(board.getByText("spring", { exact: true })).toHaveCount(1);
    await button(p, "Edit Before and after photos").click();
    await p.getByLabel("Notes").fill("Ask Harbor Wash for two photos");
    await button(p, "Save idea").click();
    await expect(board.getByText("Ask Harbor Wash")).toBeVisible();
    await capture(p, "ideas");
    await p.setViewportSize({ width: 1440, height: 900 });
    const rows = await (
      await p.request.get(base + "/ideas", { headers })
    ).json();
    // An old copy cannot overwrite the newer text.
    expect(
      await call(p, "post", "/ideas", {
        action: "move",
        id: rows[0].id,
        revision: 1,
        stage: "done",
      }),
    ).toBe(409);
    await button(p, "Plan from this").click();
    await expect(heading).toHaveText("Campaign planner");
    await expect(command).toHaveValue(/Before and after photos/);
    await p.getByLabel("Goal", { exact: true }).fill("Photo requests");
    await p.getByLabel("Audience").fill("Homeowners");
    await p.getByLabel("Start date").fill("2030-01-07");
    for (const day of ["Tuesday", "Thursday"])
      await p.getByLabel(day, { exact: true }).uncheck();
    for (const day of ["Monday", "Friday"])
      await p.getByLabel(day, { exact: true }).check();
    await button(p, "Compile plan").click();
    await expect(p.getByLabel("Website date")).toHaveValue("2030-01-07");
    const dates = await p.locator(".week-item input[type=date]").all();
    for (const input of dates)
      expect([1, 5]).toContain(new Date(await input.inputValue()).getUTCDay());
    await nav.getByRole("link", { name: "Ideas" }).click();
    await expect(
      p
        .getByRole("region", { name: "Planned" })
        .getByText("Before and after photos"),
    ).toBeVisible();

    // The command bar opens by keyboard, finds records and starts a plan.
    await p.keyboard.press("Control+k");
    const box = p.getByRole("combobox", { name: "Search or type a command" });
    await expect(box).toBeFocused();
    await box.fill("before");
    await expect(
      p.getByRole("option", { name: /Before and after photos Idea/ }),
    ).toBeVisible();
    await box.fill("calen");
    await p.keyboard.press("Enter");
    await expect(heading).toHaveText("Calendar");
    await p.keyboard.press("Control+k");
    await box.fill("Two Facebook posts about spring cleaning on Monday");
    await p.keyboard.press("Enter");
    await expect(command).toHaveValue(
      "Two Facebook posts about spring cleaning on Monday",
    );
    await button(p, "Extract fields").click();
    await expect(p.getByLabel("Monday", { exact: true })).toBeChecked();
    await expect(p.getByLabel("Tuesday", { exact: true })).not.toBeChecked();
    await p.keyboard.press("Control+k");
    await expect(box).toBeFocused();
    await p.keyboard.press("Escape");
    await expect(box).toBeHidden();

    // Credits and recent runs use the ledger, and one plan costs one credit.
    const usage = p.getByText("1 of 12 credits used");
    await expect(usage).toBeHidden();
    await button(p, "11 credits left").click();
    await expect(usage).toBeVisible();
    await expect(p.getByText("Campaign plan, 1 credit")).toBeVisible();
    await p.keyboard.press("Escape");
    await expect(usage).toBeHidden();
    const alerts = p.getByRole("link", { name: /^See all and set email/ });
    await expect(alerts).toBeHidden();
    await p.getByRole("button", { name: /^Notices, / }).click();
    await expect(alerts).toBeVisible();
    await p.keyboard.press("Escape");
    await expect(alerts).toBeHidden();

    // Approval filters narrow the list, survive a reload and reset.
    await p.goto("/workspace/studio/" + wid + "/" + campaign);
    await button(p, "Generate drafts").click();
    await expect(p.getByText("Saved version 1")).toBeVisible();
    await p.getByRole("link", { name: "Send for review" }).click();
    await button(p, "Submit selected").click();
    const listed = p
      .getByRole("region", { name: "Reviews" })
      .getByRole("button", { name: /version 1/ });
    await expect(listed).toHaveCount(1);
    await p.getByLabel("Selected item").selectOption("1");
    await button(p, "Submit selected").click();
    await expect(listed).toHaveCount(2);
    await expect(
      nav.getByRole("link", { name: "Approvals 2 for you to decide" }),
    )
      .toBeVisible({ timeout: 1000 })
      .catch(async () => {
        await nav.getByRole("link", { name: "Calendar" }).click();
        await expect(
          nav.getByRole("link", { name: "Approvals 2 for you to decide" }),
        ).toBeVisible();
      });
    await p.goto("/workspace/reviews/" + wid + "?status=approved");
    await expect(p.getByText("No post matches these filters.")).toBeVisible();
    await p.goto("/workspace/reviews/" + wid);
    await expect(p.getByLabel("Filter by status")).toHaveValue("approved");
    await button(p, "Reset filters").click();
    await expect(listed).toHaveCount(2);
    await p.getByLabel("Search reviews").fill("nothing like this");
    await expect(listed).toHaveCount(0);
    await capture(p, "approvals-filters");
    await p.setViewportSize({ width: 1440, height: 900 });

    // The owner corrects the profile. A stale form is refused.
    await nav.getByRole("link", { name: "Settings" }).click();
    await p.getByLabel("City").fill("Orlando");
    await p.getByLabel("Business name").fill("Harbor Wash Florida");
    await button(p, "Save profile").click();
    await expect(p.getByText("Business profile saved.")).toBeVisible();
    await nav.getByRole("link", { name: "Home" }).click();
    await expect(heading).toHaveText("Harbor Wash Florida");
    await expect(p.getByText("Orlando")).toBeVisible();
    const profile = {
      name: "Old form",
      timezone: "UTC",
      locale: "en-US",
      city: "",
      service: "",
      cta: "",
      revision: 1,
    };
    expect(await call(p, "put", "", profile)).toBe(409);

    // The editor joins, sees no owner tools and can leave.
    expect(
      await call(p, "post", "/access", {
        action: "invite",
        email: editor.address,
        role: "editor",
      }),
    ).toBe(201);
    await editor.page.goto(await mail(editor.address, "Join"));
    await button(editor.page, "Accept invitation").click();
    await expect(editor.page.locator("main h1")).toHaveText(
      "Harbor Wash Florida",
    );
    expect(await call(editor.page, "get", "/ideas")).toBe(200);
    expect(await call(editor.page, "get", "/activity")).toBe(403);
    expect(
      await call(editor.page, "put", "", { ...profile, revision: 2 }),
    ).toBe(403);
    expect(await call(p, "post", "/access", { action: "leave" })).toBe(409);
    await editor.page.goto("/workspace/settings");
    await expect(editor.page.getByText("Activity log")).toHaveCount(0);
    editor.page.once("dialog", (d) => d.accept());
    await button(editor.page, "Leave workspace").click();
    await expect(editor.page.getByText("No workspaces yet")).toBeVisible();
    expect(await call(editor.page, "get", "/overview")).toBe(404);
    expect(await call(editor.page, "get", "/search?q=before")).toBe(404);

    await p.goto("/workspace/settings");
    const log = p.getByRole("region", { name: "Activity log" });
    await expect(log.getByText("Left the workspace")).toBeVisible();
    await log.getByLabel("Filter activity").selectOption("content");
    await expect(log.getByText("Left the workspace")).toHaveCount(0);
    await expect(log.getByText("Added an idea")).toBeVisible();
    await capture(p, "settings-owner");
    expect(errors).toEqual([]);
  } finally {
    await editor.page.context().close();
    await db.end();
  }
});
test("public pages explain the product without a sign-in", async ({
  page: p,
}) => {
  for (const [name, title] of [
    ["pricing", "Pick a plan by how much you publish"],
    ["support", "Help"],
    ["status", "Status"],
    ["terms", "Terms"],
  ] as const) {
    const response = await p.goto("/" + name);
    const sent = response!.headers();
    expect(sent["x-content-type-options"]).toBe("nosniff");
    expect(sent["content-security-policy"]).toContain("frame-ancestors 'none'");
    await expect(p.locator("main h1")).toHaveText(title);
    await capture(p, "public-" + name);
  }
  await p.goto("/pricing");
  await expect(p.getByRole("cell", { name: "24 each month" })).toBeVisible();
  await p.getByText("What uses a credit?").click();
  await expect(p.getByText(/Building a plan uses one credit/)).toBeVisible();
  await p.goto("/");
  await p
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Pricing" })
    .click();
  await expect(p).toHaveURL(/pricing$/);
  await expect(
    p.getByRole("heading", { name: "Then pick one of two plans" }),
  ).toBeInViewport();
});
