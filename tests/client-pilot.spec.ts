import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  register,
  button,
  create,
  origin,
  email,
  headers,
  capture,
} from "./helpers";
import type { View } from "../packages/contracts/client-pilot";
test("owner rehearses preparation, outcomes, a safety hold and a private summary", async ({
  page: p,
}) => {
  test.setTimeout(120000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const w = await create(p, "Market Street Demo", "London"),
    path = "/v1/workspaces/" + w + "/client-pilot";
  const read = async () => (await (await p.request.get(path)).json()) as View;
  await p.goto("/workspace/automation/" + w);
  const link = p.getByRole("link", { name: "Client pilot", exact: true });
  await expect(link).toBeVisible();
  for (const width of [320, 360, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 840 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await link.click();
  await expect(button(p, "Start pilot")).toBeDisabled();
  const init = await read();
  const initial = {
    revision: 0,
    action: "start",
    people: init.pilot.people,
    checks: init.pilot.checks,
    blocker: "",
  };
  const post = (data: object) => p.request.post(path, { headers, data });
  expect((await post(initial)).status()).toBe(409);
  expect((await post({ ...initial, started: "2026-01-01" })).status()).toBe(
    400,
  );
  const writes = await Promise.all(
    Array.from({ length: 5 }, () => post({ ...initial, action: "save" })),
  );
  expect(writes.map((r) => r.status()).sort()).toEqual([
    201, 409, 409, 409, 409,
  ]);
  expect((await read()).revision).toBe(1);
  await p.reload();
  const checks = p.locator("main fieldset").first().getByRole("checkbox");
  await expect(checks).toHaveCount(5);
  for (const item of await checks.all()) await item.check();
  await button(p, "Start pilot").click();
  await expect(button(p, "Pause pilot")).toBeVisible();
  expect((await post({ ...initial, action: "save" })).status()).toBe(409);
  await p.getByLabel("Participant 1 activated").check();
  await p.getByLabel("First campaign (min)").fill("11");
  await p.getByLabel("Simulated publications").fill("2");
  await p.getByLabel("Week 1").fill("12");
  await p.getByLabel("Would they renew?").selectOption("yes");
  await p.getByLabel("Feedback", { exact: true }).fill("Private demo note");
  await button(p, "Save outcomes").click();
  await expect(button(p, "Export summary")).toBeEnabled();
  await p.reload();
  await expect(p.getByLabel("Week 1")).toHaveValue("12");
  await capture(p, "client-pilot");
  await p.setViewportSize({ width: 320, height: 720 });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await p.getByLabel("Blocking issue").fill("Private demo blocker");
  await button(p, "Save changes").click();
  await expect(button(p, "Resume pilot")).toBeDisabled();
  const paused = await read();
  expect(paused.pilot.state).toBe("paused");
  const altered = structuredClone(paused.pilot.people);
  altered[0]!.posts = 4;
  expect(
    (
      await post({
        ...initial,
        action: "save",
        revision: paused.revision,
        people: altered,
      })
    ).status(),
  ).toBe(409);
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    button(p, "Export summary").click(),
  ]);
  const report = await readFile(await download.path(), "utf8");
  expect(report).not.toContain("Private demo");
  expect(JSON.parse(report).stats).toMatchObject({
    active: 1,
    repeat: 1,
    median: 12,
    result: "On hold",
  });
  await p.getByLabel("Blocking issue").fill("");
  await button(p, "Resume pilot").click();
  await expect(button(p, "Pause pilot")).toBeVisible();
  p.once("dialog", (d) => d.accept());
  await button(p, "Close rehearsal").click();
  await expect(p.getByText("Closed", { exact: true })).toBeVisible();
  await expect(p.getByLabel("Week 1")).toBeDisabled();
  expect((await read()).pilot.ended).toBeTruthy();
});
