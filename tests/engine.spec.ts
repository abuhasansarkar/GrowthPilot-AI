import { test, expect } from "@playwright/test";
import sharp from "sharp";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { button, register, create, email, headers, website } from "./helpers";

test("campaign assistant previews, applies and persists only selected edits", async ({
  page: p,
}) => {
  test.setTimeout(130000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.APP_URL!).hostname).toBe("127.0.0.1");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  await register(p, email(), randomUUID());
  const other = await create(p, "North Studio", "London");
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
    const path = "/v1/workspaces/" + wid + "/campaigns/" + campaign + "/assist";
    const data = {
      mode: "local",
      focus: "enquiries",
      revision: 1,
      task: { kind: "strategy" },
    };
    const post = (payload: unknown, url = path) =>
      p.request.post(url, { headers, data: payload });
    expect((await post(data, path.replace(wid, other))).status()).toBe(404);
    expect((await post({ ...data, revision: 123 })).status()).toBe(409);
    expect((await post({ ...data, task: { kind: "publish" } })).status()).toBe(
      400,
    );
    if (
      process.env.MARKETING_AI_LIVE === "false" &&
      process.env.AI_DAILY_CENTS === "0"
    ) {
      await expect(
        (await p.request.get("/v1/workspaces/" + wid + "/campaigns")).json(),
      ).resolves.toMatchObject({ marketingAI: false });
      expect((await post({ ...data, mode: "model" })).status()).toBe(403);
    }
    const preview = async (name: string) => {
      await p.getByText(name, { exact: true }).click();
      await p.getByLabel("Campaign focus").selectOption("enquiries");
      await p.getByLabel("Adapt focus to tracked results").check();
      const response = p.waitForResponse((r) => r.url().endsWith(path));
      await button(p, "Preview locally").click();
      expect((await response).status()).toBe(201);
      const panel = p.locator("details[open]").filter({ hasText: name }).last();
      await expect(
        panel.getByText("Local preview", { exact: true }),
      ).toBeVisible();
      await expect(panel.getByText(/No attributed activity/)).toBeVisible();
      await expect(panel.getByText(/Fewer than 30/)).toBeVisible();
      await expect(panel.getByText(/Editorial checks/)).toBeVisible();
      await panel.getByText("Business memory").click();
      await expect(
        panel.getByRole("link", { name: "Review in Brand Hub" }),
      ).toHaveAttribute("href", "/workspace/brand/" + wid);
      await panel.getByText("Business memory").click();
      await panel.getByLabel("Refine this suggestion").fill("Make it shorter");
      await button(p, "Preview locally").click();
      await expect(
        panel.getByText("Make it shorter", { exact: true }),
      ).toBeVisible();
      for (const width of [320, 390, 768, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        expect(
          await p.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        if (
          process.env.GP_ENGINE_SHOTS === "1" &&
          (width === 390 || width === 1440)
        ) {
          await p.setViewportSize({ width, height: 1700 });
          await panel.evaluate((node) =>
            node.scrollIntoView({ block: "center" }),
          );
          await panel.screenshot({
            path: ".local/" + name.split(" ")[0] + "-" + width + ".png",
            animations: "disabled",
          });
          await p.setViewportSize({ width, height: 900 });
        }
      }
      expect(
        (await new AxeBuilder({ page: p }).analyze()).violations.map(
          (v) => v.id,
        ),
      ).toEqual([]);
    };
    await pool.query("UPDATE sites SET seo=$2 WHERE workspace_id=$1", [
      wid,
      JSON.stringify({
        version: "test",
        at: new Date().toISOString(),
        issues: [],
        history: [],
        checks: [],
        topics: [
          {
            query: "Driveway cleaning pricing and FAQs",
            source: "https://harbor-wash.test/driveways",
          },
        ],
        competitors: ["https://example.org/cleaning"],
      }),
    ]);
    await p.goto("/workspace/brand/" + wid);
    await button(p, "SEO audit").click();
    await p.getByText("Compare headings", { exact: true }).click();
    await p.getByLabel("Observed headings").fill("Patio maintenance");
    await expect(p.getByText("Potential gap", { exact: true })).toBeVisible();
    await button(p, "Save research idea").click();
    await expect(button(p, "Saved to Ideas")).toBeVisible();
    await p.goto("/workspace/plan/" + wid);
    const goal = p.getByLabel("Week 1 goal");
    const old = await goal.inputValue();
    await preview("Strategy assistant");
    await expect(goal).toHaveValue(old);
    await button(p, "Apply weekly goals").click();
    await expect(goal).toHaveValue(/Ask what matters/);
    await button(p, "Save edits").click();
    await expect(p.getByText("All week edits are saved.")).toBeVisible();
    await p.reload();
    await expect(goal).toHaveValue(/Ask what matters/);
    await p.goto("/workspace/studio/" + wid + "/" + campaign);
    await button(p, "Generate drafts").click();
    await expect(p.getByText("Saved version 1")).toBeVisible();
    const draft = p.getByLabel("Draft text");
    const saved = await draft.inputValue();
    await preview("Writing assistant");
    await expect(draft).toHaveValue(saved);
    await button(p, "Apply to this draft").click();
    await expect(p.getByText("Saved version 2")).toBeVisible({
      timeout: 12000,
    });
    await p.reload();
    await expect(draft).toHaveValue(/What would a useful quote cover/);
    await p.getByText("Graphics & image rights").click();
    await p.getByLabel(/I have rights/).check();
    await p.getByLabel("Upload photo").setInputFiles({
      name: "sample.png",
      mimeType: "image/png",
      buffer: await sharp({
        create: { width: 500, height: 360, channels: 3, background: "#447c70" },
      })
        .png()
        .toBuffer(),
    });
    await p.getByLabel("Image alt text").fill("Green sample");
    await button(p, "Generate three sizes").click();
    const sizes = p.getByRole("region", { name: "Branded sizes" });
    await expect
      .poll(() =>
        sizes
          .locator("img")
          .evaluateAll((images) =>
            images.map((i) => [
              (i as HTMLImageElement).naturalWidth,
              (i as HTMLImageElement).naturalHeight,
            ]),
          ),
      )
      .toEqual([
        [1200, 630],
        [1080, 1080],
        [1000, 1500],
      ]);
    await button(p, "Use square crop").click();
    await expect
      .poll(() =>
        p
          .getByAltText("Green sample", { exact: true })
          .evaluate((i: HTMLImageElement) => i.naturalWidth),
      )
      .toBe(1080);
    await button(p, "Attach graphic").click();
    await expect(p.getByText("Saved version 3")).toBeVisible({
      timeout: 12000,
    });
    expect(
      (
        await post({
          ...data,
          revision: 2,
          task: { kind: "copy", version: 1, slot: 0 },
        })
      ).status(),
    ).toBe(409);
    await pool.query(
      "UPDATE brand_facts SET state='rejected' WHERE workspace_id=$1 AND field='offer'",
      [wid],
    );
    expect((await post({ ...data, revision: 2 })).status()).toBe(409);
  } finally {
    await pool.end();
  }
});
