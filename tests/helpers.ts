import { expect, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Pool } from "pg";
import { day, type Brief } from "../packages/contracts/planner";
import { compile } from "../packages/providers/planner";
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
export async function capture(p: Page, name: string) {
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 940 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: "docs/evidence/P13-Pinterest/" + name + "-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => [
        v.id,
        v.nodes.map((n) => n.target),
      ]),
    ).toEqual([]);
  }
}
export async function person(browser: Browser) {
  const context = await browser.newContext({
    baseURL: origin,
    reducedMotion: "reduce",
  });
  context.setDefaultTimeout(10000);
  const page = await context.newPage();
  const address = email();
  await register(page, address, randomUUID());
  return { page, address };
}
// A verified website and compiled plan. Scanning and planning have their own test.
export async function website(
  db: Pool,
  wid: string,
  channel:
    | "Instagram"
    | "Facebook"
    | "LinkedIn"
    | "Google Business"
    | "Threads"
    | "Pinterest" = "Facebook",
) {
  const one = async (sql: string, values: unknown[] = []) =>
    (await db.query(sql, values)).rows[0];
  const actor = (
    await one(
      "SELECT user_id FROM memberships WHERE workspace_id=$1 AND role='owner'",
      [wid],
    )
  ).user_id;
  const site = await one(
    "INSERT INTO sites(workspace_id,url,locale,challenge,verified_at) VALUES($1,'https://harbor-wash.test/','en-US','demo',now()) RETURNING id",
    [wid],
  );
  const run = await one(
    "INSERT INTO crawl_runs(workspace_id,site_id,actor,source,consent_at,status) VALUES($1,$2,$3,'fixture',now(),'completed') RETURNING id",
    [wid, site.id, actor],
  );
  const url = "https://harbor-wash.test/driveways";
  await db.query(
    "INSERT INTO pages(workspace_id,run_id,url,depth) VALUES($1,$2,'https://harbor-wash.test/quote',1)",
    [wid, run.id],
  );
  const source = await one(
    "INSERT INTO pages(workspace_id,run_id,url,depth) VALUES($1,$2,$3,1) RETURNING id",
    [wid, run.id, url],
  );
  const { id: fact } = await one(
    "INSERT INTO brand_facts(workspace_id,page_id,field,value,original,state) VALUES($1,$2,'offer','Driveway cleaning','Driveway cleaning','approved') RETURNING id",
    [wid, source.id],
  );
  const brief: Brief = {
    command: "Plan drafts",
    goal: "Quote requests",
    audience: "Homeowners",
    source: fact,
    start: day(new Date().toISOString().slice(0, 10), 1),
    timezone: "UTC",
    time: "10:00",
    cta: "/quote",
    budget: 8,
    frequency: 2,
    blackouts: "",
    WordPress: 0,
    Facebook: channel === "Facebook" ? 8 : 0,
    LinkedIn: channel === "LinkedIn" ? 8 : 0,
    "Google Business": channel === "Google Business" ? 8 : 0,
    Threads: channel === "Threads" ? 8 : 0,
    Pinterest: channel === "Pinterest" ? 8 : 0,
    Instagram: channel === "Instagram" ? 8 : 0,
  };
  const plan = compile(
    brief,
    [{ id: fact, value: "Driveway cleaning", revision: 1, url, audit: [] }],
    ["/quote"],
  );
  const { id: campaign } = await one(
    "INSERT INTO campaigns(workspace_id,snapshot) VALUES($1,$2) RETURNING id",
    [
      wid,
      {
        brief,
        plan,
        cancelled: false,
        trace: {
          fingerprint: "",
          version: "fixture",
          ms: 0,
          tokens: 0,
          cost: 0,
        },
      },
    ],
  );
  return { campaign: campaign as string, brief };
}
