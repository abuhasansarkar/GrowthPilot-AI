import { test, expect, type Page } from "@playwright/test";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import {
  email,
  register,
  enroll,
  create,
  button,
  capture,
  person,
  root,
  headers,
} from "./helpers";
const plan = async (p: Page, name: string, state: string) => {
  const card = p.getByRole("region", { name: "Current plan" });
  await expect(
    card.getByRole("heading", { name: name + " plan", exact: true }),
  ).toBeVisible();
  await expect(card.getByText(state, { exact: true })).toBeVisible();
};
test("owner sandbox billing, expiry, data export and audited support", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(90000);
  p.setDefaultTimeout(9000);
  const password = randomUUID();
  await register(p, email(), password);
  await enroll(p, password);
  const id = await create(p, "Billing demo", "Tampa");
  await p.getByRole("link", { name: "Billing", exact: true }).click();
  await button(p, "Preview solo").click();
  await plan(p, "Trial", "Trial");
  await button(p, "Confirm sandbox checkout").click();
  await plan(p, "Solo", "Active");
  await button(p, "Preview agency").click();
  await button(p, "Confirm sandbox checkout").click();
  await button(p, "Downgrade next cycle").click();
  await expect(p.getByText("Next cycle: Solo")).toBeVisible();
  await capture(p, "billing");
  await button(p, "Simulate renewal").click();
  await plan(p, "Solo", "Active");
  await button(p, "Cancel at term end").click();
  await plan(p, "Solo", "Cancelled");
  await button(p, "Advance to term end").click();
  await plan(p, "Solo", "Read only");
  expect(
    (
      await p.request.post(root + "/" + id + "/campaigns", {
        headers,
        data: { action: "compile" },
      })
    ).status(),
  ).toBe(403);
  // Every other page says it too, and shows the way back.
  const ended = p.getByText(/Your Solo plan has ended, so nothing new can be/);
  await expect(ended).toHaveCount(0);
  await p.getByRole("link", { name: "Ideas", exact: true }).click();
  await expect(ended).toBeVisible();
  await capture(p, "plan-ended");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL }),
    editor = await person(browser);
  try {
    await db.query(
      `INSERT INTO memberships(workspace_id,user_id,role) SELECT $1,id,'editor' FROM "user" WHERE email=$2`,
      [id, editor.address],
    );
    await editor.page.goto("/workspace/ideas/" + id);
    await expect(
      editor.page.getByText(/so it is read only. The owner can choose a plan/),
    ).toBeVisible();
    await expect(
      editor.page.getByRole("link", { name: "Choose a plan" }),
    ).toHaveCount(0);
    // The worker tells the owner, and the message leads to Billing.
    await expect
      .poll(
        async () =>
          (
            await db.query(
              "SELECT count(*)::int AS n FROM notices WHERE workspace_id=$1 AND kind='plan_ended'",
              [id],
            )
          ).rows[0].n,
        { timeout: 20000 },
      )
      .toBe(1);
  } finally {
    await editor.page.context().close();
    await db.end();
  }
  await p.getByRole("link", { name: "Choose a plan" }).click();
  await expect(p).toHaveURL(new RegExp("/workspace/billing/" + id));
  await p.getByText("Download automation data", { exact: true }).click();
  const archive = p.waitForEvent("download");
  await p.getByRole("link", { name: "Export automation data" }).click();
  expect((await archive).suggestedFilename()).toBe("automation.json");
  const growth = p.waitForEvent("download");
  await p
    .getByText("Download sales and strategy data", { exact: true })
    .click();
  await p.getByRole("link", { name: "Export sales and strategy data" }).click();
  expect((await growth).suggestedFilename()).toBe("sales-strategy.json");
  const download = p.waitForEvent("download");
  await p.getByRole("link", { name: "Export workspace" }).click();
  expect((await download).suggestedFilename()).toBe("workspace.json");
  await button(p, "Open diagnostics").click();
  await expect(p.locator("pre")).toContainText(id.slice(0, 6));
  await expect(p.locator("pre")).not.toContainText(id);
  await p.getByText("Request deletion", { exact: true }).click();
  await button(p, "Confirm deletion request").click();
  await expect(p.getByText(/Deletion requested /)).toBeVisible();
});

test("checkout redirect has no authority, delayed activation and audited replay", async ({
  page: p,
}) => {
  test.setTimeout(90000);
  expect(process.env.APP_ENV).toBe("local");
  const password = randomUUID();
  await register(p, email(), password);
  await enroll(p, password);
  const id = await create(p, "Reconciliation demo", "Tampa");
  await p.goto("/workspace/billing/" + id + "?success=true&plan=agency");
  await plan(p, "Trial", "Trial");
  const forged = await p.request.post("/v1/billing/sandbox/webhook", {
    headers: { "x-signature": "0".repeat(64) },
    data: { workspace: id },
  });
  expect(forged.status()).toBe(403);
  await button(p, "Preview solo").click();
  await p.getByLabel("Delay next billing event").check();
  await button(p, "Confirm sandbox checkout").click();
  await expect(p.getByText(/Provider event delayed/)).toBeVisible();
  await plan(p, "Trial", "Trial");
  await button(p, "Reconcile").click();
  await plan(p, "Solo", "Active");
  await p.getByText(/Webhook inbox/).click();
  await button(p, "Replay event 1").click();
  await expect(p.getByText("duplicate", { exact: true })).toBeVisible();
  await expect(p.getByRole("link", { name: /Download SIM/ })).toHaveCount(1);
  await button(p, "Open diagnostics").click();
  await expect(p.locator("pre")).toContainText("active");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const result = await db.query(
      "SELECT action FROM access_events WHERE workspace_id=$1 AND action IN ('billing_replay','billing_support','billing_reconcile') ORDER BY action",
      [id],
    );
    expect(result.rows.map((r) => r.action)).toEqual([
      "billing_reconcile",
      "billing_replay",
      "billing_support",
    ]);
  } finally {
    await db.end();
  }
});
