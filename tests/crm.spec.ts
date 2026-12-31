import { automationArchive } from "../packages/contracts/automation-archive";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  register,
  button,
  create,
  mail,
  origin,
  email,
  headers,
  capture,
} from "./helpers";
import { crmView } from "../packages/contracts/automation-responses";
test("owner verifies the CRM receiver, syncs a contact and withdraws during pause", async ({
  page: p,
}) => {
  test.setTimeout(150000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const w = await create(p, "Elm Workshop", "London"),
    base = "/workspace/automation/" + w,
    root = "/v1/workspaces/" + w,
    path = root + "/crm";
  const read = async () =>
    crmView.parse(await (await p.request.get(path)).json());
  const received = async (type: string) => {
    await expect
      .poll(
        async () =>
          (await read()).events.find(
            (e) => e.type === type && e.status === "delivered",
          )?.received,
        { timeout: 18000 },
      )
      .toBeTruthy();
  };
  await p.goto(base);
  await p.getByRole("link", { name: "CRM webhook", exact: true }).click();
  await expect(
    p.getByText("Built-in test inbox", { exact: false }).first(),
  ).toBeVisible();
  await button(p, "Send test").click();
  await received("test");
  expect((await read()).active).toBe(false);
  expect(
    (
      await p.request.post(path, {
        headers,
        data: { action: "configure", revision: 0, active: true },
      })
    ).status(),
  ).toBe(409);
  const fake = {
    schema: 1,
    workspace: w,
    eventId: randomUUID(),
    version: 1,
    type: "test",
    occurredAt: new Date().toISOString(),
  };
  expect(
    (
      await p.request.post("/v1/crm-receiver", { headers, data: fake })
    ).status(),
  ).toBe(403);
  await button(p, "Enable sync").click();
  await expect(button(p, "Pause sync")).toBeVisible();
  const recipient = email(),
    subject = "Your quote " + randomUUID().slice(0, 5);
  expect(
    (
      await p.request.post(root + "/followups", {
        headers,
        data: {
          action: "save",
          revision: 0,
          active: true,
          steps: [
            { subject, body: "We have received your request.", minutes: 0 },
          ],
        },
      })
    ).ok(),
  ).toBeTruthy();
  const signup = await p.request.post(root + "/insights/demo", {
    headers,
    data: {
      event: {
        type: "form_success",
        consent: false,
        id: randomUUID(),
        at: new Date().toISOString(),
      },
      signup: { email: recipient, optIn: true },
    },
  });
  expect((await signup.json()).enrollment).toBe("pending");
  await p.goto(await mail(recipient, "Confirm quote emails"));
  await button(p, "Confirm email").click();
  const stop = await mail(recipient, subject);
  expect((await read()).events).toHaveLength(1);
  await p.goto(base + "/emails");
  await button(p, "Add to CRM").click();
  await received("contact.upsert");
  const snapshot = async () =>
    (await p.request.get(root + "/billing/automation-export")).json();
  const active = automationArchive.parse(await snapshot());
  expect(active.contacts[0]!.email).toBe(recipient);
  expect(JSON.stringify(active)).not.toMatch(
    /"(secret|destination|token|history)":/,
  );
  await p.goto(base + "/crm");
  await button(p, "Pause sync").click();
  await expect(button(p, "Enable sync")).toBeVisible();
  await p.goto(stop);
  await button(p, "Unsubscribe").click();
  await received("contact.withdraw");
  expect(JSON.stringify(await snapshot())).not.toContain(recipient);
  const result = await read();
  expect(result.contacts).toHaveLength(0);
  expect(result.events).toHaveLength(3);
  expect(JSON.stringify(result)).not.toContain(recipient);
  await p.goto(base + "/crm");
  await expect(p.getByText("Consent withdrawn")).toBeVisible();
  await capture(p, "crm-log");
  await p.setViewportSize({ width: 320, height: 740 });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
