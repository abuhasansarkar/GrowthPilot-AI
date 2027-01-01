import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { networkIds } from "../packages/contracts/demo";
import { button, email, register, evidencePath } from "./helpers";
// Screens of a live server, with recorded answers instead of real accounts.
const site = "https://shop.growthpilot-fixture.com";
const month = 30 * 86400000;
const clean = async (p: Page) =>
  expect(
    (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
  ).toEqual([]);
const capture = async (p: Page, name: string) => {
  if (process.env.GP_ENGINE_SHOTS !== "1" && process.env.CAPTURE_LIVE !== "1")
    return;
  await p.evaluate(() => scrollTo(0, 0));
  await p.screenshot({
    path: evidencePath + name + ".png",
    fullPage: true,
    animations: "disabled",
  });
};
const none = (over = {}) => ({
  ready: true,
  enabled: true,
  health: "Disconnected",
  account: null,
  options: [],
  expires: null,
  notice: "",
  revision: 0,
  ...over,
});
test("an owner connects channels and a hosted website on a live server", async ({
  page: p,
}) => {
  await register(p, email(), randomUUID());
  const wid = randomUUID();
  const channels: Record<string, ReturnType<typeof none>> = Object.fromEntries(
    networkIds.map((n) => [n, none()]),
  );
  Object.assign(channels.threads!, none({ ready: false, enabled: false }));
  Object.assign(
    channels.google!,
    none({ notice: "Google Business access was not allowed." }),
  );
  Object.assign(
    channels.linkedin!,
    none({
      health: "Healthy",
      options: [
        { id: "7", name: "Harbor Wash" },
        { id: "8", name: "Harbor Studio" },
      ],
      expires: new Date(Date.now() + 2 * month).toISOString(),
      revision: 3,
    }),
  );
  let connection: object | null = null;
  const sent: { path: string; body: unknown }[] = [];
  await p.route("**/v1/facebook/" + wid, (r) => r.fulfill({ json: null }));
  await p.route("**/v1/channels/" + wid + "/**", (r) => {
    const path = new URL(r.request().url()).pathname,
      body = r.request().postDataJSON();
    sent.push({ path, body });
    if (path.endsWith("/start"))
      return r.fulfill({ json: { url: "/pricing?from=pinterest" } });
    Object.assign(channels.linkedin!, {
      account: { id: "7", name: "Harbor Wash" },
      revision: 4,
    });
    return r.fulfill({ json: { health: "Healthy", warning: "" } });
  });
  await p.route("**/v1/workspaces/" + wid + "/reviews**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith("/website/connect")) {
      sent.push({ path, body: r.request().postDataJSON() });
      const catalog = {
        platform: "shopify",
        site,
        author: { id: "Harbor", name: "Harbor" },
        categories: [{ id: "gid://shopify/Blog/1", name: "News" }],
        tags: [],
        publish: true,
        upload: true,
      };
      connection = { site, platform: "shopify", health: "Healthy", catalog };
      return r.fulfill({ json: catalog });
    }
    return r.fulfill({
      json: {
        role: "owner",
        membership: randomUUID(),
        demo: false,
        staging: "",
        stagingPublish: false,
        reviewers: [],
        rows: [],
        channels,
        wordpress: { ready: true, live: true, sites: [site], connection },
      },
    });
  });
  const open = async () => {
    await p.goto("/workspace/reviews/" + wid);
    await button(p, "Channels").click();
  };
  await open();
  const card = (name: string) => p.getByRole("region", { name, exact: true });
  // A network without an app on this server offers nothing to click.
  await expect(card("Threads")).toContainText("not switched on");
  await expect(card("Threads").getByRole("button")).toHaveCount(0);
  await expect(card("Google Business Profile").getByRole("alert")).toHaveText(
    "Google Business access was not allowed.",
  );
  const linkedin = card("LinkedIn Page");
  await expect(linkedin.getByText("Choose", { exact: true })).toBeVisible();
  await expect(linkedin).not.toContainText("Sign in again before");
  const use = linkedin.getByRole("button", { name: "Use this Page" });
  await expect(use).toBeDisabled();
  await linkedin.getByLabel("Choose a Page").selectOption("7");
  await use.click();
  await expect(linkedin.getByText("Connected", { exact: true })).toBeVisible();
  await expect(linkedin).toContainText("Sign in again before");
  expect(sent.at(-1)).toEqual({
    path: "/v1/channels/" + wid + "/linkedin",
    body: { action: "select", account: "7", revision: 3 },
  });
  // Each platform asks for its own login.
  const website = card("Website");
  await expect(website.getByLabel("WordPress username")).toBeVisible();
  for (const [name, field] of [
    ["Webflow", "Site token"],
    ["Ghost", "Admin API key"],
    ["Wix", "Account ID"],
    ["Shopify", "Store address"],
  ] as const) {
    await website.getByLabel("Built with").selectOption({ label: name });
    await expect(website.getByLabel(field)).toBeVisible();
  }
  await expect(website.getByLabel("WordPress username")).toHaveCount(0);
  await website.getByLabel("Store address").fill("harbor.myshopify.com");
  await website.getByLabel("Client ID").fill("client");
  await website.getByLabel("Client secret").fill("secret");
  await website.getByRole("button", { name: /^Connect / }).click();
  await expect(website.getByText("Connected", { exact: true })).toBeVisible();
  expect(sent.at(-1)!.body).toEqual({
    platform: "shopify",
    site,
    login: {
      shop: "harbor.myshopify.com",
      client: "client",
      secret: "secret",
    },
  });
  await expect(website.getByLabel("Client secret")).toHaveCount(0);
  const soon = card("Coming soon");
  await expect(soon).toContainText("Squarespace");
  await expect(soon.locator("a,button,input")).toHaveCount(0);
  await clean(p);
  await capture(p, "live-channels");
  await p.setViewportSize({ width: 320, height: 800 });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await card("Pinterest")
    .getByRole("button", { name: "Connect Pinterest" })
    .click();
  await expect(p).toHaveURL(/\/pricing\?from=pinterest$/);
});
test("a customer buys and manages a plan on the payment page", async ({
  page: p,
}) => {
  await register(p, email(), randomUUID());
  const wid = randomUUID(),
    now = Date.now();
  const bill = {
    state: {
      plan: "trial",
      status: "trial",
      start: now,
      end: now + 7 * 86400000,
      cycle: randomUUID(),
      offset: 0,
      next: null as string | null,
      sequence: 0,
    },
    used: 2,
    checkout: null as null,
    readonly: false,
    subscribed: false,
    linked: false,
    invoices: [] as object[],
    deletion: null as null,
    erases: null as null,
    events: [],
    cost: 0,
    sandbox: false,
    online: true,
    partner: "Stripe",
    test: true,
    automationExport: false,
    contact: "help@growthpilot-fixture.com",
  };
  let offline = true;
  const bodies: unknown[] = [];
  await p.route("**/v1/workspaces/" + wid + "/billing**", (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname.endsWith("/start")) {
      if (offline)
        return r.fulfill({
          status: 409,
          json: { message: "The card was refused, so your trial goes on." },
        });
      Object.assign(bill.state, {
        plan: "agency",
        status: "active",
        next: null,
        end: now + month,
      });
      return r.fulfill({ status: 201, json: { result: "applied" } });
    }
    if (pathname.endsWith("/checkout") || pathname.endsWith("/portal")) {
      bodies.push(r.request().postDataJSON());
      if (offline)
        return r.fulfill({
          status: 409,
          json: { message: "The payment service did not answer. Try again." },
        });
      return r.fulfill({ json: { url: "/pricing?to=" + bodies.length } });
    }
    return r.fulfill({ json: bill });
  });
  await p.goto("/workspace/billing/" + wid);
  await expect(
    p.getByText(/secure page of our payment partner Stripe/),
  ).toBeVisible();
  await expect(p.getByText(/Only the test cards of Stripe work/)).toBeVisible();
  await expect(p.getByText(/7-day trial with 12 credits/)).toBeVisible();
  await expect(p.getByText(/sandbox/i)).toHaveCount(0);
  await expect(button(p, "Open diagnostics")).toHaveCount(0);
  await expect(
    p.getByRole("link", { name: "help@growthpilot-fixture.com" }),
  ).toBeVisible();
  await expect(button(p, "Manage subscription")).toHaveCount(0);
  await button(p, "Choose agency").click();
  await expect(p.getByRole("alert").first()).toContainText("did not answer");
  offline = false;
  await expect(p.getByText(/Your trial stays free until/)).toBeVisible();
  await button(p, "Choose agency").click();
  await expect(p).toHaveURL(/\/pricing\?to=2$/);
  await p.goto("/workspace/billing/" + wid);
  await p.getByLabel("Skip the trial and start today").check();
  await expect(p.getByText(/You pay today/)).toBeVisible();
  await button(p, "Choose solo").click();
  await expect(p).toHaveURL(/\/pricing\?to=3$/);
  expect(bodies).toEqual([
    { plan: "agency" },
    { plan: "agency" },
    { plan: "solo", today: true },
  ]);
  // Back from the payment page before the confirmation has arrived.
  await p.goto("/workspace/billing/" + wid + "?paid=1");
  await expect(
    p.getByText(/Waiting for the payment to be confirmed/),
  ).toBeVisible();
  await clean(p);
  Object.assign(bill, { subscribed: true, linked: true });
  bill.state.next = "agency";
  const current = p.getByRole("region", { name: "Current plan" });
  // The trial goes on with the chosen plan behind it.
  await expect(current).toContainText(
    "Agency starts then for $149.00 each month. Cancel before that day and you pay nothing.",
    { timeout: 15000 },
  );
  await expect(current).toContainText("Trial plan");
  await expect(p.getByText(/Waiting for the payment/)).toHaveCount(0);
  await clean(p);
  await capture(p, "live-billing-trial");
  offline = true;
  await button(p, "Pay $149.00 and start agency today").click();
  await expect(p.getByRole("alert").first()).toContainText("card was refused");
  offline = false;
  await button(p, "Pay $149.00 and start agency today").click();
  await expect(current).toContainText("Agency plan");
  await expect(button(p, "Pay $149.00 and start agency today")).toHaveCount(0);
  await expect(button(p, "Choose solo")).toHaveCount(0);
  await capture(p, "live-billing");
  await button(p, "Manage subscription").click();
  await expect(p).toHaveURL(/\/pricing\?to=4$/);
  // A payment that failed, and a plan that was cancelled.
  bill.state.status = "grace";
  await p.goto("/workspace/billing/" + wid);
  await expect(p.getByRole("alert").first()).toContainText(
    "The last payment did not go through",
  );
  await clean(p);
  await p.setViewportSize({ width: 320, height: 800 });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  bill.state.status = "cancelled";
  bill.subscribed = false;
  await p.reload();
  await expect(current).toContainText("Access ends");
  // It still runs at the payment service, so it is renewed there.
  await expect(button(p, "Manage subscription")).toBeVisible();
  await expect(button(p, "Choose solo")).toHaveCount(0);
  Object.assign(bill, { readonly: true, linked: false });
  await p.reload();
  await expect(button(p, "Choose solo")).toBeVisible();
  await expect(p.getByLabel("Skip the trial and start today")).toHaveCount(0);
});
test("the landing page lists planned work without offering it", async ({
  page: p,
}) => {
  await p.goto("/");
  const section = p.getByRole("region", { name: "Coming soon" });
  await expect(section.getByText("Google Analytics 4")).toBeHidden();
  await section.getByText("Coming soon").click();
  await expect(section.getByText("Google Analytics 4")).toBeVisible();
  await expect(section.locator("a,button")).toHaveCount(0);
  await clean(p);
});
