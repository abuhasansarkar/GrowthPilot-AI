import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  button,
  capture,
  create,
  email,
  headers,
  mail,
  person,
  publishedPosts,
  register,
  root,
  siteEvent,
  website,
} from "./helpers";
import { day } from "../packages/contracts/planner";
import type { Desk } from "../packages/contracts/strategy";
test("CMO desk • evidence, goal, decision, task, test and weekly brief", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(170000);
  p.setDefaultTimeout(12000);
  expect(process.env.APP_ENV).toBe("local");
  await register(p, email(), randomUUID());
  const wid = await create(p, "Harbor Studio", "London");
  const base = root + "/" + wid,
    page = "/workspace/cmo/" + wid;
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const { campaign } = await website(db, wid);
    const links = await publishedPosts(db, wid, campaign);
    for (let i = 0; i < 32; i++)
      await siteEvent(db, wid, "click", "v" + i, links[i % 2]!, 30);
    const read = async (): Promise<Desk> =>
      (await p.request.get(base + "/strategy")).json();
    const sale = (data: object) =>
      p.request.post(base + "/sales", { headers, data });
    const { today } = await read();
    const customer = randomUUID();
    await sale({
      action: "create",
      id: customer,
      segment: "B2B",
      name: "Aspen",
      decision: "Buyer",
      email: null,
      due: day(today, -1),
      blocked: false,
    });
    await sale({
      action: "open",
      customer,
      ref: "A1",
      title: "Launch",
      day: day(today, -40),
      value: 900000,
      currency: "USD",
      campaign: null,
    });
    // The navigation leads here and the desk starts from recorded facts.
    await p.goto("/workspace");
    await p.getByRole("link", { name: "CMO desk", exact: true }).click();
    await expect(p).toHaveURL(new RegExp(page));
    const advice = p.getByRole("listitem").filter({
      has: p.getByRole("heading", {
        name: "Find out why visits do not become leads",
      }),
    });
    await expect(advice).toContainText("32");
    await expect(advice).toContainText("Creative approval needed.");
    await expect(p.getByText("$9,000")).toBeVisible();
    await capture(p, "../CMO/desk");
    // The keyboard alone opens and closes the form without losing its place.
    const accept = advice.getByRole("button", { name: "Accept" });
    await accept.focus();
    await p.keyboard.press("Enter");
    await expect(
      advice.getByRole("combobox", { name: "Who does it?" }),
    ).toBeFocused();
    await button(advice as never, "Cancel").focus();
    await p.keyboard.press("Space");
    await expect(accept).toBeFocused();
    await expect(accept).toHaveAccessibleDescription(
      "Find out why visits do not become leads",
    );
    // An unfinished form asks before the view changes.
    await button(advice as never, "Accept").click();
    await advice.getByLabel("Note").fill("Test on a phone");
    p.once("dialog", (d) => d.dismiss());
    await p.getByRole("link", { name: "Goals", exact: true }).click();
    await expect(advice.getByLabel("Note")).toHaveValue("Test on a phone");
    await advice.getByLabel("Finish by").fill(day(today, 2));
    await button(advice as never, "Save decision").click();
    await expect(p.getByRole("status").first()).toContainText("Accepted");
    await expect(advice).toHaveCount(0);
    // Goals show the recorded value and refuse a duplicate.
    await p.getByRole("link", { name: "Goals", exact: true }).click();
    for (let i = 0; i < 2; i++) {
      await p
        .getByRole("combobox", { name: "Result", exact: true })
        .selectOption("visits");
      await p.getByLabel("Target", { exact: true }).fill("50");
      await p.getByLabel("Starts").fill(day(today, -2));
      await button(p, "Save goal").click();
      if (i)
        await expect(p.getByRole("alert").first()).toContainText(
          "already covers",
        );
      else await expect(p.getByText("Goal saved.")).toBeVisible();
    }
    await expect(p.getByRole("article")).toContainText("32 of 50");
    await capture(p, "../CMO/goals");
    p.once("dialog", (d) => d.accept());
    await p.getByRole("link", { name: "Audiences", exact: true }).click();
    await p.getByLabel("Name", { exact: true }).fill("Office managers");
    await p.getByLabel("Who are they?").fill("Run small offices");
    await p
      .getByLabel("What problem do they want to solve?")
      .fill("No time to compare suppliers");
    await button(p, "Save profile").click();
    await expect(
      p.getByRole("heading", { name: "Office managers" }),
    ).toBeVisible();
    await expect(
      p.getByRole("heading", { name: "B2B playbook" }),
    ).toBeVisible();
    await capture(p, "../CMO/audiences");
    // A test starts today or later and keeps its lead rate hidden.
    await p.getByRole("link", { name: "Tests", exact: true }).click();
    await expect(p.getByRole("heading", { name: "Plan a test" })).toBeVisible();
    await expect(p.getByText("Profile saved.")).toHaveCount(0);
    await p.getByLabel("Name", { exact: true }).fill("Question or tip");
    await p
      .getByLabel("What do you expect, and why?")
      .fill("A question brings more replies");
    await button(p, "Save test").click();
    await expect(p.getByText("Test planned.")).toBeVisible();
    await expect(p.getByRole("cell", { name: "Hidden" })).toHaveCount(2);
    await capture(p, "../CMO/tests");
    // The decision keeps its evidence and a rating counts toward the gate.
    await p.getByRole("link", { name: "Decisions", exact: true }).click();
    await expect(p.getByText("In progress")).toBeVisible();
    await expect(button(p, "Record result")).toHaveCount(0);
    await p.getByText("Rate this recommendation").click();
    for (const name of ["Specific", "Factual", "Useful"])
      await p.getByRole("combobox", { name, exact: true }).selectOption("5");
    await button(p, "Save rating").click();
    await expect(p.getByText(/1 of 20 ratings/)).toBeVisible();
    const [decision] = (await read()).decisions;
    await db.query("UPDATE decisions SET review_on=$2 WHERE id=$1", [
      decision!.id,
      today,
    ]);
    await p.reload();
    await p.getByLabel("What did you learn?").fill("The form was broken");
    await button(p, "Record result").click();
    await expect(p.getByText("Worked", { exact: true }).last()).toBeVisible();
    await capture(p, "../CMO/decisions");
    await p.getByRole("link", { name: "This week", exact: true }).click();
    await p
      .getByRole("combobox", { name: "Day", exact: true })
      .selectOption("Friday");
    await button(p, "Turn on").click();
    await expect(p.getByText(/The next brief is ready on Fri/)).toBeVisible();
    await button(p, "Turn off").click();
    await expect(button(p, "Turn on")).toBeVisible();
    // The due worker job runs in the background and leaves one notice.
    await button(p, "Turn on").click();
    await expect(button(p, "Turn off")).toBeVisible();
    await db.query(
      "UPDATE automation_queue SET next_at=now() WHERE workspace_id=$1 AND kind='briefing'",
      [wid],
    );
    await expect
      .poll(async () => (await read()).history.length, { timeout: 30000 })
      .toBe(1);
    // An editor joins, sees one assigned task and is kept out of the desk.
    const { page: q, address } = await person(browser);
    await p.request.post(base + "/access", {
      headers,
      data: { action: "invite", email: address, role: "editor" },
    });
    await q.goto(await mail(address, "Join"));
    await button(q, "Accept invitation").click();
    await expect(
      q.getByRole("heading", { name: "Harbor Studio", exact: true }),
    ).toBeVisible();
    await expect(q.getByRole("link", { name: "CMO desk" })).toHaveCount(0);
    await q.goto(page);
    await expect(q.getByText(/You do not have access/)).toBeVisible();
    await p.goto("/workspace/tasks/" + wid);
    await p.getByLabel("What needs to happen?").fill("Rewrite the headline");
    await p.getByLabel("Assigned to").selectOption(address);
    await button(p, "Assign task").click();
    await expect(p.getByText("Rewrite the headline")).toBeVisible();
    await capture(p, "../CMO/tasks");
    await q.goto("/workspace/tasks/" + wid);
    await expect(q.getByText("Rewrite the headline")).toBeVisible();
    await expect(q.getByText(/Find out why visits/)).toHaveCount(0);
    await expect(button(q, "Assign task")).toHaveCount(0);
    await button(q, "Done: Rewrite the headline").click();
    await expect(q.getByText("Task finished.")).toBeVisible();
    await p.reload();
    await expect(p.getByText("Finished · 1")).toBeVisible();
    await q.context().close();
  } finally {
    await db.end();
  }
});
