import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";
import {
  button,
  register,
  enroll,
  email,
  create,
  website,
  headers,
  capture,
} from "./helpers";

test("owner reviews destinations and schedules exactly the selected posts", async ({
  page: p,
}) => {
  test.setTimeout(120000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  const pool = new Pool({
    connectionString: process.env.MIGRATION_DATABASE_URL,
  });
  try {
    const password = randomUUID();
    await register(p, email(), password);
    await enroll(p, password);
    const wid = await create(p, "Publishing studio", "Tampa");
    const { campaign } = await website(pool, wid, "Facebook");
    const root = "/v1/workspaces/" + wid,
      fb = "/v1/facebook/" + wid;
    const post = async (url: string, data: object) => {
      const r = await p.request.post(url, { data, headers });
      expect(r.status(), await r.text()).toBe(201);
      return r.json();
    };
    const auth = await post(fb + "/start", { simulated: true });
    await p.request.get(auth.url, { maxRedirects: 0 });
    const { revision } = await (await p.request.get(fb)).json();
    await post(fb, { action: "select", page: "demo-0", revision });
    await post(root + "/campaigns/" + campaign + "/studio", {
      revision: 0,
      campaignRevision: 1,
    });
    for (const slot of [0, 1, 2]) {
      const { id } = await post(root + "/reviews/submit", {
        campaign,
        slot,
        revision: 1,
        target: null,
        facebook: {
          id: "demo-0",
          name: "Harbor Wash (simulated)",
          simulated: true,
        },
      });
      await post(root + "/reviews", { id, version: 1, action: "approve" });
    }
    const count = async () =>
      Number(
        (
          await pool.query(
            "SELECT count(*) FROM publications WHERE workspace_id=$1",
            [wid],
          )
        ).rows[0].count,
      );
    await p.goto("/workspace/calendar/" + wid);
    await button(p, "Review schedule (3)").click();
    const region = p.getByRole("region", {
      name: "Review posts before scheduling",
    });
    await expect(region).toBeFocused();
    await expect(p.getByText(/Posts use campaign time/)).toBeVisible();
    await expect(region).toContainText("UTC");
    await expect(region).toContainText("3 selected · 0 external · 3 simulated");
    expect(await count()).toBe(0);
    await button(p, "Clear selection").click();
    await expect(button(p, "Confirm schedule (0)")).toBeDisabled();
    const checks = region.getByRole("checkbox");
    await checks.first().focus();
    await p.keyboard.press("Space");
    await checks.nth(1).check();
    await expect(region).toContainText("2 selected · 0 external · 2 simulated");
    if (process.env.GP_ENGINE_SHOTS === "1") {
      await p.evaluate(() => window.scrollTo(0, 0));
      await capture(p, "publishing-calendar");
    } else
      expect(
        (await new AxeBuilder({ page: p }).analyze()).violations.map(
          (v) => v.id,
        ),
      ).toEqual([]);
    await button(p, "Confirm schedule (2)").click();
    await expect(p.getByText("2 items scheduled.")).toBeVisible();
    expect(await count()).toBe(2);
    await p.reload();
    await expect(p.getByText("1 approved", { exact: true })).toBeVisible();
    await p.goto("/workspace");
    const dates = p.getByRole("group", { name: /Next seven days/ });
    await expect(dates.getByRole("button")).toHaveCount(7);
    const agenda = p.locator(".gp-agenda");
    await expect(agenda.getByRole("link", { name: /Scheduled/ })).toHaveCount(
      2,
    );
    await dates
      .getByRole("button", { name: /, 0 scheduled/ })
      .first()
      .click();
    await expect(
      agenda.getByRole("link", { name: "Open this day in Calendar" }),
    ).toBeVisible();
    await button(p, "Show upcoming").click();
    await expect(agenda.getByRole("link", { name: /Scheduled/ })).toHaveCount(
      2,
    );
    const planned = dates.getByRole("button", { name: /, [1-9]/ }).first();
    await planned.focus();
    await p.keyboard.press("Enter");
    await expect(planned).toHaveAttribute("aria-pressed", "true");
    const item = agenda.getByRole("link", { name: /Scheduled/ }).first();
    const target = await item.getAttribute("href");
    expect(target).toMatch(/\?item=.+&date=\d{4}-\d\d-\d\d/);
    await item.click();
    await expect(p).toHaveURL(new URL(target!, p.url()).href);
    await expect(p.locator("main h1")).toHaveText("Calendar");
  } finally {
    await pool.end();
  }
});
