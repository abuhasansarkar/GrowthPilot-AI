import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { register, button, capture, email } from "./helpers";
test("workspace setup, first action, sidebar and phone focus", async ({
  page: p,
}) => {
  test.setTimeout(150000);
  expect(process.env.APP_ENV).toBe("local");
  await register(p, email(), randomUUID());
  await expect(p.getByText("No workspaces yet")).toBeVisible();
  await capture(p, "welcome");
  await button(p, "New workspace").click();
  const name = p.getByLabel("Business name"),
    zone = p.getByLabel("Time zone", { exact: true }),
    save = button(p, "Create workspace");
  await expect(name).toBeFocused();
  await name.fill("   ");
  await save.click();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await name.fill("Lakeview Ceramics");
  await p.getByLabel("City").fill("London");
  await p.getByLabel("Service", { exact: true }).fill("Pottery classes");
  await expect(p.getByLabel("Workspace preview")).toContainText(
    "Lakeview Ceramics",
  );
  await zone.fill("Bad/Zone");
  await save.click();
  await expect(zone).toBeFocused();
  await expect(zone).toHaveAttribute("aria-invalid", "true");
  await zone.fill("Europe/London");
  const cta = p.getByLabel("Call to action");
  await cta.fill("quote");
  await save.click();
  await expect(cta).toHaveAttribute("aria-invalid", "true");
  await cta.fill("/book");
  p.once("dialog", (d) => d.dismiss());
  await button(p, "Cancel").click();
  await expect(name).toHaveValue("Lakeview Ceramics");
  await capture(p, "setup");
  await save.click();
  await expect(
    p.getByRole("heading", { name: "Start with your business" }),
  ).toBeVisible();
  await expect(
    p.getByRole("progressbar", { name: "Workspace setup" }),
  ).toHaveAttribute("max", "4");
  await expect(p.locator(".tile")).toHaveCount(0);
  await capture(p, "first-action");
  await expect(p.locator(".gp-hero")).toHaveCSS("animation-name", "none");
  await button(p, "Collapse sidebar").click();
  const nav = p.getByRole("navigation", { name: "Workspace" });
  await expect(
    nav.getByRole("link", { name: "Planner", exact: true }),
  ).toBeVisible();
  await p.reload();
  await expect(button(p, "Expand sidebar")).toBeVisible();
  await expect(
    p.getByRole("heading", { name: "Start with your business" }),
  ).toBeVisible();
  await capture(p, "compact");
  await button(p, "Expand sidebar").click();
  await p.setViewportSize({ width: 320, height: 710 });
  const menu = button(p, "Open menu");
  await menu.click();
  await expect(nav).toBeVisible();
  await p.keyboard.press("Control+k");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(nav).toBeHidden();
  await menu.click();
  await p.setViewportSize({ width: 1024, height: 720 });
  await expect(p.locator(".main")).not.toHaveAttribute("inert", "");
  await expect(p.locator("body")).not.toHaveCSS("overflow", "hidden");
  await p.keyboard.press("Control+k");
  await expect(p.getByRole("dialog")).toBeVisible();
  await p.keyboard.press("Escape");
  await p.getByRole("link", { name: "Set up brand", exact: true }).click();
  await expect(p.locator("main h1")).toHaveText("Brand Hub");
});
