import {
  inboxView,
  inboxReceipt,
} from "../packages/contracts/automation-responses";
import {
  automationView,
  portalView,
} from "../packages/contracts/automation-responses";
import { preset } from "../packages/contracts/journeys";
import { automationArchive } from "../packages/contracts/automation-archive";
import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { day } from "../packages/contracts/planner";
import { when } from "../packages/ui/lib/when";
import {
  button,
  capture,
  person,
  website,
  create,
  email,
  enroll,
  headers,
  mail,
  origin,
  register,
  root,
} from "./helpers";
test("editor proposes, client requests changes and approves, owner pauses the batch", async ({
  page: owner,
  browser,
}) => {
  test.setTimeout(170000);
  owner.setDefaultTimeout(10000);
  expect(process.env.APP_ENV).toBe("local");
  if (process.env.COMPOSE_PROJECT_NAME === "gpengineqa") {
    expect(process.env.APP_URL).toBe("http://127.0.0.1:3100");
    expect(process.env.API_URL).toBe("http://127.0.0.1:4106");
  } else expect(origin).toBe("http://127.0.0.1:3000");
  const password = randomUUID();
  await register(owner, email(), password);
  await enroll(owner, password);
  const wid = await create(owner, "Harbor Wash", "Tampa");
  const other = await create(owner, "North Studio", "London");
  const base = root + "/" + wid;
  // Keep each verified session, but release unused dashboards while the other users register.
  const editor = await person(browser);
  await editor.page.close();
  const client = await person(browser);
  await client.page.close();
  const stranger = await person(browser);
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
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
        // The forwarded invitation is the stranger's last interaction.
        await stranger.page.close();
      }
      who.page = await who.page.context().newPage();
      await who.page.goto(link);
      await button(who.page, "Accept invitation").click();
      await expect(
        who.page.getByRole("heading", { name: "Harbor Wash", exact: true }),
      ).toBeVisible();
    }
    const { campaign, brief } = await website(db, wid);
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
    await expect(
      e.getByRole("button", { name: /Facebook, version 1 In review/ }),
    ).toBeVisible();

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
    const first = portalView.parse(await portal());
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
    for (const account of [e, c])
      for (const action of ["rule_conditions", "rule_check"]) {
        await post(
          account,
          base + "/automation",
          {
            action,
            id: randomUUID(),
            revision: 1,
            conditions: {
              reviewLimit: 3,
              waitForChanges: true,
              respectPause: true,
            },
          },
          403,
        );
      }
    const pilotPath = base + "/client-pilot";
    const firstPilot = await (await owner.request.get(pilotPath)).json();
    const trial = {
      action: "save",
      revision: 0,
      checks: firstPilot.pilot.checks,
      people: firstPilot.pilot.people,
      blocker: "Test workspace only",
    };
    await post(owner, pilotPath, trial);
    expect(
      (
        await (
          await owner.request.get(root + "/" + other + "/client-pilot")
        ).json()
      ).revision,
    ).toBe(0);
    for (const account of [e, c]) {
      expect(
        (
          await account.request.get(base + "/billing/automation-export")
        ).status(),
      ).toBe(403);
      expect((await account.request.get(base + "/sales")).status()).toBe(403);
      await post(account, base + "/sales", {}, 403);
      await post(account, base + "/sales/preview", [], 403);
      expect(
        (
          await account.request.get(
            base + "/sales/monthly?month=2026-01&segment=B2C",
          )
        ).status(),
      ).toBe(403);
      expect((await account.request.get(base + "/journeys")).status()).toBe(
        403,
      );
      await post(account, base + "/journeys", { action: "retry" }, 403);
      const outcomesPath = base + "/outcomes";
      expect(
        (
          await account.request.get(outcomesPath + "?segment=B2B&month=2026-01")
        ).status(),
      ).toBe(403);
      await post(account, outcomesPath, {}, 403);
      expect((await account.request.get(pilotPath)).status()).toBe(403);
      await post(account, pilotPath, trial, 403);
    }
    const journeys = base + "/journeys";
    const jt = await (await owner.request.get(journeys)).json();
    const teammate = jt.team.find(
      (m: { label: string }) => m.label === editor.address,
    );
    expect(teammate).toBeTruthy();
    expect((await c.request.get(journeys + "/mine")).status()).toBe(403);
    const flowId = randomUUID(),
      cust = randomUUID();
    await post(owner, base + "/sales", {
      action: "create",
      segment: "B2B",
      id: cust,
      name: "Confidential example",
      decision: "Buyer",
      email: null,
      due: null,
      blocked: false,
    });
    await post(owner, base + "/sales", {
      action: "open",
      customer: cust,
      ref: "INTERNAL",
      title: "Private",
      value: 12000,
      currency: "USD",
      day: "2026-01-01",
      campaign: null,
    });
    await post(owner, journeys, {
      action: "save",
      id: flowId,
      revision: 0,
      design: { ...preset("lead", teammate.id), approval: false },
    });
    await post(owner, journeys, { action: "enable", id: flowId, revision: 1 });
    const mine = async () => (await e.request.get(journeys + "/mine")).json();
    await expect
      .poll(async () => (await mine()).length, { timeout: 16000 })
      .toBe(1);
    const todo = (await mine())[0];
    expect(Object.keys(todo).sort()).toEqual([
      "due",
      "id",
      "revision",
      "task",
      "trigger",
    ]);
    expect(JSON.stringify(todo)).not.toMatch(
      /Confidential example|INTERNAL|Private/,
    );
    await post(
      owner,
      journeys + "/mine",
      { id: todo.id, revision: todo.revision },
      409,
    );
    await post(e, journeys + "/mine", { id: todo.id, revision: todo.revision });
    expect(await mine()).toEqual([]);

    const inboxPath = base + "/inbox";
    const demo = {
      action: "receive",
      event: randomUUID(),
      conversation: randomUUID(),
      channel: "instagram",
      sender: "Demo",
      body: "What is your price?",
    };
    expect((await c.request.get(inboxPath)).status()).toBe(403);
    await post(c, inboxPath, demo, 403);
    await post(e, inboxPath, demo, 403);
    const thread = inboxReceipt.parse(await post(owner, inboxPath, demo));
    const before = await (await e.request.get(inboxPath)).json();
    expect(before.threads).toHaveLength(0);
    await post(owner, inboxPath, {
      action: "assign",
      id: thread.id,
      revision: 1,
      seat: before.me,
    });
    const assigned = inboxView.parse(
      await (await e.request.get(inboxPath)).json(),
    );
    expect(assigned.threads[0]!.id).toBe(thread.id);
    await post(e, inboxPath, {
      action: "draft",
      id: thread.id,
      revision: 2,
      body: "A proposed reply.",
    });
    await post(
      e,
      inboxPath,
      { action: "simulate", id: thread.id, revision: 3 },
      403,
    );
    await post(
      owner,
      inboxPath,
      { action: "simulate", id: thread.id, revision: 2 },
      409,
    );
    await post(owner, inboxPath, {
      action: "assign",
      id: thread.id,
      revision: 3,
      seat: null,
    });
    expect(
      (await (await e.request.get(inboxPath)).json()).threads,
    ).toHaveLength(0);
    for (const account of [e, c]) {
      expect(
        (await account.request.get(base + "/weekly-reports")).status(),
      ).toBe(403);
      await post(
        account,
        base + "/weekly-reports",
        { revision: 0, active: true, weekday: 2, clock: "10:00" },
        403,
      );
      expect((await account.request.get(base + "/crm")).status()).toBe(403);
      await post(account, base + "/crm", { action: "test", revision: 0 }, 403);
      expect((await account.request.get(base + "/followups")).status()).toBe(
        403,
      );
      await post(
        account,
        base + "/followups",
        { action: "pause", revision: 1, paused: true },
        403,
      );
    }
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
    await expect(
      e.getByRole("button", { name: /Facebook, version 2 In review/ }),
    ).toBeVisible();
    // The remaining editor requests only use the signed-in context.
    await e.goto("about:blank");
    // An old tab still shows version 1, which was replaced.
    await post(
      c,
      base + "/reviews",
      { id: first.items[0]!.id, version: 1, action: "approve" },
      409,
    );

    // The owner authorizes this exact version before the client decides.
    const automation = async () => {
      const data = await (await owner.request.get(base + "/automation")).json();
      automationView.parse(data);
      return data;
    };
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
    // The approval queue and the portal name the same status.
    for (const page of ["reviews", "portal"]) {
      await c.goto("/workspace/" + page + "/" + wid);
      await expect(
        c.getByRole("button", { name: /version 2 Scheduled/ }),
      ).toBeVisible();
    }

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
    await expect(batch).toContainText(when(day(brief.start, 9) + "T15:00"));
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
    const snapshot = automationArchive.parse(
      await (
        await owner.request.get(base + "/billing/automation-export")
      ).json(),
    );
    expect(snapshot.rules).toHaveLength(1);
    expect(snapshot.workspace_id).toBe(wid);
    expect(JSON.stringify(snapshot)).not.toContain(trial.blocker);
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
