import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { button, email, patient, register, root, waiting } from "./helpers";
const site = "https://shop.growthpilot-fixture.com";
const catalog = {
  site,
  author: { id: 7, name: "Ana Editor" },
  categories: [{ id: 3, name: "News" }],
  tags: [],
  publish: true,
  upload: false,
};
test("an owner connects and disconnects the verified WordPress website", async ({
  page: p,
}) => {
  await register(p, email(), randomUUID());
  const wid = randomUUID();
  let connection: object | null = null;
  const sent: Record<string, unknown>[] = [];
  await p.route("**/v1/facebook/" + wid, (r) => r.fulfill({ json: null }));
  await p.route("**/v1/workspaces/" + wid + "/reviews**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith("/connect")) {
      const body = r.request().postDataJSON();
      sent.push(body);
      if (body.password !== "good pass word")
        return r.fulfill({
          status: 409,
          json: {
            message: "Credential revoked or permission denied. Reconnect.",
          },
        });
      connection = { site, platform: "wordpress", health: "Healthy", catalog };
      return r.fulfill({ json: catalog });
    }
    if (path.endsWith("/wordpress/disconnect")) {
      connection = {
        site,
        platform: "wordpress",
        health: "Disconnected",
        catalog: null,
      };
      return r.fulfill({ json: { ok: true } });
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
        wordpress: { ready: true, live: true, sites: [site], connection },
      },
    });
  });
  await p.goto("/workspace/reviews/" + wid);
  await button(p, "Channels").click();
  const card = p.getByRole("region", { name: "Website", exact: true });
  await card.getByLabel("WordPress username").fill("ana");
  await card.getByLabel("Application Password").fill("wrong");
  await card.getByRole("button", { name: /^Connect / }).click();
  await expect(p.locator(".banner.bad")).toContainText("permission denied");
  await card.getByLabel("Application Password").fill("good pass word");
  await card.getByRole("button", { name: /^Connect / }).click();
  await expect(card.getByText("Connected", { exact: true })).toBeVisible();
  expect(sent.at(-1)).toEqual({
    mode: "site",
    site,
    user: "ana",
    password: "good pass word",
  });
  await expect(card.getByLabel("Application Password")).toHaveCount(0);
  await expect(card.getByText(/Ana Editor/)).toBeVisible();
  await card.getByLabel("Category").selectOption({ label: "News" });
  expect(
    (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
  ).toEqual([]);
  await card.getByRole("button", { name: "Disconnect" }).click();
  await expect(card.getByText("Disconnected", { exact: true })).toBeVisible();
  await expect(card.getByLabel("Application Password")).toHaveValue("");
});
test("a member can delete the account with the right password", async ({
  page: p,
}) => {
  const address = email(),
    password = randomUUID();
  await register(p, address, password);
  await p.goto("/workspace/settings");
  p.on("dialog", (d) => void d.accept());
  const card = p.getByRole("region", { name: "Delete account" });
  await card.getByText("What happens and how").click();
  await card.getByLabel("Password").fill("not the password");
  await button(p, "Delete my account").click();
  await expect(card.getByRole("alert")).toContainText(
    "Reauthentication failed",
  );
  await card.getByLabel("Password").fill(password);
  await button(p, "Delete my account").click();
  await expect(p).toHaveURL(/\/account$/);
  expect((await p.request.get(root)).status()).toBe(401);
  await p.getByLabel("Email address").fill(address);
  await p.getByLabel("Password", { exact: true }).fill(password);
  // The limit for sign-ins is shared by all local tests and proves nothing here.
  const answer = await patient(async () => {
    const result = p.waitForResponse((r) =>
      r.url().endsWith("/api/auth/sign-in/email"),
    );
    await button(p, "Sign in").click();
    return result;
  }, waiting);
  expect(answer.status()).toBe(401);
  await expect(p.getByText("Invalid email or password")).toBeVisible();
});
test("every page runs only scripts with its own nonce", async ({ page: p }) => {
  const problems: string[] = [];
  p.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  // A part that loads later takes its script tag away again, so each new tag is noted at once.
  await p.addInitScript(() => {
    const seen: { late: boolean; nonce: string }[] = [];
    Object.assign(window, { seenScripts: seen });
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof HTMLScriptElement)
            seen.push({
              late: !!node.dataset.webpack,
              nonce: node.nonce ?? "",
            });
    }).observe(document, { childList: true, subtree: true });
  });
  const seen = () =>
    p.evaluate(
      () =>
        (
          window as unknown as {
            seenScripts: { late: boolean; nonce: string }[];
          }
        ).seenScripts,
    );
  for (const path of ["/", "/account", "/pricing", "/support", "/privacy"]) {
    const res = await p.goto(path);
    const policy = res!.headers()["content-security-policy"]!;
    const nonce = /'nonce-([^']+)'/.exec(policy)![1];
    expect(policy).not.toMatch(/script-src[^;]*unsafe/);
    const found = await p
      .locator("script")
      .evaluateAll((all) => all.map((s) => (s as HTMLScriptElement).nonce));
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(found)).toEqual(new Set([nonce]));
    // The harbor on the home page is such a later part.
    if (path === "/")
      await expect
        .poll(async () => (await seen()).filter((s) => s.late).length)
        .toBeGreaterThan(0);
    expect(new Set((await seen()).map((s) => s.nonce))).toEqual(
      new Set([nonce]),
    );
  }
  expect(problems).toEqual([]);
});
