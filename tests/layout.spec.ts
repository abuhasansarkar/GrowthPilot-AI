import { test, expect } from "@playwright/test";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { button, register, create, email, website } from "./helpers";

const sizes = [
  [320, 568],
  [360, 800],
  [375, 812],
  [390, 844],
  [414, 896],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
] as const;
test("route layout and navigation across twelve viewports", async ({
  page,
  browserName,
}) => {
  test.setTimeout(180000);
  expect(process.env.APP_ENV).toBe("local");
  if (process.env.COMPOSE_PROJECT_NAME === "gpengineqa") {
    expect(process.env.APP_URL).toBe("http://127.0.0.1:3100");
    expect(process.env.API_URL).toBe("http://127.0.0.1:4106");
  } else expect(process.env.APP_URL).toBe("http://127.0.0.1:3000");
  const out =
    process.env.GP_QA_ARTIFACTS === "1"
      ? "docs/qa"
      : test.info().outputPath("qa");
  mkdirSync(out + "/screenshots", { recursive: true });
  mkdirSync(out + "/evidence", { recursive: true });
  const results: string[] = [
    "route,width,height,overflow,controls,imagesBroken,loadMs",
  ];
  const failures: string[] = [];
  let active = "";
  page.on("pageerror", () => failures.push(active + " script exception"));
  page.on("response", (r) => {
    if (r.status() >= 400)
      failures.push(
        active +
          " HTTP " +
          r.status() +
          " " +
          new URL(r.url()).pathname.replace(/[a-f0-9-]{32,}/gi, "{id}"),
      );
  });
  page.on("console", (m) => {
    if (m.type() === "error")
      failures.push(
        active +
          " console error " +
          m
            .text()
            .slice(0, 56)
            .replace(/[a-z0-9_-]{15,}/gi, "..."),
      );
  });
  async function inspect(key: string, path: string) {
    active = key;
    const r = await page.goto(path);
    expect(r?.status()).toBe(200);
    await page.waitForLoadState("networkidle");
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(page.locator("body")).not.toContainText(
      /application error|internal server error|you do not have access/i,
    );
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const row = await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
        return [
          document.documentElement.scrollWidth - innerWidth,
          document.querySelectorAll("a,button,input,select,textarea,summary")
            .length,
          [...document.images].filter((i) => i.complete && !i.naturalWidth)
            .length,
          Math.round(
            (
              performance.getEntriesByType(
                "navigation",
              )[0] as PerformanceNavigationTiming
            ).loadEventEnd,
          ),
        ];
      });
      results.push([key, width, height, ...row].join(","));
      if (row[0] || row[2])
        failures.push(
          key + " width " + width + " overflow " + row[0] + " broken " + row[2],
        );
      if (
        (width === 360 || width === 1440) &&
        [
          "overview",
          "account",
          "calendar",
          "planner",
          "dashboard",
          "settings",
        ].includes(key)
      )
        await page.screenshot({
          path:
            out +
            "/screenshots/" +
            browserName +
            "-" +
            key +
            "-" +
            width +
            ".png",
          animations: "disabled",
        });
    }
  }
  try {
    for (const path of ["", "account", "privacy", "deletion", "disconnect"])
      await inspect(path || "overview", "/" + path);
    active = "registration";
    await page.setViewportSize({ width: 390, height: 844 });
    await register(page, email(), randomUUID());
    const wid = await create(page, "Harbor Wash", "Tampa");
    const pool = new Pool({
      connectionString: process.env.MIGRATION_DATABASE_URL,
    });
    const { campaign } = await website(pool, wid).finally(() => pool.end());
    await inspect("dashboard", "/workspace");
    for (const key of [
      "brand",
      "plan",
      "studio",
      "reviews",
      "calendar",
      "portal",
      "automation",
      "inbox",
      "insights",
      "billing",
      "cmo",
      "tasks",
      "client-reports",
      "ideas",
      "photo-post",
      "leads",
      "reputation",
      "customer-mail",
    ]) {
      await inspect(
        key === "plan" ? "planner" : key,
        "/workspace/" +
          key +
          "/" +
          wid +
          (key === "studio" ? "/" + campaign : ""),
      );
    }
    await inspect("performance", "/workspace/insights/" + wid + "/performance");
    await inspect("sales", "/workspace/insights/" + wid + "/sales");
    await inspect("economics", "/workspace/insights/" + wid + "/economics");
    await inspect("ads", "/workspace/insights/" + wid + "/ads");
    await inspect("sources", "/workspace/insights/" + wid + "/sources");
    await inspect("google", "/workspace/reputation/" + wid + "/google");
    await inspect("portfolio", "/workspace/portfolio");
    await inspect("shared-report", "/shared-report");
    await inspect("builder", "/workspace/automation/" + wid + "/builder");
    await inspect("client-pilot", "/workspace/automation/" + wid + "/pilot");
    await inspect("library", "/workspace/studio/" + wid);
    await inspect("settings", "/workspace/settings");
    await inspect("demo", "/workspace/insights/" + wid + "/demo");
    // The menu is longer than a laptop screen. Its foot and the open page stay in sight.
    for (const [width, height] of [
      [1280, 720],
      [1366, 768],
      [1920, 1080],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const key of ["leads", "insights", "billing"]) {
        active = "menu " + key;
        await page.goto("/workspace/" + key + "/" + wid);
        const menu = page.getByRole("navigation", { name: "Workspace" });
        await expect(menu.locator("[aria-current=page]")).toBeInViewport({
          ratio: 1,
        });
        for (const name of ["Billing", "Settings"])
          await expect(
            menu.getByRole("link", { name, exact: true }),
          ).toBeInViewport({ ratio: 1 });
        await expect(button(page, "Sign out")).toBeInViewport({ ratio: 1 });
      }
    }
    active = "logout";
    await page.goto("/workspace");
    await button(page, "Sign out").click();
    await expect(page).toHaveURL(/\/account$/);
  } finally {
    writeFileSync(
      out + "/evidence/" + browserName + "-layout.csv",
      results.join("\n") + "\n",
    );
    writeFileSync(
      out + "/evidence/" + browserName + "-errors.txt",
      failures.join("\n") ||
        "No overflow, broken image, console error, page exception or HTTP 5xx detected.\n",
    );
  }
  expect(failures).toEqual([]);
});
