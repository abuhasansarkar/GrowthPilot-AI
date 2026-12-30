import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  button,
  capture,
  create,
  email,
  headers,
  person,
  publishedPosts,
  register,
  root,
  siteEvent,
  website,
} from "./helpers";
import { day } from "../packages/contracts/planner";
test("agency growth • ad costs, ad preview, client report, sharing and portfolio", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(170000);
  p.setDefaultTimeout(12000);
  expect(process.env.APP_ENV).toBe("local");
  await register(p, email(), randomUUID());
  const quiet = await create(p, "Quiet Client", "Paris");
  const wid = await create(p, "Harbor Studio", "London");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const { campaign } = await website(db, wid);
    const links = await publishedPosts(db, wid, campaign);
    await siteEvent(db, wid, "click", "v1", links[0]!, 30);
    await siteEvent(db, wid, "click", "v1", links[1]!, 29);
    await siteEvent(db, wid, "form_success", "v1", links[1]!, 28);
    await siteEvent(db, wid, "form_success", "v2", null, 27);
    const today = new Date().toISOString().slice(0, 10);
    // Costs: a wrong file changes nothing, a right one is previewed first.
    await p.goto("/workspace/insights/" + wid);
    await p.getByRole("link", { name: "Ad costs", exact: true }).click();
    const upload = async (cost: string, currency = "USD") => {
      await p.getByLabel("CSV file").setInputFiles({
        name: "report.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "Campaign report\nDay,Campaign,Currency code,Cost,Impr.,Clicks\n" +
            [day(today, -1), "Spring", currency, cost, "900", "20"].join(",") +
            "\nTotal,,," +
            cost,
        ),
      });
      await p.getByLabel("Campaign here").first().selectOption(campaign);
      await button(p, "Check file").click();
    };
    await upload("120.50", "EUR");
    await expect(p.getByRole("alert").first()).toContainText("Only USD costs");
    await upload("120.50");
    await expect(p.getByText(/1 new, 0 changed/)).toBeVisible();
    await button(p, "Import $120.50").click();
    await expect(p.getByText("Costs imported.")).toBeVisible();
    await upload("130");
    await expect(p.getByText(/\$120\.50 to \$130/)).toBeVisible();
    await button(p, "Import $130").click();
    const campaigns = p.getByRole("region", { name: "Campaign results" });
    await expect(campaigns).toContainText("Quote requests");
    await expect(campaigns).toContainText("$130");
    await expect(campaigns).toContainText("Too little data");
    const credit = p.getByRole("region", { name: "Channel credit" });
    await expect(credit.getByRole("row", { name: /LinkedIn/ })).toContainText(
      "0.5",
    );
    await capture(p, "../Growth/ad-costs");
    // The monthly form offers the imported amount. It never adds the two.
    await p.goto("/workspace/insights/" + wid + "/performance");
    await p.getByLabel("Report month").fill(day(today, -1).slice(0, 7));
    await button(p, "Use imported spend").click();
    await expect(p.getByLabel("Marketing spend")).toHaveValue("130.00");
    await button(p, "Save figures").click();
    await expect(p.getByText("Figures saved")).toBeVisible();
    await expect(p.getByText(/Matches marketing spend/)).toBeVisible();
    // Paid preview: unsupported claims are refused and approval needs four checks.
    await p.goto("/workspace/insights/" + wid + "/ads");
    await p.getByLabel("Name", { exact: true }).fill("Spring offices");
    const headlines = p.getByLabel(/Headlines, one per line/);
    await headlines.fill("Save 50% today\nAsk for a quote\nTalk to us");
    await p
      .getByLabel(/Descriptions, one per line/)
      .fill("Tell us what you need.\nWe answer your questions.");
    await p.getByLabel("Daily budget in USD").fill("20");
    await button(p, "Save preview").click();
    await expect(p.getByRole("alert").first()).toContainText("50%");
    await headlines.fill("Office cleaning\nAsk for a quote\nTalk to us");
    await button(p, "Save preview").click();
    await expect(p.getByText("Needs approval")).toBeVisible();
    await button(p, "Approve preview").click();
    await expect(p.getByText("Needs approval")).toBeVisible();
    for (const box of await p.getByRole("checkbox").all()) await box.check();
    await button(p, "Approve preview").click();
    await expect(p.getByText("Approved", { exact: true })).toBeVisible();
    const download = p.waitForEvent("download");
    await button(p, "Export").click();
    expect((await download).suggestedFilename()).toBe("ad-preview.json");
    await capture(p, "../Growth/ad-preview");
    // A report is a draft, then published, then shared until it is turned off.
    await p.goto("/workspace/client-reports/" + wid);
    await p.getByLabel("Name on the report").fill("North Agency");
    await button(p, "Save brand").click();
    await expect(p.getByText("Brand saved. New reports use it.")).toBeVisible();
    await p.getByLabel("Title", { exact: true }).fill("Monthly results");
    await p.getByLabel("What should the client know?").fill("A quiet start.");
    await button(p, "Create draft").click();
    const report = p.getByRole("article");
    await expect(report).toContainText("Monthly results");
    await expect(report).toContainText("Prepared by North Agency");
    await expect(report).not.toContainText("$130");
    p.once("dialog", (d) => d.accept());
    await button(p, "Publish").click();
    await expect(p.getByText("Published to this workspace")).toBeVisible();
    await button(p, "Create link").click();
    const link = await p
      .getByLabel("Report link", { exact: true })
      .inputValue();
    expect(new URL(link).search).toBe("");
    await capture(p, "../Growth/client-report");
    const guest = await browser.newContext();
    const g = await guest.newPage();
    await g.goto(link);
    await expect(g.getByRole("article")).toContainText("A quiet start.");
    await expect(g.locator("body")).not.toContainText(/spend|margin/i);
    await capture(g, "../Growth/shared-report");
    await button(p, "Turn off").click();
    await expect(p.getByText("Link turned off.")).toBeVisible();
    await g.reload();
    await expect(g.getByRole("alert").first()).toContainText("expired or was");
    await guest.close();
    // The portfolio lists both clients and an unrelated agency sees neither.
    await p.getByRole("link", { name: "Portfolio", exact: true }).click();
    await expect(
      p.getByRole("heading", { name: "Quiet Client" }),
    ).toBeVisible();
    await expect(
      p.getByRole("heading", { name: "Harbor Studio" }),
    ).toBeVisible();
    await capture(p, "../Growth/portfolio");
    const { page: rival } = await person(browser);
    for (const path of [
      "/economics?from=" + today + "&to=" + today,
      "/ads",
      "/client-reports",
      "/strategy",
      "/tasks",
    ])
      for (const id of [wid, quiet])
        expect((await rival.request.get(root + "/" + id + path)).status()).toBe(
          404,
        );
    expect(
      (
        await rival.request.post(root + "/" + wid + "/client-reports/revoke", {
          headers,
          data: { id: randomUUID() },
        })
      ).status(),
    ).toBe(404);
    await rival.context().close();
  } finally {
    await db.end();
  }
});
