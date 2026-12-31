import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  button,
  capture,
  create,
  register,
  mail,
  email,
  headers,
  origin,
} from "./helpers";
import { followupView } from "../packages/contracts/automation-responses";
import type { FlowView } from "../packages/contracts/followups";

test("separate email consent, confirmed Mailpit sequence, opt-out and CRM stop", async ({
  page: p,
}) => {
  test.setTimeout(155000);
  p.setDefaultTimeout(12000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const w = await create(p, "Lakeside Studio", "London"),
    root = "/v1/workspaces/" + w,
    api = root + "/followups",
    screen = "/workspace/automation/" + w + "/emails";
  const read = async (): Promise<FlowView> => {
    const res = await p.request.get(api);
    expect(res.ok()).toBeTruthy();
    return followupView.parse(await res.json());
  };
  await p.goto("/workspace/automation/" + w);
  await p.getByRole("link", { name: "Email follow-up" }).click();
  await expect(p.locator("main h1")).toHaveText("Email follow-up");
  await button(p, "Add email").click();
  await button(p, "Remove email 3").click();
  const subject = "Estimate " + randomUUID().slice(0, 6);
  await p.getByLabel("Subject", { exact: true }).first().fill(subject);
  await button(p, "Save and enable").click();
  await expect(button(p, "Pause sequence")).toBeVisible();
  const f = await read();
  expect(f.active).toBe(true);
  const post = async (data: object) => p.request.post(api, { headers, data });
  expect(
    (
      await post({ action: "save", active: false, revision: 0, steps: f.steps })
    ).status(),
  ).toBe(409);
  await button(p, "Pause sequence").click();
  await expect(button(p, "Resume sequence")).toBeVisible();
  await button(p, "Resume sequence").click();
  await expect(button(p, "Pause sequence")).toBeVisible();
  await capture(p, "mail-flow");
  await p.getByRole("link", { name: "Test quote form" }).click();
  await button(p, "Decline").click();
  const form = p.getByLabel("What do you need?");
  await form.fill("Local test");
  const opt = p.getByRole("checkbox", { name: /Email me about this quote/ });
  await expect(opt).not.toBeChecked();
  await button(p, "Send quote request").click();
  await expect(p.getByText(/One lead was sent/)).toBeVisible();
  expect((await read()).contacts).toEqual([]);
  await opt.check();
  const recipient = email(),
    address = p.getByLabel("Test email address");
  await address.fill("sam@example.org");
  await button(p, "Send quote request").click();
  await expect(p.getByText(/Use a local address/)).toBeVisible();
  await address.fill(recipient);
  await button(p, "Send quote request").click();
  await expect(p.getByText(/Check Mailpit to confirm/)).toBeVisible();
  await button(p, "Send the same event again").click();
  await expect(p.getByText(/Same event ignored/)).toBeVisible();
  const url = await mail(recipient, "Confirm quote emails");
  expect((await read()).contacts).toHaveLength(1);
  await p.goto(url);
  await expect(button(p, "Confirm email")).toBeVisible();
  expect((await read()).contacts[0]?.confirmed).toBe(false);
  await button(p, "Confirm email").click();
  await expect(
    p.getByRole("heading", { name: "Email confirmed" }),
  ).toBeVisible();
  const stop = await mail(recipient, subject);
  await expect.poll(async () => (await read()).contacts[0]?.sent).toBe(1);
  await p.goto(screen);
  await button(p, "Add to CRM").click();
  await expect(p.getByLabel("CRM stage")).toHaveValue("new");
  await p.goto(stop);
  await button(p, "Unsubscribe").click();
  await expect(p.getByRole("heading", { name: "Unsubscribed" })).toBeVisible();
  expect((await read()).contacts[0]).toMatchObject({
    status: "unsubscribed",
    sent: 1,
    stage: null,
  });
  const signup = async (email: string) => {
    const result = await p.request.post(root + "/insights/demo", {
      headers,
      data: {
        event: {
          type: "form_success",
          consent: false,
          id: randomUUID(),
          at: new Date().toISOString(),
        },
        signup: { optIn: true, email },
      },
    });
    expect(result.status()).toBe(200);
    return (await result.json()).enrollment;
  };
  expect(await signup(recipient)).toBe("duplicate");
  const second = email();
  expect(await signup(second)).toBe("pending");
  await p.goto(await mail(second, "Confirm quote emails"));
  await expect(button(p, "Confirm email")).toBeVisible();
  await button(p, "Confirm email").click();
  await expect
    .poll(async () => (await read()).contacts[0]?.sent, { timeout: 12000 })
    .toBe(1);
  await p.goto(screen);
  await button(p, "Add to CRM").click();
  p.once("dialog", (d) => d.accept());
  await p.getByLabel("CRM stage").selectOption("contacted");
  await expect
    .poll(async () => (await read()).contacts[0])
    .toMatchObject({ status: "stopped", stage: "contacted" });
  await expect(p.getByText(/Stopped · 1 of 2/)).toBeVisible();
  await p.evaluate(() => scrollTo(0, 0));
  await capture(p, "mail-history");
  await p.setViewportSize({ width: 320, height: 740 });
  const stage = p.getByLabel("CRM stage");
  await expect(stage).toHaveValue("contacted");
  expect(
    await stage.evaluate((node) => {
      const select = node as HTMLSelectElement;
      const style = getComputedStyle(select);
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.font = style.fontSize + " " + style.fontFamily;
      return (
        select.clientWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight) >=
        ctx.measureText(select.selectedOptions[0]!.text).width
      );
    }),
  ).toBe(true);
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  if (process.env.GP_ENGINE_SHOTS === "1")
    await stage
      .locator("..")
      .screenshot({ path: ".local/engine-shots/mail-stage-320.png" });
  const suppressed = email();
  await signup(suppressed);
  await expect
    .poll(async () => (await read()).contacts[0]?.status, { timeout: 12000 })
    .toBe("confirm");
  expect(
    (
      await p.request.post(root + "/sales", {
        headers,
        data: {
          action: "create",
          id: randomUUID(),
          segment: "B2C",
          name: "Opted out",
          decision: "",
          email: suppressed,
          blocked: true,
          due: null,
        },
      })
    ).status(),
  ).toBe(201);
  expect((await read()).contacts[0]?.status).toBe("unsubscribed");
  const last = email();
  await signup(last);
  await expect
    .poll(async () => (await read()).contacts[0]?.status, { timeout: 12000 })
    .toBe("confirm");
  await p.reload();
  p.once("dialog", (d) => d.accept());
  await button(p, "Stop emails").click();
  await expect
    .poll(async () => (await read()).contacts[0]?.status)
    .toBe("stopped");
});
