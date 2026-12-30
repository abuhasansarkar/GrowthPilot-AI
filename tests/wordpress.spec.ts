import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  register,
  email,
  enroll,
  create,
  website,
  button,
  headers,
  root,
  capture,
} from "./helpers";
test("WordPress draft recovery and draft-only staging", async ({ page: p }) => {
  test.setTimeout(90000);
  p.setDefaultTimeout(10000);
  expect(process.env.APP_ENV).toBe("local");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const password = randomUUID();
    await register(p, email(), password);
    await enroll(p, password);
    const wid = await create(p, "Harbor articles", "Tampa");
    const { campaign } = await website(db, wid, "WordPress");
    const reviews = root + "/" + wid + "/reviews";
    await p.goto("/workspace/studio/" + wid + "/" + campaign);
    await button(p, "Generate drafts").click();
    await expect(p.getByText("Saved version 1")).toBeVisible();
    const preview = p.getByRole("region", { name: "Preview" });
    await expect(preview.locator("article h3").first()).toBeVisible();
    await expect(
      preview.getByRole("link", { name: "Service details" }),
    ).toHaveAttribute("href", /demo\/source$/);
    await expect(
      preview.getByRole("link", { name: "Contact" }),
    ).toHaveAttribute("href", /demo\/cta$/);
    await p.getByRole("link", { name: "Send for review" }).click();
    await button(p, "Check connection").click();
    await expect(p.getByText(/Author Demo author/)).toBeVisible();
    await button(p, "Submit selected").click();
    await button(p, "Approve selected").click();
    await expect(button(p, "Simulate Create staging draft")).toBeVisible();
    const guidance = p.getByRole("region", { name: "Delivery check" });
    await expect(guidance).toContainText("Simulation");
    const row = async () =>
      (await (await p.request.get(reviews)).json()).rows[0];
    const { id } = await row();
    const set = (delivery: object) =>
      db.query(
        "UPDATE reviews SET delivery=$2::jsonb,version=version+1 WHERE id=$1",
        [id, JSON.stringify(delivery)],
      );
    const act = async (path: string, data: object) =>
      (
        await p.request.post(reviews + path, {
          headers,
          data: { id, version: (await row()).version, ...data },
        })
      ).status();
    const settle = (outcome: string) => act("/reconcile", { outcome });

    // Only an unknown or refused draft can be cleared, never a finished one.
    expect(await settle("not_sent")).toBe(409);
    for (const status of ["conflict", "uncertain"]) {
      await set({ status, reason: "Unknown outcome. Inspect staging." });
      await button(p, "Refresh queue").click();
      await expect(button(p, "Simulate Create staging draft")).toHaveCount(0);
      expect(await settle("sent")).toBe(409);
      await expect(guidance).toContainText("Do not retry yet");
      if (status === "uncertain") await capture(p, "wordpress-recovery");
      await button(p, "No draft in WordPress").click();
      await expect(
        p
          .getByRole("status")
          .filter({ hasText: /Owner confirmed there is no/ }),
      ).toBeVisible();
    }
    await button(p, "Simulate Create staging draft").click();
    await expect(button(p, "Simulate Publish on staging")).toBeVisible();
    const { remote } = (await row()).delivery;
    await set({ status: "uncertain", remote });
    expect(await settle("not_sent")).toBe(409);

    const inspectAuth = { mode: "demo", user: "", password: "" };
    expect(
      await act("/wordpress/inspect", {
        auth: { ...inspectAuth, mode: "staging" },
      }),
    ).toBe(403);
    const oldVersion = (await row()).version;
    await button(p, "Refresh queue").click();
    await button(p, "Simulate WordPress check").click();
    await expect(
      p.getByText(/Verified the unchanged WordPress draft/).first(),
    ).toBeVisible();
    expect((await row()).delivery).toMatchObject({
      status: "draft",
      remote: { id: remote.id },
    });
    expect(
      await act("/wordpress/inspect", {
        version: oldVersion,
        auth: inspectAuth,
      }),
    ).toBe(409);
    await expect(button(p, "Simulate Publish on staging")).toBeVisible();
    // A real staging draft offers no publish button while publishing is off.
    await set({ status: "draft", remote });
    await db.query(
      "UPDATE reviews SET snapshot=jsonb_set(snapshot,'{target,site}','\"https://staging.example.com\"') WHERE id=$1",
      [id],
    );
    await button(p, "Refresh queue").click();
    await expect(p.getByText(/Draft only\. Review and publish/)).toBeVisible();
    await expect(p.getByRole("button", { name: /Publish/ })).toHaveCount(0);
    await expect(guidance).toContainText("Draft only");
    await capture(p, "wordpress-draft-only");
    const auth = { mode: "staging", user: "author", password: "sample" };
    expect(await act("", { action: "publish", auth })).toBe(403);
    expect((await row()).delivery.status).toBe("draft");
  } finally {
    await db.end();
  }
});
