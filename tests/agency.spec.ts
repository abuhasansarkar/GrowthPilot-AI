import { test, expect, type Browser, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { day, type Brief } from "../packages/contracts/planner";
import { compile } from "../packages/providers/planner";
import {
  button,
  create,
  email,
  enroll,
  headers,
  mail,
  origin,
  register,
  root,
} from "./helpers";
async function capture(p: Page, name: string) {
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 940 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await p.screenshot({
      path: "docs/evidence/P09/" + name + "-" + width + ".png",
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
async function person(browser: Browser) {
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
test("editor proposes, client requests changes and approves, owner pauses the batch", async ({
  page: owner,
  browser,
}) => {
  test.setTimeout(170000);
  owner.setDefaultTimeout(10000);
  expect(process.env.APP_ENV).toBe("local");
  expect(origin).toBe("http://127.0.0.1:3000");
  const password = randomUUID();
  await register(owner, email(), password);
  await enroll(owner, password);
  const wid = await create(owner, "Harbor Wash", "Tampa");
  const other = await create(owner, "North Studio", "London");
  const base = root + "/" + wid;
  const editor = await person(browser),
    client = await person(browser),
    stranger = await person(browser);
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  const one = async (sql: string, values: unknown[] = []) =>
    (await db.query(sql, values)).rows[0];
  const post = async (p: Page, path: string, data: object, status = 201) => {
    const response = await p.request.post(path, { headers, data });
    expect(response.status(), await response.text()).toBe(status);
    return response.json();
  };
  try {
    for (const [who, role] of [
      [editor, "editor"],
      [client, "reviewer"],
    ] as const) {
      await post(owner, base + "/access", {
        action: "invite",
        email: who.address,
        role,
      });
      const link = await mail(who.address, "Join");
      const token = link.split(".").at(-1);
      if (role === "reviewer") {
        // A forwarded link is useless to a different verified account.
        await post(
          stranger.page,
          base + "/access",
          { action: "accept", token },
          403,
        );
        await stranger.page.goto(link);
        await button(stranger.page, "Accept invitation").click();
        await expect(
          stranger.page.locator("main").getByRole("alert"),
        ).toBeVisible();
      }
      await who.page.goto(link);
      await button(who.page, "Accept invitation").click();
      await expect(
        who.page.getByRole("heading", { name: "Harbor Wash", exact: true }),
      ).toBeVisible();
    }
    // Known website and plan. Scanning and planning have their own test.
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
      Facebook: 8,
      Instagram: 0,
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
    const facebook = "/v1/facebook/" + wid;
    const auth = await post(owner, facebook + "/start", { simulated: true });
    await owner.request.get(auth.url, { maxRedirects: 0 });
    const { revision } = await (await owner.request.get(facebook)).json();
    await post(owner, facebook, { action: "select", page: "demo-0", revision });

    await owner.goto("/workspace/automation/" + wid);
    await owner
      .getByLabel("Editors send items to")
      .selectOption({ label: client.address });
    await expect(owner.getByText("Default reviewer saved.")).toBeVisible();

    // The editor proposes.
    const e = editor.page;
    await e.goto("/workspace/studio/" + wid + "/" + campaign);
    await button(e, "Generate drafts").click();
    await expect(e.getByText("Saved version 1")).toBeVisible();
    await e.getByRole("link", { name: "Send for review" }).click();
    await e.getByLabel("Selected item").selectOption("0");
    await button(e, "Submit selected").click();
    await expect(e.getByText(/Facebook \/ v1 \/ in_review/)).toBeVisible();

    // The client sees only the assigned client and item.
    const c = client.page;
    await c.goto("/workspace");
    await expect(
      c.getByLabel("Active workspace").locator("option"),
    ).toHaveCount(1);
    await expect(c.getByText("New: Review requested")).toBeVisible();
    await expect(c.getByRole("link", { name: "Automation" })).toHaveCount(0);
    await c.getByRole("link", { name: "Client portal" }).click();
    const item = c.getByRole("region", { name: "Item for review" });
    await expect(item).toContainText("Harbor Wash (simulated)");
    await expect(item).toContainText("https://harbor-wash.test/quote");
    const portal = async () => (await c.request.get(base + "/portal")).json();
    const first = await portal();
    expect(first.items).toHaveLength(1);
    expect(JSON.stringify(first)).not.toMatch(/cost|credits|tokens|@example/);
    for (const path of ["/automation", "/campaigns"])
      expect((await c.request.get(base + path)).status()).toBe(403);
    for (const path of ["/portal", "/notices", "/reviews"])
      expect((await c.request.get(root + "/" + other + path)).status()).toBe(
        404,
      );
    expect((await e.request.get(base + "/portal")).status()).toBe(403);
    await post(
      c,
      base + "/automation",
      { action: "reviewer", reviewer: null },
      403,
    );
    await c.getByLabel("Your comment").fill("Please mention gate access.");
    await button(c, "Add comment").click();
    await expect(c.getByText("Comment added.")).toBeVisible();
    await expect(
      item.getByRole("button", { name: "Approve", exact: true }),
    ).toBeDisabled();
    await capture(c, "portal");
    await button(c, "Request changes").click();
    await expect(c.getByText("Changes requested.")).toBeVisible();

    // The editor is told, revises and resubmits. The same client is asked.
    await e.goto("/workspace");
    await expect(e.getByText("New: Changes requested")).toBeVisible();
    await button(e, "Mark all read").click();
    await expect(e.getByText("Notices (0 new)")).toBeVisible();
    await e.goto("/workspace/studio/" + wid + "/" + campaign);
    await e
      .getByLabel("Draft text")
      .fill("Tell us about gate access before booking.");
    await expect(e.getByText("Saved version 2")).toBeVisible();
    await e.getByRole("link", { name: "Send for review" }).click();
    await e.getByLabel("Selected item").selectOption("0");
    await button(e, "Submit selected").click();
    await expect(e.getByText(/Facebook \/ v2 \/ in_review/)).toBeVisible();
    // An old tab still shows version 1, which was replaced.
    await post(
      c,
      base + "/reviews",
      { id: first.items[0].id, version: 1, action: "approve" },
      409,
    );

    // The owner authorizes this exact version before the client decides.
    const automation = async () =>
      (await owner.request.get(base + "/automation")).json();
    const [candidate] = (await automation()).candidates;
    await post(
      owner,
      base + "/automation",
      {
        action: "batch",
        name: "Wrong",
        items: [{ id: candidate.id, hash: "different" }],
      },
      409,
    );
    await owner.reload();
    await owner.getByRole("checkbox").first().check();
    await owner.getByLabel("Batch name").fill("First posts");
    await button(owner, "Authorize 1 selected").click();
    await expect(owner.getByText("Batch authorized.")).toBeVisible();
    await owner.waitForTimeout(3000);
    expect((await automation()).batches[0].items[0].status).toBeNull();

    // Client email arrives immediately when quiet hours are off.
    await c.reload();
    await c.getByText("Email preferences").click();
    await c.getByLabel("Email notices").selectOption("instant");
    await c.getByLabel("Quiet hours start").fill("00:00");
    await c.getByLabel("Quiet hours end").fill("00:00");
    await button(c, "Save preferences").click();
    await expect(c.getByText("Preferences saved.")).toBeVisible();
    expect(await mail(client.address, "from Harbor Wash")).toContain(
      "/workspace/portal/" + wid,
    );
    await expect(c.getByText("Changes since version 1")).toBeVisible();
    await expect(item.locator("ins")).toContainText("gate access");
    await item.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(c.getByText("Approved.", { exact: true })).toBeVisible();
    const status = async () =>
      (await automation()).batches[0].items[0].status as string | null;
    await expect.poll(status, { timeout: 15000 }).toBe("scheduled");

    // A new time needs the client, who is signed in separately.
    const calendar = base + "/calendar";
    const { rows: planned } = await db.query(
      "SELECT id,revision FROM publications WHERE workspace_id=$1",
      [wid],
    );
    await post(owner, calendar, {
      action: "move",
      items: planned,
      local: day(brief.start, 9) + "T15:00",
    });
    expect(await status()).toBe("waiting_approval");
    await c.reload();
    await button(c, "Confirm new time").click();
    await expect(c.getByText("New time confirmed.")).toBeVisible();
    expect(await status()).toBe("scheduled");

    // Pausing the batch holds a due job. Resuming sends it once.
    await owner.reload();
    const batch = owner.getByRole("region", { name: "Batch First posts" });
    await button(owner, "Pause batch").click();
    await expect(batch).toContainText("stay held");
    await expect(batch).toContainText(day(brief.start, 9) + " 15:00");
    const stale = (await automation()).batches[0];
    await post(
      owner,
      base + "/automation",
      {
        action: "batch_state",
        id: stale.id,
        revision: stale.revision - 1,
        state: "active",
      },
      409,
    );
    await db.query(
      "WITH p AS (UPDATE publications SET due_utc=now()-interval '1 second' WHERE workspace_id=$1 RETURNING id) UPDATE outbox SET next_attempt=now() FROM p WHERE publication_id=p.id",
      [wid],
    );
    await owner.waitForTimeout(5000);
    expect(await status()).toBe("scheduled");
    await capture(owner, "automation");
    await button(owner, "Resume batch").click();
    await expect.poll(status, { timeout: 15000 }).toBe("confirmed");

    // A rule drafts the coming week for review and never schedules.
    await owner
      .getByLabel("Draft reviewer")
      .selectOption({ label: client.address });
    await owner.getByLabel("Monthly draft cap").fill("1");
    await button(owner, "Create rule").click();
    await expect(owner.getByText("Rule created.")).toBeVisible();
    await button(owner, "Create drafts now").click();
    await expect
      .poll(async () => (await automation()).rules[0].used, { timeout: 15000 })
      .toBe(1);
    const drafted = (await portal()).items.filter(
      (i: { state: string }) => i.state === "in_review",
    );
    expect(drafted).toHaveLength(1);
    expect(drafted[0].schedule).toBeNull();
    await owner.reload();
    await button(owner, "Revoke rule").click();
    await button(owner, "Confirm revoking rule").click();
    await expect(owner.getByText("Existing drafts were kept.")).toBeVisible();
    expect((await portal()).items).toHaveLength(3);

    // The client approves several items together, or none if one changed.
    const more: string[] = [];
    for (const slot of [5, 6])
      more.push(
        (
          await post(e, base + "/reviews/submit", {
            campaign,
            slot,
            revision: 2,
            target: null,
          })
        ).id,
      );
    await post(
      c,
      base + "/reviews/batch",
      {
        items: [
          { id: more[0], version: 1 },
          { id: more[1], version: 9 },
        ],
      },
      409,
    );
    const states = async () =>
      (await portal()).items
        .filter((i: { id: string }) => more.includes(i.id))
        .map((i: { state: string }) => i.state);
    expect(await states()).toEqual(["in_review", "in_review"]);
    await c.reload();
    const boxes = c.getByRole("checkbox", { name: /^Include / });
    await expect(boxes).toHaveCount(3);
    for (const box of await boxes.all()) await box.check();
    await button(c, "Approve 3 included").click();
    await expect(c.getByText("3 approved.")).toBeVisible();
    expect(await states()).toEqual(["approved", "approved"]);

    await owner.goto("/workspace");
    await expect(
      owner.getByRole("region", { name: "Clients" }).getByRole("link"),
    ).toHaveCount(4);
    await capture(owner, "clients");

    // Removal ends access at once.
    const { members } = await (await owner.request.get(base)).json();
    const seat = members.find(
      (m: { email: string }) => m.email === client.address,
    );
    await post(owner, base + "/access", { action: "remove", id: seat.id });
    for (const path of ["/portal", "/notices", "/reviews"])
      expect((await c.request.get(base + path)).status()).toBe(404);
  } finally {
    await db.end();
    for (const who of [editor, client, stranger])
      await who.page.context().close();
  }
});
