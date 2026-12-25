import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import sharp from "sharp";
import { day } from "../packages/contracts/planner";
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
test("Threads profile, text limit, photo, quota, receipt and attribution", async ({
  page: p,
}) => {
  test.setTimeout(120000);
  p.setDefaultTimeout(10000);
  expect(process.env.APP_ENV).toBe("local");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const password = randomUUID();
    await register(p, email(), password);
    await enroll(p, password);
    const other = await create(p, "Other client", "London");
    const wid = await create(p, "Harbor threads", "Tampa");
    const { campaign } = await website(db, wid, "Threads");
    const base = root + "/" + wid,
      reviews = base + "/reviews",
      path = reviews + "/threads";
    const studio = base + "/campaigns/" + campaign + "/studio";
    const post = async (url: string, data: object, status = 201) => {
      const res = await p.request.post(url, { headers, data });
      expect(res.status(), await res.text()).toBe(status);
      return res.json();
    };
    await p.goto("/workspace/plan/" + wid);
    await expect(p.getByLabel("Threads", { exact: true })).toHaveValue("8");
    await p.goto("/workspace/studio/" + wid + "/" + campaign);
    await button(p, "Generate drafts").click();
    await expect(p.getByText("Saved version 1")).toBeVisible();

    // The count includes the tracked link. Emoji count as several characters.
    await expect(
      p.getByText(/\/ 500 characters including tracked link/),
    ).toBeVisible();
    const long = await (await p.request.get(studio)).json();
    const heavy = long.versions[0].snapshot;
    heavy.items[0].blocks.content = [
      {
        type: "paragraph",
        content: [{ type: "text", text: "🌊".repeat(100) }],
      },
    ];
    await post(
      studio,
      { revision: 1, campaignRevision: long.revision, snapshot: heavy },
      400,
    );

    // Add one photo to the second draft.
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
    const saved = await (await p.request.get(studio)).json();
    const snapshot = saved.versions[0].snapshot;
    snapshot.items[1].graphic = {
      photo,
      logo: null,
      layout: "square",
      alt: "Teal sample",
      color: "#123456",
      x: 50,
      y: 50,
      zoom: 1,
    };
    snapshot.items[1].assetIds = [photo];
    await post(studio, {
      revision: 1,
      campaignRevision: saved.revision,
      snapshot,
    });
    await p.reload();
    await p.getByRole("link", { name: "Send for review" }).click();
    await button(p, "Connect @harbor_threads").click();
    await p.getByLabel("Threads destination").selectOption("harbor_threads");
    await button(p, "Submit selected").click();
    await expect(
      p.getByText("Threads demo @harbor_threads").first(),
    ).toBeVisible();
    const review = async () =>
      (await (await p.request.get(reviews)).json()).rows[0];
    const first = await review();
    const send = (version: number, revision: number) =>
      p.request.post(path, {
        headers,
        data: { id: first.id, action: "publish", version, revision },
      });
    expect((await send(1, 1)).status()).toBe(409);
    await button(p, "Approve selected").click();
    await expect(button(p, "Simulate Threads post")).toBeVisible();

    // The approved profile is fixed.
    await button(p, "Connect @studio_threads").click();
    await expect(
      p.getByText("Reconnect the approved demo account."),
    ).toBeVisible();
    expect((await send(2, 2)).status()).toBe(409);
    await button(p, "Connect @harbor_threads").click();
    await expect(button(p, "Simulate Threads post")).toBeVisible();
    const responses = await Promise.all([send(2, 3), send(2, 3)]);
    expect(responses.map((r) => r.status())).toEqual([201, 201]);
    await button(p, "Refresh queue").click();
    await button(p, "Verify Threads receipt").click();
    await expect(
      p.getByText("Verified against the local Threads simulator."),
    ).toBeVisible();
    const posts = async () =>
      (
        await db.query(
          "SELECT caption,alt,jpeg FROM threads_demo_posts WHERE workspace_id=$1 ORDER BY created_at",
          [wid],
        )
      ).rows;
    const [text, ...rest] = await posts();
    expect(rest).toHaveLength(0);
    const link = first.snapshot.item.cta;
    expect(link).toContain("utm_source=threads");
    expect(text.caption.endsWith("\n\n" + link)).toBe(true);
    expect(text.caption.length).toBeLessThanOrEqual(500);
    expect(text.jpeg).toHaveLength(0);
    await p.getByText("Threads capabilities", { exact: true }).click();
    await capture(p, "threads");

    // Other workspaces and networks cannot read the receipt.
    const verify = { action: "verify", id: first.id };
    await post(root + "/" + other + "/reviews/threads", verify, 404);
    await post(reviews + "/linkedin", verify, 409);
    await button(p, "Revoke Threads demo").click();
    await expect(p.getByText("Demo access revoked.")).toBeVisible();
    await post(path, verify, 409);
    await button(p, "Reconnect @harbor_threads").click();
    await expect(button(p, "Verify Threads receipt")).toBeVisible();
    await post(path, verify);

    // Photo, then two requests for the last place.
    const prepare = async (slot: number) => {
      const { id } = await post(reviews + "/submit", {
        campaign,
        slot,
        revision: 2,
        target: null,
        threads: "harbor_threads",
      });
      await post(reviews, { id, version: 1, action: "approve" });
      return { action: "publish", id, revision: 5, version: 2 };
    };
    await post(
      reviews + "/submit",
      { campaign, slot: 1, revision: 2, target: null, linkedin: "alex_demo" },
      403,
    );
    await post(path, await prepare(1));
    const picture = (await posts())[1];
    expect(picture.alt).toBe("Teal sample");
    expect(await sharp(picture.jpeg).metadata()).toMatchObject({
      format: "jpeg",
      width: 1080,
      height: 1080,
    });
    const last = [await prepare(2), await prepare(3)];
    const results = await Promise.all(
      last.map((data) => p.request.post(path, { headers, data })),
    );
    expect(results.map((r) => r.status()).sort()).toEqual([201, 409]);
    expect(await posts()).toHaveLength(3);

    // A lead from the tracked link belongs to this channel.
    const utm = new URL(link).searchParams;
    const visitor = randomUUID();
    const event = (type: string, extra = {}) => ({
      type,
      id: type + "-" + randomUUID(),
      at: new Date().toISOString(),
      consent: true,
      visitor,
      ...extra,
    });
    await post(
      base + "/insights/demo",
      event("click", {
        utm: {
          source: utm.get("utm_source"),
          medium: utm.get("utm_medium"),
          campaign: utm.get("utm_campaign"),
          content: utm.get("utm_content"),
        },
      }),
      200,
    );
    await post(base + "/insights/demo", event("form_success"), 200);
    const today = new Date().toISOString().slice(0, 10);
    const leads = async (channel: string) =>
      (
        await (
          await p.request.get(
            base +
              "/insights?" +
              new URLSearchParams({
                from: day(today, -1),
                to: day(today, 1),
                channel,
              }),
          )
        ).json()
      ).site.current.attributed;
    expect(await leads("Threads")).toBe(1);
    expect(await leads("LinkedIn")).toBe(0);
    await p.goto("/workspace/portal/" + wid);
    await expect(
      p.getByText("Threads demo @harbor_threads").first(),
    ).toBeVisible();
  } finally {
    await db.end();
  }
});
