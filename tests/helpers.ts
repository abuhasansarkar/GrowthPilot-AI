import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
export const inbox = "http://127.0.0.1:58025/api/v1/";
export const root = "/v1/workspaces";
export const origin = process.env.APP_URL!;
export const headers = { origin };
export const email = () => randomUUID() + "@example.test";
export const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
export async function submitAuth(p: Page, label: string, route: string) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = p.waitForResponse(
      (res) =>
        res.url().endsWith("/api/auth/" + route) &&
        res.request().method() === "POST",
    );
    await button(p, label).click();
    const response = await result;
    if (response.status() !== 429) {
      expect(response.ok()).toBeTruthy();
      return;
    }
    const seconds = Number(response.headers()["retry-after"] || 10);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(12, seconds + 1) * 1000),
    );
  }
  throw Error("Auth rate limit persisted");
}
export async function mail(address: string, subject: string) {
  let url = "";
  await expect
    .poll(
      async () => {
        const { messages } = await (
          await fetch(inbox + "messages?limit=50")
        ).json();
        const msg = messages.find(
          (m: { Subject: string; To: { Address: string }[] }) =>
            m.To[0]?.Address === address && m.Subject.includes(subject),
        );
        if (!msg) return false;
        const body = await (await fetch(inbox + "message/" + msg.ID)).json();
        url = body.Text.match(/http:\/\/127\.0\.0\.1:3000\/\S+/)?.[0];
        return !!url;
      },
      { timeout: 12000 },
    )
    .toBe(true);
  return url;
}
export async function signIn(p: Page, address: string, password: string) {
  await p.getByLabel("Email address").fill(address);
  await p.getByLabel("Password", { exact: true }).fill(password);
  await submitAuth(p, "Sign in", "sign-in/email");
}
export async function register(p: Page, address: string, password: string) {
  await p.goto("/account");
  await button(p, "Create an account").click();
  await p.getByLabel("Full name").fill("Demo user");
  await p.getByLabel("Email address").fill(address);
  await p.getByLabel("Password", { exact: true }).fill(password);
  await submitAuth(p, "Create account", "sign-up/email");
  await expect(p.getByRole("status")).toContainText("Check your inbox");
  expect((await p.request.get(root)).status()).toBe(401);
  await p.goto(await mail(address, "Verify"));
  await expect(p.getByRole("status")).toContainText("Email verified");
  await signIn(p, address, password);
  await expect(p.getByText("My workspaces")).toBeVisible();
}
export async function enroll(p: Page, password: string) {
  await p.getByLabel("Current password").fill(password);
  await button(p, "Set up MFA").click();
  const key = await p.getByTestId("setup-key").innerText({ timeout: 8000 });
  const otp = createOTP(base32.decode(key));
  await p.getByLabel("Authenticator code").fill(await otp.totp());
  await button(p, "Confirm setup").click();
  await expect(p.getByText("Two-step verification is on.")).toBeVisible();
  return otp;
}
export async function create(p: Page, name: string, city: string) {
  await button(p, "New workspace").click();
  await p.getByLabel("Business name").fill(name);
  await p.getByLabel("City").fill(city);
  await button(p, "Create workspace").click();
  await expect(p.getByRole("heading", { name, exact: true })).toBeVisible();
  return p.getByLabel("Active workspace").inputValue();
}
