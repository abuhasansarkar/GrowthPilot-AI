import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { button, capture, create, email, register, website } from "./helpers";
test("navigation, phone menu, home actions, settings and recovery pages", async ({
  page: p,
}) => {
  test.setTimeout(120000);
  expect(process.env.APP_ENV).toBe("local");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    await register(p, email(), randomUUID());
    // Sign-up may wait out its rate limit, so listen from here.
    const errors: string[] = [];
    p.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("404"))
        errors.push(m.text());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    const wid = await create(p, "Harbor Wash", "Tampa");
    const { campaign } = await website(db, wid);
    await db.query(
      "INSERT INTO brand_facts(workspace_id,page_id,field,value,original,state) SELECT workspace_id,page_id,'cta','/quote','/quote','approved' FROM brand_facts WHERE workspace_id=$1",
      [wid],
    );
    const nav = p.getByRole("navigation", { name: "Workspace" });
    const heading = p.locator("main h1");
    await p.setViewportSize({ width: 1440, height: 900 });
    for (const [name, title] of [
      ["Ideas", "Ideas"],
      ["Planner", "Campaign planner"],
      ["Content Studio", "Content Studio"],
      ["Approvals", "Approval queue"],
      ["Calendar", "Calendar"],
      ["Client portal", "Client portal"],
      ["Automation", "Automation"],
      ["Insights", "Insights"],
      ["Brand Hub", "Brand Hub"],
      ["Billing", "Billing and usage"],
      ["Settings", "Settings"],
      ["Home", "Harbor Wash"],
    ] as const) {
      const link = nav.getByRole("link", { name, exact: true });
      await link.click();
      await expect(heading).toHaveText(title);
      await expect(p).toHaveTitle(
        name === "Home" ? "GrowthPilot" : name + " · GrowthPilot",
      );
      await expect(link).toHaveAttribute("aria-current", "page");
    }

    // The studio list leads to the campaign without copying an address.
    await nav.getByRole("link", { name: "Content Studio" }).click();
    await p
      .getByRole("main")
      .getByRole("link", { name: /Quote requests/ })
      .click();
    await expect(p).toHaveURL(new RegExp(campaign + "$"));
    await button(p, "Generate drafts").click();
    await expect(p.getByText("Saved version 1")).toBeVisible();
    await p.getByRole("link", { name: "Send for review" }).click();
    await button(p, "Submit selected").click();
    await expect(
      p.getByRole("button", { name: /Facebook, version 1 In review/ }),
    ).toBeVisible();

    // Home counts the real item and opens it.
    await nav.getByRole("link", { name: "Home" }).click();
    await expect(
      p.getByRole("link", { name: /Waiting for review 1/ }),
    ).toBeVisible();
    await expect(
      p.getByRole("heading", { name: "Ready for your review" }),
    ).toBeVisible();
    // An item for another reviewer is not offered as the owner's decision.
    const { rows } = await db.query(
      "SELECT id,reviewer FROM reviews WHERE workspace_id=$1",
      [wid],
    );
    await db.query("UPDATE reviews SET reviewer=$1 WHERE id=$2", [
      randomUUID(),
      rows[0].id,
    ]);
    await p.reload();
    await expect(
      p.getByRole("heading", { name: "Waiting for a reviewer" }),
    ).toBeVisible();
    await expect(
      p.getByRole("heading", { name: "Ready for your review" }),
    ).toHaveCount(0);
    await db.query("UPDATE reviews SET reviewer=$1 WHERE id=$2", [
      rows[0].reviewer,
      rows[0].id,
    ]);
    await p.reload();
    await capture(p, "home");

    // The phone menu opens, traps nothing and closes by Escape or by a choice.
    await p.setViewportSize({ width: 360, height: 800 });
    const link = nav.getByRole("link", { name: "Settings" });
    await expect(link).toBeHidden();
    await button(p, "Open menu").click();
    await expect(link).toBeVisible();
    await p.screenshot({
      path:
        process.env.GP_ENGINE_SHOTS === "1"
          ? ".local/engine-shots/menu-360.png"
          : "docs/evidence/UI-Refresh/menu-360.png",
    });
    await p.keyboard.press("Escape");
    await expect(link).toBeHidden();
    await button(p, "Open menu").click();
    await link.click();
    await expect(heading).toHaveText("Settings");
    await expect(link).toBeHidden();
    await expect(p.getByLabel("Invite email")).toBeVisible();
    await expect(button(p, "Sign out other sessions")).toBeVisible();
    await capture(p, "settings");

    // On a phone a choice in the list brings its detail into view.
    await p.setViewportSize({ width: 390, height: 800 });
    await p.goto("/workspace/reviews/" + wid);
    await p.getByRole("button", { name: /Facebook, version 1/ }).click();
    await expect(
      p.getByRole("heading", { name: "Exact content" }),
    ).toBeInViewport();

    // An unfinished edit asks before leaving.
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.goto("/workspace/plan/" + wid);
    await p.getByLabel("Week 1 goal").fill("Bring in spring enquiries");
    p.once("dialog", (d) => d.dismiss());
    await nav.getByRole("link", { name: "Calendar" }).click();
    await expect(heading).toHaveText("Campaign planner");
    await button(p, "Save edits").click();
    await expect(p.getByText("All week edits are saved.")).toBeVisible();
    await nav.getByRole("link", { name: "Calendar" }).click();
    await expect(heading).toHaveText("Calendar");
    expect(errors).toEqual([]);

    // A wrong address keeps a way back.
    expect((await p.goto("/workspace/nothing"))?.status()).toBe(404);
    await p.locator('main a[href="/workspace"]').click();
    await expect(heading).toHaveText("Harbor Wash");
    expect((await p.goto("/nothing-here"))?.status()).toBe(404);
    await expect(p.locator("main h1")).toHaveCount(1);
  } finally {
    await db.end();
  }
});
