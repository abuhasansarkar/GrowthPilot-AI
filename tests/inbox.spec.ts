import { automationArchive } from "../packages/contracts/automation-archive";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  register,
  button,
  create,
  origin,
  email,
  headers,
  capture,
} from "./helpers";
import type { Desk } from "../packages/contracts/inbox";
test("triages demo conversations, saves replies and keeps moderation and simulation under owner control", async ({
  page: p,
}) => {
  test.setTimeout(140000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const w = await create(p, "Maple Studio", "London"),
    path = "/v1/workspaces/" + w + "/inbox";
  const read = async () => (await (await p.request.get(path)).json()) as Desk;
  await p.goto("/workspace/automation/" + w);
  await expect(p.getByRole("link", { name: "Open inbox" })).toBeVisible();
  for (const width of [320, 360, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 850 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await p.getByRole("link", { name: "Open inbox" }).click();
  await expect(p.getByText("Your inbox is clear")).toBeVisible();
  await button(p, "Rules & replies").click();
  await p
    .getByLabel("Assign new conversations to")
    .selectOption({ label: "Me" });
  await expect(p.getByText("Assignment rule saved.")).toBeVisible();
  await p.getByLabel("Reply name").fill("Hours");
  await p.getByLabel("Reply text").fill("We are available by appointment.");
  await button(p, "Add saved reply").click();
  await expect(p.getByText("Saved reply added.")).toBeVisible();
  await button(p, "Close").click();
  await button(p, "Test message").click();
  await button(p, "Add message").click();
  await expect(button(p, "Use suggestion")).toBeVisible();
  const archive = await p.request.get(
    "/v1/workspaces/" + w + "/billing/automation-export",
  );
  expect(archive.status()).toBe(200);
  expect(archive.headers()["cache-control"]).toContain("no-store");
  const snapshot = automationArchive.parse(await archive.json());
  expect(snapshot.inbox.threads[0]!.messages).toHaveLength(1);
  expect(snapshot.inbox.settings!.replies).toHaveLength(1);
  expect(snapshot.contacts).toEqual([]);
  const first = await read();
  expect(first.threads[0]?.assigned).toBe(first.me);
  await button(p, "Use suggestion").click();
  await button(p, "Save draft").click();
  await expect(p.getByText("Draft saved.", { exact: true })).toBeVisible();
  await p.reload();
  await expect(p.getByLabel("Reply draft", { exact: true })).toHaveValue(
    /estimate/i,
  );
  await p.getByLabel("Insert saved reply").selectOption({ label: "Hours" });
  await button(p, "Save draft").click();
  await expect(button(p, "Simulate reply")).toBeEnabled();
  expect((await read()).threads[0]?.messages).toHaveLength(1);
  p.once("dialog", (d) => d.accept());
  await button(p, "Simulate reply").click();
  await expect(button(p, "Reopen")).toBeVisible();
  expect((await read()).threads[0]?.messages).toHaveLength(2);
  await button(p, "Test message").click();
  await p.getByLabel("Sample conversation").selectOption("1");
  await button(p, "Add message").click();
  await expect(button(p, "Mark reviewed")).toBeVisible();
  await expect(button(p, "Simulate reply")).toHaveCount(0);
  await capture(p, "inbox-review");
  await button(p, "Mark reviewed").click();
  await expect(p.getByLabel("Reply draft", { exact: true })).toBeVisible();
  await button(p, "Test message").click();
  await p.getByLabel("Sample conversation").selectOption("2");
  await button(p, "Add message").click();
  await expect(button(p, "Use suggestion")).toBeVisible();
  await p.getByLabel("Sentiment", { exact: true }).selectOption("negative");
  await expect(p.getByRole("button", { name: /Daniel R/ })).toHaveCount(1);
  await expect(p.getByRole("button", { name: /Mina K/ })).toHaveCount(0);
  await p.getByLabel("Sentiment", { exact: true }).selectOption("");
  await p.getByRole("button", { name: /Sara M/ }).click();
  await capture(p, "inbox-desk");
  await p.setViewportSize({ width: 320, height: 740 });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await button(p, "Conversations").click();
  await p.getByLabel("Search conversations").fill("Mina");
  await expect(p.getByRole("button", { name: /Mina K/ })).toBeVisible();
  await expect(p.getByRole("button", { name: /Sara M/ })).toHaveCount(0);
  const data = {
    action: "receive",
    body: "দাম কত?",
    channel: "email",
    event: randomUUID(),
    conversation: randomUUID(),
    sender: "Asha",
  };
  for (const duplicate of [false, true]) {
    const res = await p.request.post(path, { headers, data });
    expect((await res.json()).duplicate).toBe(duplicate);
  }
  expect((await read()).threads).toHaveLength(4);
  expect(
    (
      await p.request.post(path, {
        headers,
        data: { action: "send", to: "external@example.test" },
      })
    ).status(),
  ).toBe(400);
});
