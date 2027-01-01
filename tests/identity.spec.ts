import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";
import {
  evidencePath,
  root,
  origin,
  headers,
  email,
  button,
  mail,
  signIn,
  patient,
  register,
  waiting,
  enroll,
  create,
} from "./helpers";
test.beforeEach(() => {
  expect(process.env.APP_ENV).toBe("local");
  if (process.env.COMPOSE_PROJECT_NAME === "gpengineqa") {
    expect(origin).toBe("http://127.0.0.1:3100");
    expect(process.env.API_URL).toBe("http://127.0.0.1:4106");
  } else expect(origin).toBe("http://127.0.0.1:3000");
});
test("Brand Hub ownership, scan, lock, edit, rescan and manual sources", async ({
  page: p,
}) => {
  test.setTimeout(170000);
  const password = randomUUID();
  await register(p, email(), password);
  const first = await create(p, "Harbor Wash", "Tampa");
  const second = await create(p, "North Studio", "London");
  await p.getByLabel("Active workspace").selectOption(first);
  await expect(p.getByText("Tampa")).toBeVisible();
  await p.getByRole("link", { name: /Open Brand Hub/ }).click();
  await button(p, "Use local demo site").click();
  await button(p, "Add site").click();
  await expect(button(p, "Verify ownership")).toBeVisible();
  const base = root + "/" + first;
  const hub = async () => (await p.request.get(base + "/brand")).json();
  const [{ id: siteId }] = (await hub()).sites;
  const scan = async (consent: boolean) =>
    p.request.post(base + "/scans", { headers, data: { siteId, consent } });
  expect((await scan(true)).status()).toBe(403);
  await button(p, "Verify ownership").click();
  const check = p.getByRole("checkbox");
  await expect(check).toBeVisible();
  expect((await scan(false)).status()).toBe(400);
  await check.check();
  await button(p, "Scan website").click();
  const row = (name: string) => p.getByRole("article", { name });
  const offer = row("Offer · Driveway cleaning"),
    city = row("Location · Tampa");
  await expect(offer).toBeVisible({ timeout: 17000 });
  await expect(p.getByText("Blocked by robots.txt")).toBeVisible();
  await expect(p.getByText("Redirect blocked")).toBeVisible();
  await expect(p.getByText("Not an HTML page")).toBeVisible();
  await expect(p.getByText("Untrusted instructions detected")).toBeVisible();
  const entries = (await hub()).facts;
  expect(entries).toHaveLength(7);
  expect(entries.every((f: { state: string }) => f.state === "pending")).toBe(
    true,
  );
  const click = (name: string, action: string) =>
    row(name).getByRole("button", { name: action, exact: true }).click();
  await click("Offer · Driveway cleaning", "Confirm");
  await expect(offer.getByText("Approved")).toBeVisible();
  await click("Location · Tampa", "Confirm");
  await click("Location · Tampa", "Lock");
  await expect(city.getByText("Locked")).toBeVisible();
  const tampa = (await hub()).facts.find(
    (f: { value: string }) => f.value === "Tampa",
  );
  const edit = (wid: string, rev: number) =>
    p.request.patch(root + "/" + wid + "/facts/" + tampa.id, {
      headers: { origin, "If-Match": '"' + rev + '"' },
      data: { action: "edit", value: "Changed" },
    });
  expect((await edit(first, tampa.revision)).status()).toBe(409);
  expect((await edit(first, 1)).status()).toBe(412);
  expect((await edit(second, tampa.revision)).status()).toBe(404);
  await click("Brand voice · Friendly and practical", "Edit");
  await p.getByLabel("Edit value").fill("Clear and helpful");
  await button(p, "Save edit").click();
  await expect(row("Brand voice · Clear and helpful")).toBeVisible();
  await click("Audience · Homeowners", "Reject");
  await expect(
    row("Audience · Homeowners").getByText("Rejected"),
  ).toBeVisible();
  await check.check();
  await button(p, "Rescan website").click();
  await expect
    .poll(
      async () =>
        (await hub()).runs.filter(
          (r: { status: string }) => r.status === "partial",
        ).length,
      { timeout: 15000 },
    )
    .toBe(2);
  await p.reload();
  await expect(city.getByText("Locked")).toBeVisible();
  await expect(row("Brand voice · Clear and helpful")).toBeVisible();
  await expect(
    row("Audience · Homeowners").getByText("Rejected"),
  ).toBeVisible();
  await expect(offer.getByText("Approved")).toBeVisible();
  expect((await hub()).facts).toHaveLength(7);
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 940 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: evidencePath + "brand-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => [
        v.id,
        v.nodes.map((n) => n.target),
      ]),
    ).toEqual([]);
  }
  await button(p, "SEO audit").click();
  await expect(row("Broken internal link")).toBeVisible();
  const report = (await hub()).sites[0];
  const dismiss = (workspace: string) =>
    p.request.post(root + "/" + workspace + "/sites/" + siteId + "/seo", {
      headers,
      data: {
        issue: report.seo.issues[0].id,
        ignored: true,
        version: report.seo_version,
      },
    });
  expect((await dismiss(second)).status()).toBe(404);
  await click("Noindex", "Ignore");
  await expect(row("Noindex").getByText("Ignored")).toBeVisible();
  expect((await dismiss(first)).status()).toBe(412);
  await p.getByLabel(/Competitor URLs/).fill("https://example.org/cleaning");
  await button(p, "Save references").click();
  await expect(
    p.locator("p").filter({ hasText: /Competitor .*example.org/ }),
  ).toBeVisible();
  await click("Broken internal link", "Rescan");
  await expect(check).toBeFocused();
  await check.check();
  await button(p, "Repair demo & rescan").click();
  await expect(p.getByText("Resolved history (2)")).toBeVisible({
    timeout: 15000,
  });
  await expect(row("Broken internal link")).toHaveCount(0);
  await expect(
    p.locator("p").filter({ hasText: /Competitor .*example.org/ }),
  ).toBeVisible();
  expect((await hub()).facts).toHaveLength(7);
  await expect(row("Noindex").getByText("Ignored")).toBeVisible();
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 940 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: evidencePath + "seo-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
  }
  await button(p, "Brand facts").click();
  await click(
    "Call to action " + String.fromCharCode(183) + " /quote",
    "Confirm",
  );
  await expect(
    row("Call to action " + String.fromCharCode(183) + " /quote").getByText(
      "Approved",
    ),
  ).toBeVisible();
  await p.goto("/workspace/plan/" + first);
  await button(p, "Use sample").click();
  await button(p, "Extract fields").click();
  await p.getByLabel("Audience").fill("Homeowners");
  await p.getByLabel("Start date").fill("2030-01-07");
  await button(p, "Save brief").click();
  await expect(p.getByLabel("Saved campaigns").locator("option")).toHaveCount(
    2,
  );
  await p.getByLabel("Credit budget").fill("4");
  await button(p, "Compile plan").click();
  await expect(p.getByText(/Insufficient credits/)).toBeVisible();
  await p.getByLabel("Credit budget").fill("5");
  await button(p, "Compile plan").click();
  await expect(p.getByText(/5 deliverables/)).toBeVisible();
  await p.getByLabel("Facebook date").first().fill("2030-01-16");
  await p.getByLabel("Lock date").nth(2).check();
  await button(p, "Save edits").click();
  await button(p, "Regenerate week 2").click();
  await expect(p.getByLabel("Week 2 goal")).toHaveValue(/Explain how/);
  await p.reload();
  await expect(p.getByLabel("Facebook date").first()).toHaveValue("2030-01-16");
  await expect(p.getByLabel("Facebook date").first()).toBeDisabled();
  expect(
    (await (await p.request.get(root + "/" + second + "/campaigns")).json())
      .campaigns,
  ).toHaveLength(0);
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 940 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: evidencePath + "planner-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
  }
  await button(p, "Undo").click();
  await expect(p.getByLabel("Week 2 goal")).toHaveValue(/Explain the process/);
  const plannerUrl = p.url();
  const campaignId = await p.getByLabel("Saved campaigns").inputValue();
  await p.getByRole("link", { name: "Open Content Studio" }).click();
  await button(p, "Generate drafts").click();
  await expect(p.getByText("Saved version 1")).toBeVisible();
  const studioPath = base + "/campaigns/" + campaignId + "/studio";
  expect((await p.request.get(studioPath + "/demo/cta")).status()).toBe(200);
  expect((await p.request.get(studioPath + "/demo/source")).status()).toBe(200);
  const firstVersion = await (await p.request.get(studioPath)).json();
  expect(
    (
      await p.request.get(
        root + "/" + second + "/campaigns/" + campaignId + "/studio",
      )
    ).status(),
  ).toBe(404);
  const facebook = p.getByRole("button", { name: /^Facebook, / }).first();
  await facebook.click();
  const draft = p.getByLabel("Draft text");
  const original = await draft.inputValue();
  await draft.fill("Save 50% discount");
  await expect(p.locator("main").getByRole("alert")).toContainText(
    "unverified",
  );
  await draft.fill("What would you like to know before requesting a quote?");
  await expect(p.getByText("Saved version 2")).toBeVisible();
  expect(
    (
      await p.request.post(studioPath, {
        headers,
        data: {
          revision: 1,
          campaignRevision: firstVersion.revision,
          snapshot: firstVersion.versions[0].snapshot,
        },
      })
    ).status(),
  ).toBe(409);
  await p.reload();
  await facebook.click();
  await expect(draft).toHaveValue(/What would/);
  await button(p, "Regenerate selected").click();
  await expect(draft).toHaveValue(/What would/);
  await button(p, "Discard suggestion").click();
  await p.getByLabel("Compare versions").selectOption("1");
  await button(p, "Restore entire version").click();
  await expect(draft).toHaveValue(original);
  await p.getByText("Graphics & image rights").click();
  const photo = p.getByLabel("Upload photo");
  await expect(photo).toBeDisabled();
  const file = {
    name: "sample.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 500, height: 330, channels: 3, background: "#7da9b1" },
    })
      .png()
      .toBuffer(),
  };
  expect(
    (
      await p.request.post(studioPath + "/assets", {
        headers,
        multipart: { image: file },
      })
    ).status(),
  ).toBe(400);
  await p.getByLabel(/I have rights/).check();
  await photo.setInputFiles(file);
  await p.getByLabel("Image alt text").fill("Blue sample");
  const preview = p.getByAltText("Blue sample");
  await expect
    .poll(() => preview.evaluate((e: HTMLImageElement) => e.naturalWidth))
    .toBe(1200);
  await button(p, "Square").click();
  await expect
    .poll(() => preview.evaluate((e: HTMLImageElement) => e.naturalWidth))
    .toBe(1080);
  await button(p, "Attach graphic").click();
  await expect(p.getByText("Saved version 4")).toBeVisible();
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 960 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: evidencePath + "studio-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
  }
  p.setDefaultTimeout(6500);
  await p.getByRole("link", { name: "Send for review" }).click();
  await p.getByLabel("Selected item").selectOption("0");
  await button(p, "Check connection").click();
  await p
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("1");
  await p.getByRole("combobox", { name: "Tag", exact: true }).selectOption("2");
  await button(p, "Submit selected").click();
  await p.getByLabel("Review comment").fill("Check the link");
  await button(p, "Add comment").click();
  await expect(button(p, "Approve selected")).toBeDisabled();
  await button(p, "Reply").click();
  await p.getByLabel("Thread reply").fill("Checked");
  await button(p, "Add comment").click();
  await button(p, "Resolve").click();
  await button(p, "Approve selected").click();
  await button(p, "Simulate Create staging draft").click();
  await expect(p.getByText("Simulated in WordPress: Draft")).toBeVisible();
  const reviews = async () =>
    (await (await p.request.get(base + "/reviews")).json()).rows;
  const created = (await reviews())[0];
  await p.getByText("Open simulated staging post").click();
  await expect(
    p
      .locator("article")
      .getByRole("heading", { name: "Prepare your request", exact: true }),
  ).toBeVisible();
  await p.getByText("Open simulated staging post").click();
  const download = p.waitForEvent("download");
  await p.getByRole("link", { name: "Export HTML" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.html$/);
  expect(
    (
      await p.request.post(base + "/reviews", {
        headers,
        data: {
          id: created.id,
          version: created.version,
          action: "draft",
          auth: { mode: "demo", user: "", password: "" },
        },
      })
    ).status(),
  ).toBe(409);
  await button(p, "Simulate Publish on staging").click();
  await expect(p.getByText("Simulated in WordPress: Published")).toBeVisible();
  expect((await reviews())[0].delivery.remote.id).toBe(
    created.delivery.remote.id,
  );
  expect(
    (await (await p.request.get(root + "/" + second + "/reviews")).json()).rows,
  ).toHaveLength(0);
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 960 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: evidencePath + "review-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
  }
  for (const [i, action, status] of [
    [1, "Request changes", "changes_requested"],
    [2, "Reject", "rejected"],
    [3, "Approve selected", "approved"],
    [4, "Approve selected", "approved"],
  ] as const) {
    await p.getByLabel("Selected item").selectOption(String(i));
    await button(p, "Submit selected").click();
    await button(p, action).click();
    await expect
      .poll(
        async () =>
          (await reviews()).find((r: { slot: number }) => r.slot === i)?.state,
      )
      .toBe(status);
    if (i === 3) {
      await button(p, "Revoke approval").click();
      await expect.poll(async () => (await reviews())[0].state).toBe("revoked");
    }
  }
  await p.getByRole("link", { name: "Back to Studio" }).click();
  await p
    .getByLabel("Draft text")
    .fill("Please ask about access before booking.");
  await expect(p.getByText("Saved version 5")).toBeVisible();
  expect(
    (await reviews()).find((r: { slot: number }) => r.slot === 4).state,
  ).toBe("superseded");
  expect(
    (await reviews()).find((r: { slot: number }) => r.slot === 0).delivery
      .status,
  ).toBe("published");
  await facebook.click();
  await p.getByRole("link", { name: "Send for review" }).click();
  const fbRoot = "/v1/facebook/" + first;
  const stateRequest = await p.request.post(fbRoot + "/start", {
    headers,
    data: { simulated: true },
  });
  const redirect = (await stateRequest.json()).url;
  expect((await p.request.get(redirect, { maxRedirects: 0 })).status()).toBe(
    303,
  );
  expect((await p.request.get(redirect, { maxRedirects: 0 })).status()).toBe(
    400,
  );
  await button(p, "Connect simulated Page").click();
  const harborPage = "Harbor Wash (simulated) / demo-0";
  await button(p, harborPage).click();
  await button(p, "Check Page health").click();
  await expect(p.getByText("Healthy", { exact: true })).toBeVisible();
  await button(p, "Submit selected").click();
  await button(p, "Approve selected").click();
  await expect(button(p, "Simulate Facebook send")).toBeVisible();
  const fbReview = (await reviews())[0];
  const send = () =>
    p.request.post(base + "/reviews/facebook", {
      headers,
      data: { id: fbReview.id, version: fbReview.version, page: "demo-0" },
    });
  await button(p, "Reconnect simulated Page").click();
  await button(p, "North Studio (simulated) / demo-1").click();
  await expect(p.getByText(/Wrong account/)).toBeVisible();
  expect((await send()).status()).toBe(409);
  await button(p, "Reconnect simulated Page").click();
  await button(p, harborPage).click();
  await expect(button(p, "Simulate Facebook send")).toBeVisible();
  // Simulate a process that stopped after committing the sending state.
  const interrupt = async (id: string, minutes: number, delivery = {}) => {
    const admin = new Pool({
      connectionString: process.env.MIGRATION_DATABASE_URL,
    });
    try {
      const result = await admin.query(
        "UPDATE reviews SET delivery=$3::jsonb,version=version+1,updated_at=now()-make_interval(mins=>$4::int) WHERE id=$1 AND workspace_id=$2",
        [
          id,
          first,
          JSON.stringify({ ...delivery, status: "sending" }),
          minutes,
        ],
      );
      expect(result.rowCount).toBe(1);
    } finally {
      await admin.end();
    }
  };
  const find = async (id: string) =>
    (await reviews()).find((r: { id: string }) => r.id === id);
  const reconcile = async (id: string, outcome: string, wid = first) =>
    (
      await p.request.post(root + "/" + wid + "/reviews/reconcile", {
        headers,
        data: { id, version: (await find(id)).version, outcome },
      })
    ).status();
  await p.getByRole("button", { name: /Facebook, version 5/ }).click();
  await interrupt(fbReview.id, 1);
  await button(p, "Refresh queue").click();
  await expect(p.getByText(/Delivery in progress/)).toHaveCount(1);
  await expect(
    p.getByRole("status").filter({ hasText: "Delivery in progress" }),
  ).toBeVisible();
  await expect(button(p, "Release stuck delivery")).toHaveCount(0);
  expect(await reconcile(fbReview.id, "release")).toBe(409);
  expect(await reconcile(fbReview.id, "not_sent")).toBe(409);
  await interrupt(fbReview.id, 6);
  expect(await reconcile(fbReview.id, "release", second)).toBe(404);
  await button(p, "Refresh queue").click();
  await button(p, "Release stuck delivery").click();
  await expect(button(p, "Not on the Page")).toBeVisible();
  await expect(button(p, "Simulate Facebook send")).toHaveCount(0);
  expect((await send()).status()).toBe(409);
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 960 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: evidencePath + "reconcile-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
  }
  await button(p, "Not on the Page").click();
  await button(p, "Simulate Facebook send").click();
  await expect(
    p.getByRole("heading", { name: "Simulated receipt" }),
  ).toBeVisible();
  const receipt = (await reviews())[0].delivery.receipt;
  expect(receipt.simulated).toBe(true);
  const receiptFile = p.waitForEvent("download");
  await p.getByRole("link", { name: "Export receipt" }).click();
  expect((await receiptFile).suggestedFilename()).toBe("facebook-receipt.json");
  expect(JSON.stringify(receipt)).not.toContain("Token");
  expect(receipt.kind).toBe("photo");
  expect(await (await send()).json()).toEqual(receipt);
  expect(
    (await reviews())[0].history.filter(
      (e: { action: string }) => e.action === "facebook_send",
    ),
  ).toHaveLength(1);
  expect(
    (await (await p.request.get("/v1/facebook/" + second)).json()).page,
  ).toBeNull();
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 960 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: evidencePath + "facebook-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
  }
  await interrupt(fbReview.id, 6);
  expect(await reconcile(fbReview.id, "release")).toBe(201);
  expect(await reconcile(fbReview.id, "sent")).toBe(201);
  const confirmed = await find(fbReview.id);
  expect(confirmed.delivery.status).toBe("published");
  expect(confirmed.delivery.receipt).toBeUndefined();
  expect((await send()).status()).toBe(409);
  expect(await reconcile(fbReview.id, "not_sent")).toBe(409);
  const { remote } = (await find(created.id)).delivery;
  await interrupt(created.id, 6, { remote });
  expect(await reconcile(created.id, "release")).toBe(201);
  expect((await find(created.id)).delivery).toMatchObject({
    status: "uncertain",
    remote: { id: remote.id },
  });
  expect(await reconcile(created.id, "not_sent")).toBe(409);
  await button(p, "Disconnect Page").click();
  await expect(p.getByText("Disconnected", { exact: true })).toBeVisible();
  await button(p, "Connect simulated Page").click();
  await button(p, harborPage).click();
  await p.getByText("Revoke Facebook access").click();
  await button(p, "Confirm revocation").click();
  await expect(p.getByText("Revoked", { exact: true })).toBeVisible();
  await p.goto(plannerUrl);
  await button(p, "Duplicate campaign").click();
  await expect(p.getByLabel("Saved campaigns").locator("option")).toHaveCount(
    3,
  );
  await button(p, "Cancel campaign").click();
  await expect(p.getByText("Cancelled", { exact: true })).toBeVisible();
  await button(p, "Duplicate campaign").click();
  await p.getByRole("link", { name: "Open Content Studio" }).click();
  await button(p, "Generate drafts").click();
  await expect(p.getByText("Saved version 1")).toBeVisible();
  const campaign = p.url().split("/").at(-1)!;
  const call = async (url: string, data: object, status = 201) => {
    const response = await p.request.post(url, { headers, data });
    expect(response.status(), await response.text()).toBe(status);
    return response.json();
  };
  const auth = await call(fbRoot + "/start", { simulated: true });
  await p.request.get(auth.url, { maxRedirects: 0 });
  const { revision: pageRevision } = await (await p.request.get(fbRoot)).json();
  await call(fbRoot, {
    action: "select",
    page: "demo-0",
    revision: pageRevision,
  });
  const pack = await (
    await p.request.get(base + "/campaigns/" + campaign + "/studio")
  ).json();
  const slots = (name: string): number[] =>
    pack.versions[0].snapshot.items.flatMap(
      (i: { channel: string }, n: number) => (i.channel === name ? [n] : []),
    );
  const [wp] = slots("WordPress"),
    posts = slots("Facebook");
  const demoAuth = { mode: "demo", user: "", password: "" };
  const approve = async (slot: number, extra: object) => {
    const { id } = await call(base + "/reviews/submit", {
      campaign,
      slot,
      revision: 1,
      target: null,
      ...extra,
    });
    await call(base + "/reviews", { id, version: 1, action: "approve" });
    return id as string;
  };
  const page = {
    id: "demo-0",
    name: "Harbor Wash (simulated)",
    simulated: true,
  };
  const articleId = await approve(wp!, {
    target: {
      site: "https://wordpress-staging.test",
      author: { id: 1, name: "Demo author" },
      category: null,
      tag: null,
    },
  });
  await call(base + "/reviews", {
    id: articleId,
    version: 2,
    action: "draft",
    auth: demoAuth,
  });
  const linkedId = await approve(posts[0]!, { facebook: page, article: wp });
  const plainId = await approve(posts[1]!, { facebook: page });
  const calendar = base + "/calendar";
  const agenda = async () =>
    (
      await (
        await p.request.get(calendar + "?from=2030-01-01&to=2030-02-10")
      ).json()
    ).items;
  const entryOf = async (review: string) =>
    (await agenda()).find((e: { review: string }) => e.review === review);
  await p.goto("/workspace/calendar/" + first);
  await button(p, "Month").click();
  await button(p, "Review schedule (3)").click();
  await expect(
    p.getByText("3 selected · 0 external · 3 simulated"),
  ).toBeVisible();
  await button(p, "Confirm schedule (3)").click();
  await expect(p.getByText("3 items scheduled.")).toBeVisible();
  await p.getByLabel("Go to date").fill("2030-01-16");
  await expect(p.locator(".grid-days .chip")).toHaveCount(3);
  expect((await entryOf(linkedId)).status).toBe("waiting_dependency");
  expect(
    (
      await p.request.post(base + "/reviews/facebook", {
        headers,
        data: { id: plainId, version: 2, page: "demo-0" },
      })
    ).status(),
  ).toBe(409);
  const plain = await entryOf(plainId);
  const free = "2030-01-18";
  const plainChip = p
    .locator('[data-date="' + plain.local.slice(0, 10) + '"] .chip')
    .first();
  await plainChip.dragTo(p.locator('[data-date="' + free + '"]'));
  await expect(p.locator('[data-date="' + free + '"] .chip')).toHaveCount(1);
  await p.locator('[data-date="' + free + '"] .chip').focus();
  await p.keyboard.press("Enter");
  await button(p, "One day later").focus();
  await p.keyboard.press("Enter");
  await expect(p.locator('[data-date="2030-01-19"] .chip')).toHaveCount(1);
  const details = p.getByRole("region", { name: "Delivery details" });
  await expect(details).toContainText("UTC");
  await expect(details).toContainText("2030-01-19");
  await expect(details.getByLabel(/^Date and time/)).toHaveValue(
    "2030-01-19T10:00",
  );
  const moved = await entryOf(plainId);
  const article = await entryOf(articleId);
  const linked = await entryOf(linkedId);
  const one = (e: { id: string; revision: number }) => [
    { id: e.id, revision: e.revision },
  ];
  await call(calendar, { action: "cancel", items: one(plain) }, 409);
  await call(
    calendar,
    { action: "move", items: one(moved), local: linked.local },
    409,
  );
  await call(
    calendar,
    { action: "move", items: one(moved), local: "2020-01-01T10:00" },
    400,
  );
  await call(
    root + "/" + second + "/calendar",
    { action: "cancel", items: one(moved) },
    404,
  );
  const db = new Pool({
    connectionString: process.env.MIGRATION_DATABASE_URL,
  });
  try {
    // A different assigned reviewer must confirm a time they did not approve.
    const mine = (
      await db.query("SELECT reviewer FROM reviews WHERE id=$1", [plainId])
    ).rows[0].reviewer;
    await db.query("UPDATE reviews SET reviewer=$2 WHERE id=$1", [
      plainId,
      randomUUID(),
    ]);
    await call(
      calendar,
      { action: "move", items: one(moved), local: "2030-01-20T10:00" },
      409,
    );
    const guest = randomUUID();
    await db.query(
      'INSERT INTO "user"(id,name,email,"emailVerified") VALUES($1,\'Guest\',$2,true)',
      [guest, email()],
    );
    const seat = (
      await db.query(
        "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'reviewer') RETURNING id",
        [first, guest],
      )
    ).rows[0].id;
    await db.query("UPDATE reviews SET reviewer=$2 WHERE id=$1", [
      plainId,
      seat,
    ]);
    await call(calendar, {
      action: "move",
      items: one(moved),
      local: "2030-01-20T10:00",
    });
    let held = await entryOf(plainId);
    expect(held.status).toBe("waiting_approval");
    await call(calendar, { action: "confirm_time", items: one(held) }, 409);
    await db.query("UPDATE reviews SET reviewer=$2 WHERE id=$1", [
      plainId,
      mine,
    ]);
    await call(calendar, { action: "confirm_time", items: one(held) });
    held = await entryOf(plainId);
    expect(held.status).toBe("scheduled");
    for (const [name, width] of [
      ["Month", 1440],
      ["Week", 768],
      ["List", 360],
    ] as const) {
      await p.setViewportSize({ width, height: 960 });
      await button(p, name).click();
      expect(
        await p.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await p.screenshot({
        path: evidencePath + "calendar-" + width + ".png",
        fullPage: true,
      });
      expect(
        (await new AxeBuilder({ page: p }).analyze()).violations.map(
          (v) => v.id,
        ),
      ).toEqual([]);
    }
    await p.reload();
    await p.getByLabel("Go to date").fill("2030-01-16");
    await expect(p.getByLabel(/^Select /)).toHaveCount(3);
    await p.getByLabel("Select Facebook 2030-01-20T10:00").check();
    await button(p, "Cancel selected").click();
    await button(p, "Confirm cancelling 1").click();
    await expect(p.getByText(/1 cancelled/)).toBeVisible();
    await button(p, "Pause all").click();
    await expect(p.getByText("All deliveries are paused.")).toBeVisible();
    for (const id of [article.id, linked.id])
      await db.query(
        "WITH p AS (UPDATE publications SET due_utc=now()-interval '1 second' WHERE id=$1 RETURNING id) UPDATE outbox SET next_attempt=now() FROM p WHERE publication_id=p.id",
        [id],
      );
    await p.waitForTimeout(4500);
    expect((await agenda()).length).toBeGreaterThan(0);
    const status = async (id: string) =>
      (await db.query("SELECT status FROM publications WHERE id=$1", [id]))
        .rows[0].status;
    expect(await status(article.id)).toBe("scheduled");
    await button(p, "Resume deliveries").click();
    for (const id of [article.id, linked.id])
      await expect.poll(() => status(id), { timeout: 15000 }).toBe("confirmed");
    expect(await status(held.id)).toBe("cancelled");
    const done = (await reviews()).filter((r: { id: string }) =>
      [articleId, linkedId].includes(r.id),
    );
    for (const r of done)
      expect(
        r.history.filter(
          (e: { action: string }) => e.action === "scheduled_send",
        ),
      ).toHaveLength(1);
  } finally {
    await db.end();
  }
  await p.goto("/workspace/brand/" + second);
  await expect(button(p, "Add manual source")).toBeVisible();
  expect(
    (await (await p.request.get(root + "/" + second + "/brand")).json()).facts,
  ).toEqual([]);
  await button(p, "Add manual source").click();
  await p.getByLabel("Fact value").fill("Studio portraits");
  await p.getByLabel("Source or reference").fill("Owner interview");
  await button(p, "Save manual fact").click();
  await expect(row("Offer · Studio portraits")).toContainText(
    "Owner interview",
  );
  await p.getByLabel("Plain text file").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Tone: Calm\nLocation: London"),
  });
  await button(p, "Import text").click();
  await expect(row("Brand voice · Calm")).toContainText("notes.txt");
  await expect(row("Location · London")).toBeVisible();
  await expect(p.getByText("Tampa")).toHaveCount(0);
});
test("private workspaces, invitations, tenant isolation and ownership", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(120000);
  const address = email(),
    password = randomUUID(),
    other = email(),
    otherPass = randomUUID();
  const editor = await browser.newPage({ baseURL: origin });
  await p.goto("/workspace");
  await expect(p).toHaveURL(/account/);
  await register(p, address, password);
  await expect(p.getByText("Protect your account with 2FA")).toHaveCount(0);
  const harbor = await create(p, "Harbor Wash", "Tampa");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    await db.query(
      'UPDATE "user" SET "createdAt"=now()-make_interval(days=>7) WHERE email=$1',
      [address],
    );
  } finally {
    await db.end();
  }
  await p.reload();
  await expect(p.getByText("Protect your account with 2FA")).toBeVisible();
  expect((await p.request.get(root + "/" + harbor)).status()).toBe(403);
  expect((await p.request.post(root, { headers, data: {} })).status()).toBe(
    403,
  );
  await p.setViewportSize({ width: 360, height: 900 });
  const otp = await enroll(p, password);
  await expect(p.getByText("Protect your account with 2FA")).toHaveCount(0);
  await p.setViewportSize({ width: 1440, height: 900 });
  const north = await create(p, "North Studio", "London");
  await p.getByLabel("Active workspace").selectOption(harbor);
  await p.reload();
  await expect(p.getByText("Tampa")).toBeVisible();
  await expect(p.getByText("London")).toHaveCount(0);
  await p.getByText("Getting started", { exact: true }).click();
  await expect(p.getByText(/Verify your brand facts/)).toBeVisible();
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 900 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: evidencePath + "workspace-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page: p }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
  }
  expect(
    (
      await p.request.post(root, {
        headers: { origin: "https://untrusted.invalid" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  await p.goto("/workspace/settings");
  await p.getByLabel("Invite email").fill(other);
  await button(p, "Send invitation").click();
  await expect(p.getByText("Invitation sent.")).toBeVisible();
  const link = await mail(other, "Join");
  const token = link.split(".").at(-1)!;
  const post = async (page: Page, data: unknown) =>
    page.request.post(root + "/" + harbor + "/access", { headers, data });
  expect((await post(p, { action: "accept", token })).status()).toBe(403);
  await register(editor, other, otherPass);
  await editor.goto(link);
  await button(editor, "Accept invitation").click();
  await expect(editor.getByText("Tampa")).toBeVisible();
  expect(
    (await editor.request.get(root + "/" + north + "/brand")).status(),
  ).toBe(404);
  expect(
    (
      await editor.request.post(root + "/" + harbor + "/sites", {
        headers,
        data: { url: "https://harbor-wash.test/", locale: "en-US" },
      })
    ).status(),
  ).toBe(403);
  expect((await post(editor, { action: "accept", token })).status()).toBe(403);
  expect(
    (
      await editor.request.post(root + "/" + harbor + "/reviews/reconcile", {
        headers,
        data: { id: randomUUID(), version: 1, outcome: "release" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await post(editor, { action: "invite", email: email(), role: "editor" })
    ).status(),
  ).toBe(403);
  expect(await (await editor.request.get(root + "?q=North")).json()).toEqual(
    [],
  );
  expect(
    (await (await editor.request.get(root)).json()).map(
      (r: { id: string }) => r.id,
    ),
  ).toEqual([harbor]);
  for (const path of ["", "/download", "/cache", "/jobs"]) {
    const response = await editor.request.get(root + "/" + north + path);
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toMatch(/London|North Studio/);
  }
  const detail = async () => (await p.request.get(root + "/" + harbor)).json();
  const [owner, member] = (await detail()).members;
  expect(
    (await post(p, { action: "role", id: member.id, role: "owner" })).status(),
  ).toBe(400);
  for (const command of [
    { action: "remove" },
    { action: "role", role: "viewer" },
  ])
    expect((await post(p, { ...command, id: owner.id })).status()).toBe(409);
  expect(
    (await post(p, { action: "role", role: "reviewer", id: member.id })).ok(),
  ).toBeTruthy();
  expect(
    (await (await editor.request.get(root + "/" + harbor)).json()).role,
  ).toBe("reviewer");
  expect(
    (await post(p, { action: "transfer", id: member.id, password })).status(),
  ).toBe(409);
  await enroll(editor, otherPass);
  expect(
    (
      await post(p, {
        action: "transfer",
        id: member.id,
        password: randomUUID(),
      })
    ).status(),
  ).toBe(401);
  expect(
    (await post(p, { action: "transfer", id: member.id, password })).ok(),
  ).toBeTruthy();
  expect((await detail()).role).toBe("editor");
  expect(
    (await post(editor, { action: "remove", id: owner.id })).ok(),
  ).toBeTruthy();
  expect((await p.request.get(root + "/" + harbor)).status()).toBe(404);
  await button(p, "Sign out").click();
  await expect(p).toHaveURL(/account/);
  expect((await p.request.get(root)).status()).toBe(401);
  await signIn(p, address, password);
  await p.getByLabel("Authenticator code").fill(await otp.totp());
  await button(p, "Verify code").click();
  await expect(p.getByText("London")).toBeVisible();
  await editor.close();
});
test("password reset and session revocation", async ({
  page: p,
  browser,
  playwright,
}) => {
  test.setTimeout(90000);
  const address = email(),
    password = randomUUID(),
    replacement = randomUUID();
  await register(p, address, password);
  const second = await browser.newPage({ baseURL: origin });
  await second.goto("/account");
  await signIn(second, address, password);
  await expect(second.getByText("My workspaces")).toBeVisible();
  await p.goto("/workspace/settings");
  const devices = p.getByRole("list", { name: "Signed-in devices" });
  await expect(devices.getByRole("listitem")).toHaveCount(2);
  await expect(devices.getByText("This device")).toHaveCount(1);
  // One phone signs in and is signed out again on its own.
  const phone = await patient(
    () =>
      p.request.post("/v1/sessions", {
        data: {
          email: address,
          password,
          device: {
            name: "Ana's phone",
            platform: "android",
            version: "1.0.0",
          },
        },
      }),
    waiting,
  );
  expect(phone.status()).toBe(201);
  const { token } = await phone.json();
  const app = await playwright.request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { Authorization: "Bearer " + token },
  });
  expect((await app.get(root)).status()).toBe(200);
  await p.reload();
  await expect(devices.getByText("Ana's phone")).toBeVisible();
  await button(p, "Sign out Ana's phone").click();
  await expect(p.getByText("Ana's phone is signed out.")).toBeVisible();
  await expect(devices.getByRole("listitem")).toHaveCount(2);
  expect((await app.get(root)).status()).toBe(401);
  await app.dispose();
  // A long list stays short until somebody asks for it. This device leads.
  for (let i = 1; i <= 5; i++) {
    const more = await patient(
      () =>
        p.request.post("/v1/sessions", {
          data: {
            email: address,
            password,
            device: {
              name: "Tablet " + i,
              platform: "android",
              version: "1.0.0",
            },
          },
        }),
      waiting,
    );
    expect(more.status()).toBe(201);
  }
  await p.reload();
  await expect(devices.getByRole("listitem")).toHaveCount(5);
  await expect(devices.getByRole("listitem").first()).toContainText(
    "This device",
  );
  await button(p, "Show all 7 devices").click();
  await expect(devices.getByRole("listitem")).toHaveCount(7);
  await button(p, "Show fewer devices").click();
  await expect(devices.getByRole("listitem")).toHaveCount(5);
  expect((await second.request.get(root)).status()).toBe(200);
  await button(p, "Sign out other sessions").click();
  await expect(p.getByText("Other sessions revoked.")).toBeVisible();
  expect((await second.request.get(root)).status()).toBe(401);
  await second.goto("/account");
  await button(second, "Forgot password?").click();
  await second.getByLabel("Email address").fill(address);
  await button(second, "Send reset link").click();
  await second.goto(await mail(address, "Reset"));
  await expect(
    second.getByRole("heading", { name: "Choose a new password" }),
  ).toBeVisible();
  await second.getByLabel("Password", { exact: true }).fill(replacement);
  await button(second, "Save password").click();
  await expect(second.getByText(/Password updated/)).toBeVisible();
  expect((await p.request.get(root)).status()).toBe(401);
  await signIn(second, address, replacement);
  await expect(second.getByText("My workspaces")).toBeVisible();
  await second.close();
});
test("expired and canceled invitations fail closed", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(80000);
  const pass = randomUUID(),
    other = email();
  await register(p, email(), pass);
  await enroll(p, pass);
  const id = await create(p, "Studio", "London");
  const actor = await browser.newPage({ baseURL: origin });
  await register(actor, other, randomUUID());
  const api = root + "/" + id + "/access";
  const admin = new Pool({
    connectionString: process.env.MIGRATION_DATABASE_URL,
  });
  try {
    for (const action of ["cancel", "expire"]) {
      expect(
        (
          await p.request.post(api, {
            headers,
            data: { action: "invite", role: "viewer", email: other },
          })
        ).ok(),
      ).toBeTruthy();
      const token = (await mail(other, "Join")).split(".").at(-1);
      const invite = (await (await p.request.get(root + "/" + id)).json())
        .invitations[0];
      if (action === "cancel")
        expect(
          (
            await p.request.post(api, {
              headers,
              data: { action: "cancel", id: invite.id },
            })
          ).ok(),
        ).toBeTruthy();
      else
        await admin.query(
          "UPDATE invitations SET expires_at=now()-interval '1 minute' WHERE id=$1 AND workspace_id=$2",
          [invite.id, id],
        );
      expect(
        (
          await actor.request.post(api, {
            headers,
            data: { action: "accept", token },
          })
        ).status(),
      ).toBe(403);
    }
  } finally {
    await admin.end();
    await actor.close();
  }
});
test("Google button starts the redirect and cancellation preserves email sign-in", async ({
  page,
}) => {
  await page.route("**/api/auth/status", (r) =>
    r.fulfill({ json: { googleEnabled: true, user: null, challenge: false } }),
  );
  await page.route("**/api/auth/google", (r) =>
    r.fulfill({
      json: { url: "https://accounts.google.com/o/oauth2/v2/auth" },
    }),
  );
  await page.route("https://accounts.google.com/**", (r) =>
    r.fulfill({
      status: 302,
      headers: { location: origin + "/account?google=error" },
    }),
  );
  await page.goto("/account");
  await expect(button(page, "Continue with Google")).toBeVisible();
  await page.screenshot({
    path: evidencePath + "google-button-simulated.png",
    fullPage: true,
  });
  await button(page, "Continue with Google").click();
  await expect(page.getByText(/Google sign-in was canceled/)).toBeVisible();
  await expect(button(page, "Sign in")).toBeEnabled();
});
for (const width of [360, 768, 1440])
  test("sign in accessibility " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/account");
    await expect(page.getByText("Welcome back")).toBeVisible();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Email address")).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: evidencePath + "account-" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id),
    ).toEqual([]);
  });
