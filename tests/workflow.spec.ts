import { test, expect } from "@playwright/test";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import {
  register,
  button,
  create,
  website,
  headers,
  email,
  capture,
} from "./helpers";
test("preview checks weekly eligibility without creating a rule, charging or drafting", async ({
  page: p,
}) => {
  test.setTimeout(100000);
  expect(process.env.APP_ENV).toBe("local");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    await register(p, email(), randomUUID());
    const wid = await create(p, "Workshop", "Tampa");
    const { campaign } = await website(db, wid);
    const path = "/v1/workspaces/" + wid + "/automation";
    const counts = async () =>
      (
        await db.query(
          `SELECT (SELECT count(*) FROM rules WHERE workspace_id=$1) rules,(SELECT count(*) FROM usage_ledger WHERE workspace_id=$1) usage,(SELECT count(*) FROM reviews WHERE workspace_id=$1) reviews,(SELECT count(*) FROM automation_queue WHERE workspace_id=$1) jobs`,
          [wid],
        )
      ).rows[0];
    await p.goto("/workspace/automation/" + wid);
    const cap = p.getByLabel("Monthly draft cap");
    await cap.fill("1");
    const createForm = p.locator(".gp-rule-new");
    await createForm.getByLabel("Pending reviews reach").fill("3");
    await createForm.getByLabel("This campaign needs changes").check();
    await createForm.getByLabel("Workspace publishing is paused").check();
    await db.query(
      "INSERT INTO delivery_controls(workspace_id,actor,paused,reason) SELECT workspace_id,user_id,true,'Local preview test' FROM memberships WHERE workspace_id=$1 AND role='owner'",
      [wid],
    );
    const before = await counts();
    const wait = p.waitForResponse(
      (r) => r.url().endsWith(path) && r.request().method() === "POST",
    );
    await button(p, "Preview rule").click();
    const response = await wait;
    expect(response.ok()).toBe(true);
    const body = response.request().postDataJSON();
    expect(body).toMatchObject({ action: "rule_preview", campaign, cap: 1 });
    const preview = p.getByRole("region", { name: "Rule preview" });
    await expect(preview).toContainText("Nothing saved or sent");
    const simulated = await response.json();
    expect(simulated.drafts).toEqual([]);
    expect(simulated.check).toMatchObject({
      paused: true,
      pending: 0,
      changes: 0,
    });
    await expect(preview).toContainText("Would skip this run");
    await expect(preview).toContainText("Workspace publishing is paused.");
    expect(
      (
        await p.request.post(path, {
          headers,
          data: { ...body, conditions: { ...body.conditions, reviewLimit: 0 } },
        })
      ).status(),
    ).toBe(400);
    await db.query(
      "UPDATE delivery_controls SET paused=false WHERE workspace_id=$1",
      [wid],
    );
    const again = p.waitForResponse(
      (r) => r.url().endsWith(path) && r.request().method() === "POST",
    );
    await button(p, "Preview rule").click();
    expect((await (await again).json()).drafts.length).toBeLessThanOrEqual(1);
    await expect(preview).toContainText("Conditions clear");
    await p.evaluate(() => window.scrollTo(0, 0));
    await capture(p, "rule-preview");
    if (process.env.GP_ENGINE_SHOTS === "1")
      await p
        .getByRole("heading", { name: "Weekly draft rule" })
        .locator("..")
        .screenshot({ path: ".local/engine-shots/rule-panel.png" });
    expect(await counts()).toEqual(before);
    await cap.fill("2");
    await expect(preview).toHaveCount(0);
    expect(
      (
        await p.request.post(path, {
          headers,
          data: { ...body, reviewer: randomUUID() },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await p.request.post(path, {
          headers,
          data: { ...body, campaign: randomUUID() },
        })
      ).status(),
    ).toBe(400);
    expect(await counts()).toEqual(before);
    await button(p, "Create rule").click();
    await expect(p.getByText("Rule created.")).toBeVisible();
    const current = async () =>
      (await (await p.request.get(path)).json()).rules[0];
    const original = await current();
    await db.query(
      "UPDATE delivery_controls SET paused=true WHERE workspace_id=$1",
      [wid],
    );
    const queued = await counts();
    await button(p, "Create drafts now").click();
    await expect
      .poll(async () => (await current()).runs[0]?.reason, { timeout: 20000 })
      .toMatch(/Skipped.*publishing is paused/);
    const after = await counts();
    expect(after.usage).toBe(queued.usage);
    expect(after.reviews).toBe(queued.reviews);
    await p.reload();
    await expect(p.getByText(/Last run · Skipped/)).toBeVisible();
    const saved = await current();
    expect(saved.used).toBe(0);
    expect(saved.revision).toBeGreaterThan(original.revision);
    await db.query(
      "UPDATE delivery_controls SET paused=false WHERE workspace_id=$1",
      [wid],
    );
    expect(saved.conditions).toEqual(body.conditions);
    const edit = p.locator(".gp-rule-editor");
    await edit.locator("summary").click();
    await edit.getByLabel("Pending reviews reach").fill("5");
    await button(p, "Check conditions").click();
    await expect(edit).toContainText("Conditions clear");
    expect((await current()).revision).toBe(saved.revision);
    await button(p, "Save conditions").click();
    await expect(p.getByText("Conditions saved.")).toBeVisible();
    expect((await current()).conditions.reviewLimit).toBe(5);
    expect((await current()).next).toBe(saved.next);
    const stale = {
      action: "rule_conditions",
      id: saved.id,
      revision: saved.revision,
      conditions: saved.conditions,
    };
    expect(
      (await p.request.post(path, { headers, data: stale })).status(),
    ).toBe(409);
    await p.reload();
    await expect(edit.locator("summary")).toContainText("5 pending reviews");
    await edit.locator("summary").click();
    await edit.getByLabel("Pending reviews reach").fill("");
    await edit.getByLabel("This campaign needs changes").uncheck();
    await edit.getByLabel("Workspace publishing is paused").uncheck();
    await button(p, "Save conditions").click();
    await expect(edit.locator("summary")).toContainText("None");
    await button(p, "Pause rule").click();
    await expect(button(p, "Resume rule")).toBeVisible();
    await edit.locator("summary").click();
    await edit.getByLabel("Pending reviews reach").fill("4");
    await button(p, "Save conditions").click();
    await expect(edit.locator("summary")).toContainText("4 pending reviews");
    expect((await current()).state).toBe("paused");

    await button(p, "Preview rule").click();
    await expect(
      p.getByText("This campaign already has a rule."),
    ).toBeVisible();
    await button(p, "Revoke rule").click();
    await button(p, "Confirm revoking rule").click();
    await expect(p.getByText("Existing drafts were kept.")).toBeVisible();
    await expect(edit).toHaveCount(0);
    expect(
      (
        await p.request.post(path, {
          headers,
          data: { ...stale, revision: (await current()).revision },
        })
      ).status(),
    ).toBe(409);
  } finally {
    await db.end();
  }
});
