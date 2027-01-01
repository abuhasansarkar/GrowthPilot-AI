import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import sharp from "sharp";
import {
  button,
  register,
  enroll,
  create,
  website,
  email,
  capture,
  headers,
  root,
} from "./helpers";
test("Instagram demo binds the approved photo to its account and verifies one receipt", async ({
  page: p,
}) => {
  test.setTimeout(100000);
  expect(process.env.APP_ENV).toBe("local");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const password = randomUUID();
    await register(p, email(), password);
    await enroll(p, password);
    const other = await create(p, "Second business", "London");
    const wid = await create(p, "Image studio", "Tampa");
    const { campaign } = await website(db, wid, "Instagram");
    await p.goto("/workspace/studio/" + wid + "/" + campaign);
    await button(p, "Generate drafts").click();
    await expect(p.getByText("Saved version 1")).toBeVisible();
    await p.getByText("Graphics & image rights").click();
    await p.getByLabel(/I have rights/).check();
    // A storage that is away is not the fault of the picture.
    const away = "The picture storage did not answer. Try again in a moment.";
    await p.route(
      "**/studio/assets",
      (route) => route.fulfill({ status: 503, json: { message: away } }),
      { times: 1 },
    );
    await p.getByLabel("Upload photo").setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: Buffer.from("picture"),
    });
    await expect(p.getByText(away)).toBeVisible();
    await p.getByLabel("Upload photo").setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: await sharp({
        create: { width: 500, height: 500, channels: 3, background: "#7da9b1" },
      })
        .png()
        .toBuffer(),
    });
    await expect(p.getByText(away)).toHaveCount(0);
    await p.getByLabel("Image alt text").fill("Blue sample");
    await button(p, "Square").click();
    await expect
      .poll(() =>
        p
          .getByAltText("Blue sample")
          .evaluate((e: HTMLImageElement) => e.naturalWidth),
      )
      .toBe(1080);
    await button(p, "Attach graphic").click();
    await expect(p.getByText("Saved version 2")).toBeVisible();
    await p.getByRole("link", { name: "Send for review" }).click();
    await button(p, "Connect @studio_demo").click();
    await p.getByLabel("Instagram destination").selectOption("studio_demo");
    await button(p, "Submit selected").click();
    await button(p, "Approve selected").click();
    await expect(button(p, "Simulate Instagram post")).toBeVisible();
    const path = root + "/" + wid + "/reviews";
    const review = async () =>
      (await (await p.request.get(path)).json()).rows[0];
    const first = await review();
    const publish = (revision: number) =>
      p.request.post(path + "/instagram", {
        headers,
        data: {
          action: "publish",
          id: first.id,
          version: first.version,
          revision,
        },
      });
    await button(p, "Connect @harbor_demo").click();
    await expect(
      p.getByText("Reconnect the approved demo account."),
    ).toBeVisible();
    expect((await publish(2)).status()).toBe(409);
    await button(p, "Connect @studio_demo").click();
    await button(p, "Simulate Instagram post").click();
    await expect(p.getByText(/Simulated receipt /)).toBeVisible();
    expect((await publish(3)).ok()).toBeTruthy();
    await button(p, "Verify Instagram receipt").click();
    await expect(p.getByText(/Verified against the local/)).toBeVisible();
    const result = await db.query(
      "SELECT jpeg,caption FROM instagram_demo_posts WHERE workspace_id=$1",
      [wid],
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].caption).toContain("utm_source=instagram");
    expect(await sharp(result.rows[0].jpeg).metadata()).toMatchObject({
      format: "jpeg",
      width: 1080,
      height: 1080,
    });
    const verify = { action: "verify", id: first.id };
    expect(
      (
        await p.request.post(root + "/" + other + "/reviews/instagram", {
          headers,
          data: verify,
        })
      ).status(),
    ).toBe(404);
    await p.getByText("Account capabilities", { exact: true }).click();
    await capture(p, "instagram");
    await button(p, "Revoke Instagram demo").click();
    await expect(p.getByText("Demo access revoked.")).toBeVisible();
    expect(
      (
        await p.request.post(path + "/instagram", { headers, data: verify })
      ).status(),
    ).toBe(409);
    await button(p, "Reconnect @studio_demo").click();
    await button(p, "Verify Instagram receipt").click();
    await expect(p.getByText(/Verified against the local/)).toBeVisible();
    // Reuse the approved test image in three distinct, freshly reviewed slots.
    const studio = root + "/" + wid + "/campaigns/" + campaign + "/studio";
    const version = await (await p.request.get(studio)).json();
    const snapshot = version.versions[0].snapshot;
    for (const index of [1, 2, 3]) {
      snapshot.items[index].graphic = snapshot.items[0].graphic;
      snapshot.items[index].assetIds = snapshot.items[0].assetIds;
    }
    const saved = await p.request.post(studio, {
      headers,
      data: { revision: 2, campaignRevision: version.revision, snapshot },
    });
    expect(saved.ok(), await saved.text()).toBeTruthy();
    const send = async (slot: number) => {
      const submitted = await p.request.post(path + "/submit", {
        headers,
        data: {
          campaign,
          revision: 3,
          slot,
          target: null,
          instagram: "studio_demo",
        },
      });
      expect(submitted.ok(), await submitted.text()).toBeTruthy();
      const { id } = await submitted.json();
      const approve = await p.request.post(path, {
        headers,
        data: { id, version: 1, action: "approve" },
      });
      expect(approve.ok(), await approve.text()).toBeTruthy();
      return () =>
        p.request.post(path + "/instagram", {
          headers,
          data: { action: "publish", id, version: 2, revision: 5 },
        });
    };
    const second = await send(1);
    expect((await second()).status()).toBe(201);
    const a = await send(2),
      b = await send(3);
    const raced = await Promise.all([a(), b()]);
    expect(raced.map((r) => r.status()).sort()).toEqual([201, 409]);
    expect(await raced.find((r) => r.status() === 409)!.text()).toContain(
      "quota",
    );
    expect(
      (
        await db.query(
          "SELECT count(*)::int AS total FROM instagram_demo_posts WHERE workspace_id=$1",
          [wid],
        )
      ).rows[0].total,
    ).toBe(3);
  } finally {
    await db.end();
  }
});
