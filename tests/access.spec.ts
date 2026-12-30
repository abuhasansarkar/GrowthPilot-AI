import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import AxeBuilder from "@axe-core/playwright";
import {
  button,
  create,
  email,
  enroll,
  headers,
  mail,
  person,
  register,
  root,
  website,
} from "./helpers";
test("each role gets a clear page, with a way back when access is denied", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(240000);
  expect(process.env.APP_ENV).toBe("local");
  expect((await p.request.get("/icon.svg")).status()).toBe(200);
  await p.goto("/");
  await expect(p.locator('link[rel="icon"]')).toHaveCount(1);
  for (const name of ["LinkedIn", "Google Business", "Threads", "Pinterest"])
    await expect(p.locator(".channel").filter({ hasText: name })).toBeVisible();
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const password = randomUUID();
    await register(p, email(), password);
    await enroll(p, password);
    const wid = await create(p, "Access check", "Tampa");
    const { campaign } = await website(db, wid, "Google Business");
    await p.goto("/workspace/studio/" + wid + "/" + campaign);
    await button(p, "Generate drafts").click();
    await expect(
      p.getByText(/1500 characters, link not counted/),
    ).toBeVisible();
    const ownerOnly = ["cmo", "sales", "performance", "economics", "ads"];
    const nested = ["sales", "performance", "economics", "ads"];
    const denied = {
      editor: ["portal", "automation", "billing", ...ownerOnly],
      reviewer: [
        "tasks",
        ...ownerOnly,
        "plan",
        "studio",
        "library",
        "automation",
        "insights",
        "billing",
      ],
      viewer: [
        "tasks",
        ...ownerOnly,
        "plan",
        "studio",
        "library",
        "reviews",
        "calendar",
        "portal",
        "automation",
        "billing",
      ],
    };
    const all = [
      "brand",
      "plan",
      "studio",
      "reviews",
      "calendar",
      "portal",
      "automation",
      "insights",
      "billing",
      "library",
      "settings",
      "tasks",
      "client-reports",
      "portfolio",
      ...ownerOnly,
    ];
    for (const role of ["editor", "reviewer", "viewer"] as const) {
      const { page: q, address } = await person(browser);
      const invited = await p.request.post(root + "/" + wid + "/access", {
        headers,
        data: { action: "invite", email: address, role },
      });
      expect(invited.status()).toBe(201);
      await q.goto(await mail(address, "Join"));
      await button(q, "Accept invitation").click();
      await expect(
        q.getByRole("heading", { name: "Access check", exact: true }),
      ).toBeVisible();
      await q.setViewportSize({ width: 360, height: 900 });
      for (const name of all)
        await test.step(role + " " + name, async () => {
          await q.goto(
            ["settings", "portfolio"].includes(name)
              ? "/workspace/" + name
              : nested.includes(name)
                ? "/workspace/insights/" + wid + "/" + name
                : "/workspace/" +
                  (name === "library" ? "studio" : name) +
                  "/" +
                  wid +
                  (name === "studio" ? "/" + campaign : ""),
          );
          const refused = q.getByText(/You do not have access/).first();
          if (denied[role].includes(name)) await expect(refused).toBeVisible();
          else {
            await q.waitForLoadState("networkidle");
            await expect(refused).toHaveCount(0);
          }
          await expect(q.locator("main h1")).toHaveCount(1);
          await expect(
            q.locator('a[href^="/workspace"]').first(),
          ).toBeVisible();
          await expect(q.locator("main")).not.toContainText(/loading/i);
          expect(
            await q.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(360);
          // Measure settled colours, not a button halfway through its transition.
          await q.waitForFunction(() =>
            document.getAnimations().every((a) => a.playState !== "running"),
          );
          expect(
            (await new AxeBuilder({ page: q }).analyze()).violations.map(
              (v) => v.id,
            ),
          ).toEqual([]);
        });
      await q.context().close();
    }
  } finally {
    await db.end();
  }
});
