import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import sharp from "sharp";
import {
  register,
  email,
  enroll,
  create,
  website,
  button,
  headers,
  root,
} from "./helpers";
test("LinkedIn photo approval, per-author quota and stale connection checks", async ({
  page: p,
}) => {
  test.setTimeout(90000);
  expect(process.env.APP_ENV).toBe("local");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const password = randomUUID();
    await register(p, email(), password);
    await enroll(p, password);
    const wid = await create(p, "Test gallery", "Tampa");
    const { campaign } = await website(db, wid, "LinkedIn");
    await p.goto("/workspace/studio/" + wid + "/" + campaign);
    await button(p, "Generate drafts").click();
    await expect(p.getByText("Saved version 1")).toBeVisible();
    const base = root + "/" + wid;
    const studio = base + "/campaigns/" + campaign + "/studio";
    const reviews = base + "/reviews";
    const path = reviews + "/linkedin";
    const post = async (url: string, data: object, status = 201) => {
      const res = await p.request.post(url, { headers, data });
      expect(res.status(), await res.text()).toBe(status);
      return res.json();
    };
    const image = await sharp({
      create: { width: 540, height: 400, channels: 3, background: "#236860" },
    })
      .png()
      .toBuffer();
    const uploaded = await p.request.post(studio + "/assets", {
      headers,
      multipart: {
        rights: "true",
        image: { name: "test.png", mimeType: "image/png", buffer: image },
      },
    });
    expect(uploaded.ok()).toBe(true);
    const { id: photo } = await uploaded.json();
    const version = await (await p.request.get(studio)).json();
    const snapshot = version.versions[0].snapshot;
    snapshot.items[0].graphic = {
      photo,
      logo: null,
      layout: "wide",
      alt: "Teal sample",
      color: "#123456",
      x: 50,
      y: 50,
      zoom: 1,
    };
    snapshot.items[0].assetIds = [photo];
    await post(studio, {
      revision: 1,
      campaignRevision: version.revision,
      snapshot,
    });
    const connect = { action: "connect", handle: "alex_demo", revision: 0 };
    await post(path, connect);
    await post(path, connect, 409);
    const prepare = async (slot: number) => {
      const { id } = await post(reviews + "/submit", {
        campaign,
        slot,
        revision: 2,
        target: null,
        linkedin: "alex_demo",
      });
      const publish = { action: "publish", id, revision: 1, version: 2 };
      if (slot === 0) await post(path, { ...publish, version: 1 }, 409);
      await post(reviews, { id, version: 1, action: "approve" });
      return publish;
    };
    const first = await prepare(0);
    await post(path, first);
    const { rows } = await db.query(
      "SELECT alt,jpeg FROM linkedin_demo_posts WHERE workspace_id=$1",
      [wid],
    );
    expect(rows[0].alt).toBe("Teal sample");
    expect(await sharp(rows[0].jpeg).metadata()).toMatchObject({
      format: "jpeg",
      width: 1200,
      height: 630,
    });
    await post(path, await prepare(1));
    const a = await prepare(2),
      b = await prepare(3);
    const results = await Promise.all(
      [a, b].map((data) => p.request.post(path, { headers, data })),
    );
    expect(results.map((r) => r.status()).sort()).toEqual([201, 409]);
    expect(await results.find((r) => r.status() === 409)!.text()).toContain(
      "quota",
    );
    const state = async () =>
      (await (await p.request.get(reviews)).json()).linkedin;
    expect((await state()).used).toBe(3);
    await post(path, { ...connect, handle: "harbor_company", revision: 1 });
    expect((await state()).used).toBe(0);
    await post(path, { ...connect, revision: 2 });
    expect((await state()).used).toBe(3);
  } finally {
    await db.end();
  }
});
