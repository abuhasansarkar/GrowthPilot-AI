import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  button,
  capture,
  create,
  email,
  headers,
  register,
  root,
  website,
} from "./helpers";
import { quarterName, quarterOf } from "../packages/contracts/quarter";
test("CMO desk • waiting people, positioning, budget by source and quarter review", async ({
  page: p,
}) => {
  test.setTimeout(150000);
  p.setDefaultTimeout(12000);
  expect(process.env.APP_ENV).toBe("local");
  await register(p, email(), randomUUID());
  const wid = await create(p, "Harbor Wash", "Tampa");
  const page = "/workspace/cmo/" + wid;
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  const tab = (name: string) =>
    p
      .getByRole("navigation", { name: "CMO desk" })
      .getByRole("link", { name, exact: true });
  try {
    // An empty business gets an honest empty page instead of zeros.
    await p.goto(page + "?view=quarter");
    await expect(
      p.getByRole("heading", { name: "Nothing to look back at yet" }),
    ).toBeVisible();
    await website(db, wid);
    const ask = (
      state: string,
      heard: string | null,
      value: number | null,
      hours: number,
    ) =>
      db.query(
        "INSERT INTO quote_requests(workspace_id,state,name,phone,service,digest,heard,value,received_at,answered_at,closed_at) VALUES($1,$2,'Sam','(555) 010-2030','Driveway cleaning',$3,$4,$5,now()-make_interval(hours=>$6),$7,$8)",
        [
          wid,
          state,
          randomUUID(),
          heard,
          value,
          hours,
          state === "new" ? null : new Date(),
          state === "won" ? new Date() : null,
        ],
      );
    await ask("won", "google", 60000, 0);
    await ask("answered", "google", null, 0);
    await ask("new", null, null, 72);
    await p.goto(page);
    const waiting = p.getByRole("listitem").filter({
      has: p.getByRole("heading", {
        name: "Answer the people who wait for a quote",
      }),
    });
    await expect(waiting).toContainText("3 days");
    await expect(
      waiting.getByRole("link", { name: "Open the work" }),
    ).toHaveAttribute("href", "/workspace/leads/" + wid);
    await expect(
      p.getByRole("region", { name: "People who asked this month" }),
    ).toContainText("$600");
    await capture(p, "../CMO/desk-requests");
    // Five answers become one sentence. A claim without proof is refused.
    await tab("Positioning").click();
    await p.getByLabel("Who do you serve?").fill("homeowners in Tampa");
    await p.getByLabel("What do they want?").fill("want a clean driveway");
    await p.getByLabel("What are you?").fill("a local cleaning team");
    await p
      .getByLabel("What would they do without you?")
      .fill("renting a machine");
    const only = p.getByLabel("What do they get only from you?");
    await only.fill("you get an award winning team");
    await p.getByLabel("Driveway cleaning", { exact: true }).check();
    await button(p, "Save positioning").click();
    await expect(p.getByRole("alert").first()).toContainText(
      "Not found in approved brand facts: award",
    );
    // The answers are still there after the refusal.
    await expect(p.getByLabel("Who do you serve?")).toHaveValue(
      "homeowners in Tampa",
    );
    await only.fill("the same two people protect the plants");
    await button(p, "Save positioning").click();
    await expect(p.getByText(/Positioning saved/)).toBeVisible();
    await expect(
      p.getByText(
        "For homeowners in Tampa who want a clean driveway, Harbor Wash is a local cleaning team. Unlike renting a machine, the same two people protect the plants.",
      ),
    ).toBeVisible();
    await capture(p, "../CMO/positioning");
    // Cost and result meet in one line.
    await tab("Budget").click();
    await p.getByLabel("Planned for Website and Google profile").fill("abc");
    await button(p, "Save budget").click();
    await expect(p.getByRole("alert").first()).toContainText(
      "Enter amounts like 120",
    );
    await p.getByLabel("Planned for Website and Google profile").fill("150");
    await p.getByLabel("Spent on Website and Google profile").fill("120.50");
    await p.getByLabel("Planned for Paid ads").fill("0");
    // An unfinished plan asks before the page changes.
    p.once("dialog", (d) => d.dismiss());
    await tab("Goals").click();
    await expect(
      p.getByLabel("Spent on Website and Google profile"),
    ).toHaveValue("120.50");
    await button(p, "Save budget").click();
    await expect(p.getByText("Budget saved.")).toBeVisible();
    await expect(p.getByText("$60.25 per request")).toBeVisible();
    await expect(p.getByText("$29.50 left")).toBeVisible();
    await capture(p, "../CMO/budget");
    await button(p, "Month after").click();
    await expect(p.getByText("Planned ahead")).toBeVisible();
    await button(p, "Start from last month’s plan").click();
    await expect(
      p.getByLabel("Planned for Website and Google profile"),
    ).toHaveValue("150");
    await button(p, "Save budget").click();
    await expect(p.getByText("Budget saved.")).toBeVisible();
    // The quarter adds it up and keeps three answers.
    await tab("Quarter").click();
    const { today } = await (
      await p.request.get(root + "/" + wid + "/strategy")
    ).json();
    await expect(
      p.getByRole("heading", { name: quarterName(quarterOf(today)) }),
    ).toContainText("so far");
    await expect(
      p.getByRole("row").filter({ hasText: "Requests won" }).first(),
    ).toContainText("1");
    await p
      .getByLabel("What will you start next?")
      .fill("Ask every customer for a review");
    await button(p, "Save review").click();
    await expect(p.getByText("Review saved.")).toBeVisible();
    await capture(p, "../CMO/quarter");
    await p.reload();
    await expect(p.getByLabel("What will you start next?")).toHaveValue(
      "Ask every customer for a review",
    );
    // A goal can count requests from every source.
    await tab("Goals").click();
    await p
      .getByRole("combobox", { name: "Result", exact: true })
      .selectOption("requests");
    await p.getByLabel("Target", { exact: true }).fill("20");
    await button(p, "Save goal").click();
    await expect(p.getByRole("article")).toContainText("of 20");
    // The desk knows about the sentence, also for a request without a browser.
    const desk = await (
      await p.request.get(root + "/" + wid + "/strategy", { headers })
    ).json();
    expect(desk.position.revision).toBe(1);
  } finally {
    await db.end();
  }
});
