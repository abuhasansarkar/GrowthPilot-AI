import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { sign } from "../packages/providers/events";
import { day } from "../packages/contracts/planner";
import { when } from "../packages/ui/lib/when";
import {
  button,
  capture,
  create,
  email,
  enroll,
  headers,
  mail,
  origin,
  person,
  register,
  root,
  website,
} from "./helpers";
test("tracked link, one lead per event, search totals and stale access", async ({
  page: p,
  browser,
  playwright,
}) => {
  test.setTimeout(170000);
  p.setDefaultTimeout(10000);
  expect(process.env.APP_ENV).toBe("local");
  const password = randomUUID();
  await register(p, email(), password);
  await enroll(p, password);
  const wid = await create(p, "Harbor Wash", "Tampa");
  const other = await create(p, "North Studio", "London");
  const base = root + "/" + wid,
    insights = base + "/insights";
  const viewer = await person(browser);
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  const outside = await playwright.request.newContext({ baseURL: origin });
  const post = async (path: string, data: object, status = 201) => {
    const response = await p.request.post(path, { headers, data });
    expect(response.status(), await response.text()).toBe(status);
    return response.json();
  };
  const today = new Date().toISOString().slice(0, 10);
  const data = async (extra = "") =>
    (
      await p.request.get(
        insights + "?from=" + day(today, -6) + "&to=" + day(today, 1) + extra,
      )
    ).json();
  try {
    const { campaign } = await website(db, wid);
    const facebook = "/v1/facebook/" + wid;
    const auth = await post(facebook + "/start", { simulated: true });
    await p.request.get(auth.url, { maxRedirects: 0 });
    const { revision } = await (await p.request.get(facebook)).json();
    await post(facebook, { action: "select", page: "demo-0", revision });
    await post(base + "/campaigns/" + campaign + "/studio", {
      revision: 0,
      campaignRevision: 1,
    });
    // The reviewer approves the exact address that is later sent.
    const { id } = await post(base + "/reviews/submit", {
      campaign,
      slot: 0,
      revision: 1,
      target: null,
      facebook: {
        id: "demo-0",
        name: "Harbor Wash (simulated)",
        simulated: true,
      },
    });
    const review = async () =>
      (await (await p.request.get(base + "/reviews")).json()).rows[0];
    const cta = (await review()).snapshot.item.cta;
    expect(cta).toMatch(
      /quote\?utm_source=facebook&utm_medium=social&utm_campaign=gp-[a-f0-9]{8}&utm_content=[a-f0-9]{16}$/,
    );
    await p.goto("/workspace/portal/" + wid);
    await expect(p.getByText(cta)).toBeVisible();
    await button(p, "Approve").click();
    await expect(p.getByText("Approved.", { exact: true })).toBeVisible();
    await post(base + "/reviews/facebook", {
      id,
      version: (await review()).version,
      page: "demo-0",
    });

    // The queue tells a delivered post from one that is only approved.
    await p.goto("/workspace/reviews/" + wid);
    await expect(
      p.getByRole("button", { name: /Facebook, version 1 Published/ }),
    ).toBeVisible();

    const sent = await review();
    await button(p, "Check simulated receipt").click();
    await expect(p.getByText(/Simulation checked/).first()).toBeVisible();
    expect((await review()).delivery.receipt.remoteId).toBe(
      sent.delivery.receipt.remoteId,
    );
    await post(
      base + "/reviews/facebook/verify",
      { id, version: sent.version },
      409,
    );
    // Nothing is connected yet, so nothing is shown as zero.
    await p.goto("/workspace");
    await p.getByLabel("Active workspace").selectOption(wid);
    await expect(
      p.getByRole("heading", { name: "Harbor Wash", exact: true }),
    ).toBeVisible();
    await p.getByRole("link", { name: "Insights", exact: true }).click();
    const search = p.getByRole("region", { name: "Google Search" });
    await expect(search).toContainText("not connected");
    await expect(search).toContainText("Unavailable");
    await expect(p.getByRole("region", { name: "Next action" })).toContainText(
      "Connect Search Console",
    );

    // Open the tracked link, submit once and replay the event.
    await p.getByRole("link", { name: "Open in demo website" }).click();
    await button(p, "Allow").click();
    await expect(p.getByText("Opened from a tracked link.")).toBeVisible();
    await p.getByLabel("What do you need?").fill("Two driveways");
    await button(p, "Send quote request").click();
    await expect(p.getByText(/One lead was sent/)).toBeVisible();
    await button(p, "Send the same event again").click();
    await expect(
      p.getByText("Same event ignored. Still one lead."),
    ).toBeVisible();
    let d = await data();
    expect(d.site.current).toMatchObject({
      visits: 1,
      leads: 1,
      attributed: 1,
    });
    expect(d.links[0]).toMatchObject({ visits: 1, leads: 1 });
    expect(d.links[0].week).toMatchObject({ leads: 1, complete: false });
    expect(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM conversion_events WHERE workspace_id=$1 AND type='form_success'",
          [wid],
        )
      ).rows[0].n,
    ).toBe(1);

    // A declined choice and a visit without parameters stay unattributed.
    await p.goto("/workspace/insights/" + wid + "/demo" + new URL(cta).search);
    await button(p, "Decline").click();
    await p.getByLabel("What do you need?").fill("Patio");
    await button(p, "Send quote request").click();
    await expect(p.getByText(/One lead was sent/)).toBeVisible();
    await p.goto("/workspace/insights/" + wid + "/demo");
    await button(p, "Allow").click();
    await p.getByLabel("What do you need?").fill("Roof");
    await button(p, "Send quote request").click();
    await expect(p.getByText(/One lead was sent/)).toBeVisible();
    d = await data();
    expect(d.site.current).toMatchObject({
      visits: 2,
      unknownVisits: 1,
      leads: 3,
      attributed: 1,
    });
    expect((await data("&channel=WordPress")).site.current.leads).toBe(0);
    expect((await data("&campaign=" + campaign)).site.current.leads).toBe(1);

    // Search Console, simulated.
    await p.goto("/workspace/insights/" + wid);
    await button(p, "Connect simulated search").click();
    await button(p, "https://harbor-wash.test/").click();
    await expect
      .poll(async () => (await data()).search.connection?.importing, {
        timeout: 45000,
      })
      .toBe(false);
    const through = (await data()).search.connection.through;
    await p.getByLabel("From", { exact: true }).fill(day(through, -4));
    await p.getByLabel("To", { exact: true }).fill(through);
    await expect(search).toContainText("5.0%");
    await expect(search).toContainText("Before: 100");
    await expect(search).toContainText("Simulated data.");
    await expect(search).toContainText("Keyword opportunities · Simulated");
    await expect(search).toContainText("Final data through " + when(through));
    await p.getByLabel("To", { exact: true }).fill(day(today, 1));
    await expect(p.getByText("No consent: 1")).toBeVisible();
    await expect(
      p.getByText("No tracked visit in the last seven days: 1"),
    ).toBeVisible();
    await expect(
      p.getByText("Website events are measured since"),
    ).toBeVisible();
    // Labels must not break inside a word.
    await p.setViewportSize({ width: 360, height: 940 });
    for (const name of ["Impressions", "Assisted"])
      expect(
        await p
          .locator("dt")
          .filter({ hasText: name })
          .evaluate((e) => {
            const range = document.createRange();
            range.selectNodeContents(e);
            return range.getClientRects().length;
          }),
      ).toBe(1);
    await capture(p, "insights");
    const file = p.waitForEvent("download");
    await p.getByRole("link", { name: "Download CSV" }).click();
    const saved = await file;
    expect(saved.suggestedFilename()).toMatch(/^insights-.*\.csv$/);
    const text = await readFile((await saved.path())!, "utf8");
    expect(text).toContain("page,,https://harbor-wash.test/driveways");
    expect(text).toContain("unattributed,,No consent");

    // Real signed calls from a server without a session.
    await button(p, "Show form link and key").click();
    const { key, form } = await post(insights + "/key", { replace: false });
    await expect(p.getByText(key)).toBeVisible();
    // Form tools of website builders send their fields in either format.
    const tool = async (data: object, type: "form" | "data") =>
      outside.post(new URL(form).pathname, { [type]: data });
    for (const type of ["form", "data"] as const) {
      const fields = { name: "Ana", via: type };
      const first = await tool(fields, type);
      expect(first.status()).toBe(200);
      expect((await first.json()).status).not.toBe("duplicate");
      expect(await (await tool(fields, type)).json()).toEqual({
        status: "duplicate",
      });
    }
    expect((await outside.post("/v1/forms/" + wid + "/wrong")).status()).toBe(
      404,
    );
    const event = JSON.stringify({
      type: "form_success",
      id: "server-" + randomUUID(),
      at: new Date().toISOString(),
      consent: false,
    });
    const call = async (body: string, signature: string, w = wid) =>
      (
        await outside.post("/v1/events/" + w, {
          headers: {
            "Content-Type": "application/json",
            "X-GrowthPilot-Signature": signature,
          },
          data: Buffer.from(body),
        })
      ).status();
    expect(await call(event, "")).toBe(401);
    expect(await call(event, sign("wrong", event))).toBe(401);
    expect(await call(event, sign(key, event), other)).toBe(401);
    expect(await call(event + " ", sign(key, event))).toBe(401);
    expect(await call(event, sign(key, event, Date.now() - 600000))).toBe(401);
    const personal = event.replace("{", '{"email":"a@example.test",');
    expect(await call(personal, sign(key, personal))).toBe(400);
    expect(await call(event, sign(key, event))).toBe(200);
    expect(await call(event, sign(key, event))).toBe(200);
    const changed = event.replace("false", "true");
    expect(await call(changed, sign(key, changed))).toBe(409);
    // Three from the page, one signed event and two from the form tool.
    expect((await data()).site.current.leads).toBe(6);
    await button(p, "Replace key").click();
    await button(p, "Confirm new key").click();
    await expect(p.getByText(/old key no longer works/)).toBeVisible();
    expect(await call(event, sign(key, event))).toBe(401);
    expect((await tool({ name: "Late" }, "form")).status()).toBe(404);

    // A viewer reads the report only. Other workspaces stay closed.
    await post(base + "/access", {
      action: "invite",
      email: viewer.address,
      role: "viewer",
    });
    const v = viewer.page;
    await v.goto(await mail(viewer.address, "Join"));
    await button(v, "Accept invitation").click();
    await v.getByRole("link", { name: "Insights", exact: true }).click();
    await expect(
      v.getByRole("region", { name: "Quote requests" }),
    ).toContainText("Leads");
    await expect(v.getByRole("region", { name: "Data sources" })).toHaveCount(
      0,
    );
    const range = "?from=" + today + "&to=" + today;
    for (const [path, status] of [
      ["/v1/google-search/" + wid, 403],
      [root + "/" + other + "/insights" + range, 404],
      [insights + "?from=2030-01-02&to=2030-01-01", 400],
    ] as const)
      expect((await v.request.get(path)).status()).toBe(status);
    for (const path of ["/key", "/demo"])
      expect(
        (
          await v.request.post(insights + path, {
            headers,
            data:
              path === "/key"
                ? { replace: false }
                : { ...JSON.parse(event), id: "viewer-" + randomUUID() },
          })
        ).status(),
      ).toBe(403);
    await db.query(
      "UPDATE memberships SET role='reviewer' WHERE workspace_id=$1 AND role='viewer'",
      [wid],
    );
    expect((await v.request.get(insights + range)).status()).toBe(403);

    // Revoked access keeps the numbers and says they are stale.
    await db.query(
      "UPDATE search_connections SET status='revoked',reason='Search Console access expired or was revoked. Reconnect.',revision=revision+1 WHERE workspace_id=$1",
      [wid],
    );
    await p.reload();
    await expect(search.getByRole("alert")).toContainText("Stale.");
    await expect(search).toContainText("saved data through " + when(through));
    await expect(search).toContainText("5.0%");
    await expect(search).toContainText(
      "Refresh Search Console before choosing a keyword.",
    );
    await capture(p, "insights-stale");
    await button(p, "Reconnect simulated search").click();
    await button(p, "https://harbor-wash.test/").click();
    await expect(button(p, "Disconnect search")).toBeVisible();
    await button(p, "Disconnect search").click();
    await expect(search.getByRole("alert")).toContainText("disconnected");
  } finally {
    await db.end();
    await outside.dispose();
    await viewer.page.context().close();
  }
});
