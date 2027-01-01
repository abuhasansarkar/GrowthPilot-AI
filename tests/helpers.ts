import jsQR from "jsqr";
import sharp from "sharp";
import { expect, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Pool } from "pg";
import type { Allowance } from "../packages/contracts/billing";
import { day, type Brief } from "../packages/contracts/planner";
import { blocks, type Item } from "../packages/contracts/studio";
import { compile } from "../packages/providers/planner";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
export const evidencePath =
  process.env.GP_ENGINE_SHOTS === "1"
    ? ".local/engine-shots/"
    : "docs/evidence/UI-Refresh/";
export const inbox = "http://127.0.0.1:58025/api/v1/";
export const root = "/v1/workspaces";
export const origin = process.env.APP_URL!;
export const headers = { origin };
export const email = () => randomUUID() + "@example.test";
export const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
// Sign-in is limited for each address, and all local tests share one address.
export async function patient<T>(
  run: () => Promise<T>,
  limited: (result: T) => number | undefined,
) {
  for (let attempt = 0; ; attempt++) {
    const result = await run(),
      seconds = limited(result);
    if (seconds === undefined || attempt === 3) return result;
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(12, seconds + 1) * 1000),
    );
  }
}
export const waiting = (r: {
  status(): number;
  headers(): Record<string, string>;
}) =>
  r.status() === 429 ? Number(r.headers()["retry-after"] || 10) : undefined;
export async function submitAuth(p: Page, label: string, route: string) {
  const response = await patient(async () => {
    const result = p.waitForResponse(
      (res) =>
        res.url().endsWith("/api/auth/" + route) &&
        res.request().method() === "POST",
    );
    await button(p, label).click();
    return result;
  }, waiting);
  expect(response.ok()).toBeTruthy();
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
        url =
          body.Text.match(/http:\/\/127\.0\.0\.1:\d+\/\S+/g)?.find(
            (link: string) => new URL(link).origin === origin,
          ) ?? "";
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
  await p.goto("/workspace/settings");
  await p.getByLabel("Current password").fill(password);
  await button(p, "Set up 2FA").click();
  const qr = p.getByRole("img", { name: "Authenticator setup QR code" });
  await expect(qr).toBeVisible();
  const { data, info } = await sharp(await qr.screenshot())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const decoded = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  if (!decoded?.data.startsWith("otpauth://totp/")) throw Error("Invalid QR");
  await p.getByText("Enter setup key manually").click();
  await p.getByText("Save your recovery codes now").click();
  expect(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const key = await p.getByTestId("setup-key").innerText({ timeout: 8000 });
  expect(new URL(decoded.data).searchParams.get("secret") === key).toBe(true);
  const otp = createOTP(base32.decode(key));
  await p.getByLabel("Authenticator code").fill(await otp.totp());
  await button(p, "Confirm setup").click();
  await expect(p.getByText("Two-step verification is on.")).toBeVisible();
  await p.goto("/workspace");
  return otp;
}
// A plan from the local sandbox, which takes no money.
export async function buy(p: Page, id: string, plan = "solo") {
  const path = root + "/" + id + "/billing";
  const bill = async () => (await p.request.get(path)).json();
  const act = async (data: object) =>
    expect((await p.request.post(path, { headers, data })).ok()).toBe(true);
  const { state } = await bill();
  await act({ action: "checkout", plan, sequence: state.sequence });
  const { checkout } = await bill();
  await act({
    action: "confirm",
    checkout: checkout.id,
    sequence: state.sequence,
  });
}
// The first workspace has the trial. For another one the first needs a paid
// plan, and the new one starts with a plan of its own.
export async function create(p: Page, name: string, city: string) {
  const allowed: Allowance = await (
    await p.request.get("/v1/account/allowance")
  ).json();
  if (allowed.workspace) await buy(p, allowed.workspace.id);
  await button(p, "New workspace").click();
  await p.getByLabel("Business name").fill(name);
  await p.getByLabel("City").fill(city);
  await button(p, "Create workspace").click();
  if (allowed.next !== "trial") {
    await p.waitForURL(/\/workspace\/billing\//);
    await buy(p, new URL(p.url()).pathname.split("/").at(-1)!);
    await p.goto("/workspace");
  }
  await expect(p.getByRole("heading", { name, exact: true })).toBeVisible();
  return p.getByLabel("Active workspace").inputValue();
}
export async function capture(p: Page, name: string) {
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 940 });
    // A page left scrolled paints its sticky header across the picture.
    await p.evaluate(() => window.scrollTo(0, 0));
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path:
        (process.env.GP_ENGINE_SHOTS === "1"
          ? ".local/engine-shots/"
          : "docs/evidence/UI-Refresh/") +
        name +
        "-" +
        width +
        ".png",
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
    | "Pinterest"
    | "WordPress" = "Facebook",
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
    WordPress: channel === "WordPress" ? 4 : 0,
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
export const fixturePost = (channel: Item["channel"], slot: number): Item => ({
  channel,
  date: "2027-01-" + String(slot + 1).padStart(2, "0"),
  title: "Post " + (slot + 1),
  description: "A fixture post.",
  excerpt: "A fixture post.",
  slug: "post-" + (slot + 1),
  outline: [],
  blocks: blocks("A fixture post."),
  claimSourceMap: { service: randomUUID() },
  sourceVersion: 1,
  assetIds: [],
  cta: "https://harbor-wash.test/quote",
  source: "https://harbor-wash.test/",
  warnings: [],
  graphic: null,
  language: "English",
  tone: "Helpful",
  variation: 0,
  short: false,
});
// Posts of one saved version that wait for the decision of one seat.
export async function openReviews(
  db: Pool,
  wid: string,
  campaign: string,
  reviewer: string,
  items: Item[],
  revision = 1,
) {
  const { user_id } = (
    await db.query(
      "SELECT user_id FROM memberships WHERE workspace_id=$1 AND role='owner'",
      [wid],
    )
  ).rows[0];
  await db.query(
    "INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) VALUES($1,$2,$3,1,$4,$5,'fixture')",
    [
      wid,
      campaign,
      revision,
      user_id,
      { items, folder: "", tags: "", ideas: "" },
    ],
  );
  const ids: string[] = [];
  for (const [slot, item] of items.entries())
    ids.push(
      (
        await db.query(
          "INSERT INTO reviews(workspace_id,campaign_id,revision,slot,reviewer,hash,snapshot,history) VALUES($1,$2,$3,$4,$5,'fixture',$6,'[]') RETURNING id",
          [
            wid,
            campaign,
            revision,
            slot,
            reviewer,
            {
              item,
              target: null,
              time: "09:00",
              timezone: "UTC",
              author: user_id,
            },
          ],
        )
      ).rows[0].id,
    );
  return ids;
}
// Two published posts with tracked links. Closed reviews, so nothing waits for a decision.
export async function publishedPosts(db: Pool, wid: string, campaign: string) {
  const { id: seat, user_id } = (
    await db.query(
      "SELECT id,user_id FROM memberships WHERE workspace_id=$1 AND role='owner'",
      [wid],
    )
  ).rows[0];
  const items = [fixturePost("LinkedIn", 0), fixturePost("Facebook", 1)];
  await db.query(
    "INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) VALUES($1,$2,1,1,$3,$4,'fixture')",
    [wid, campaign, user_id, { items, folder: "", tags: "", ideas: "" }],
  );
  const links: string[] = [];
  for (const [slot, item] of items.entries()) {
    const { channel, title } = item;
    const review = (
      await db.query(
        "INSERT INTO reviews(workspace_id,campaign_id,revision,slot,reviewer,hash,snapshot,history,state) VALUES($1,$2,1,$3,$4,'fixture',$5,'[]','superseded') RETURNING id",
        [
          wid,
          campaign,
          slot,
          seat,
          {
            item,
            target: null,
            time: "09:00",
            timezone: "UTC",
            author: user_id,
          },
        ],
      )
    ).rows[0].id;
    links.push(
      (
        await db.query(
          `INSERT INTO tracking_links(workspace_id,review_id,campaign_id,campaign_label,channel,title,url,utm_source,utm_medium,utm_campaign,code,published_at)
           VALUES($1,$2,$3,'Quote requests',$4,$5,'https://harbor-wash.test/quote','s','m','c',$6,now()-interval '3 days') RETURNING id`,
          [wid, review, campaign, channel, title, "code" + slot],
        )
      ).rows[0].id,
    );
  }
  return links;
}
export const siteEvent = (
  db: Pool,
  wid: string,
  type: "click" | "form_success",
  visitor: string,
  link: string | null,
  hours: number,
) =>
  db.query(
    `INSERT INTO conversion_events(workspace_id,source_event_id,type,digest,occurred_at,consent,visitor,link_id,simulated)
     VALUES($1,$2,$3,md5($2),now()-make_interval(hours=>$4),true,$5,$6,true)`,
    [wid, randomUUID(), type, hours, visitor, link],
  );
