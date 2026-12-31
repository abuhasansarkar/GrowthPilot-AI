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
test("LinkedIn author binding, concurrent post, verification, revoke and reconnect", async ({
  page: p,
}) => {
  test.setTimeout(90000);
  expect(process.env.APP_ENV).toBe("local");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const password = randomUUID();
    await register(p, email(), password);
    await enroll(p, password);
    const other = await create(p, "Other client", "London");
    const wid = await create(p, "Harbor services", "Tampa");
    const { campaign } = await website(db, wid, "LinkedIn");
    await p.goto("/workspace/plan/" + wid);
    await expect(p.getByLabel("LinkedIn", { exact: true })).toHaveValue("8");
    await p.goto("/workspace/studio/" + wid + "/" + campaign);
    await button(p, "Generate drafts").click();
    await expect(p.getByText("Saved version 1")).toBeVisible();
    await p.getByRole("link", { name: "Send for review" }).click();
    await button(p, "Connect @harbor_company").click();
    await p.getByLabel("LinkedIn destination").selectOption("harbor_company");
    await button(p, "Submit selected").click();
    await button(p, "Approve selected").click();
    await expect(button(p, "Simulate LinkedIn post")).toBeVisible();
    const path = root + "/" + wid + "/reviews";
    const review = async () =>
      (await (await p.request.get(path)).json()).rows[0];
    const first = await review();
    expect(first.snapshot.linkedin).toBe("harbor_company");
    const send = (revision: number) =>
      p.request.post(path + "/linkedin", {
        headers,
        data: {
          id: first.id,
          action: "publish",
          revision,
          version: first.version,
        },
      });
    await button(p, "Connect @alex_demo").click();
    await expect(
      p.getByText("Reconnect the approved demo account."),
    ).toBeVisible();
    expect((await send(2)).status()).toBe(409);
    await button(p, "Connect @harbor_company").click();
    await expect(button(p, "Simulate LinkedIn post")).toBeVisible();
    const responses = await Promise.all([send(3), send(3)]);
    expect(responses.map((r) => r.status())).toEqual([201, 201]);
    await button(p, "Refresh queue").click();
    await button(p, "Verify LinkedIn receipt").click();
    await expect(
      p.getByText(/Verified against the local LinkedIn/),
    ).toBeVisible();
    const { rows } = await db.query(
      "SELECT handle,caption,octet_length(jpeg) AS bytes FROM linkedin_demo_posts WHERE workspace_id=$1",
      [wid],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ handle: "harbor_company", bytes: 0 });
    expect(rows[0].caption).toContain("utm_source=linkedin");
    const data = { action: "verify", id: first.id };
    expect(
      (
        await p.request.post(root + "/" + other + "/reviews/linkedin", {
          headers,
          data,
        })
      ).status(),
    ).toBe(404);
    expect(
      (await p.request.post(path + "/instagram", { headers, data })).status(),
    ).toBe(409);
    await p.getByText("LinkedIn capabilities", { exact: true }).click();
    await capture(p, "linkedin");
    await button(p, "Revoke LinkedIn demo").click();
    await expect(p.getByText("Demo access revoked.")).toBeVisible();
    expect(
      (await p.request.post(path + "/linkedin", { headers, data })).status(),
    ).toBe(409);
    await button(p, "Reconnect @harbor_company").click();
    await button(p, "Verify LinkedIn receipt").click();
    await expect(
      p.getByText(/Verified against the local LinkedIn/),
    ).toBeVisible();
    await button(p, "Connect @alex_demo").click();
    await p.getByLabel("Selected item").selectOption("1");
    await p.getByLabel("LinkedIn destination").selectOption("alex_demo");
    await button(p, "Submit selected").click();
    await button(p, "Approve selected").click();
    await button(p, "Simulate LinkedIn post").click();
    await expect(
      p.getByText("Simulated LinkedIn post saved locally."),
    ).toBeVisible();
    expect((await review()).snapshot.linkedin).toBe("alex_demo");
    await p.goto("/workspace/calendar/" + wid);
    await expect(
      p.getByText(
        "Demo posts for Instagram, LinkedIn, Google Business, Threads and Pinterest cannot be scheduled.",
      ),
    ).toBeVisible();
  } finally {
    await db.end();
  }
});
