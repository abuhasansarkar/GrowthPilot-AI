import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  button,
  capture,
  create,
  email,
  fixturePost,
  mail,
  openReviews,
  origin,
  person,
  publishedPosts,
  register,
  siteEvent,
  website,
} from "./helpers";
test("Agency • second approver, weekly client email and its stop link", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(180000);
  p.setDefaultTimeout(10000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  const problems: string[] = [];
  p.on("pageerror", (e) => problems.push(e.message));
  await register(p, email(), randomUUID());
  const wid = await create(p, "Harbor Wash", "Austin");
  const { page: client, address } = await person(browser);
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    const { campaign } = await website(db, wid);
    const links = await publishedPosts(db, wid, campaign);
    const seat = (
      await db.query(
        `INSERT INTO memberships(workspace_id,user_id,role) SELECT $1,id,'reviewer' FROM "user" WHERE email=$2 RETURNING id`,
        [wid, address],
      )
    ).rows[0].id;
    const owner = (
      await db.query(
        "SELECT id FROM memberships WHERE workspace_id=$1 AND role='owner'",
        [wid],
      )
    ).rows[0].id;
    await siteEvent(db, wid, "click", "v1", links[0]!, 50);
    await siteEvent(db, wid, "form_success", "v1", links[0]!, 49);
    await db.query(
      "UPDATE conversion_events SET received_at=occurred_at WHERE workspace_id=$1",
      [wid],
    );
    const [post] = await openReviews(
      db,
      wid,
      campaign,
      owner,
      [{ ...fixturePost("Facebook", 0), title: "Spring driveways" }],
      2,
    );
    await db.query("UPDATE reviews SET history=$2 WHERE id=$1", [
      post,
      JSON.stringify([
        {
          id: randomUUID(),
          actor: (
            await db.query("SELECT user_id FROM memberships WHERE id=$1", [
              owner,
            ])
          ).rows[0].user_id,
          at: new Date(Date.now() - 3 * 86400000).toISOString(),
          action: "submitted",
          parent: null,
          text: "",
        },
      ]),
    ]);

    // The rules for posts that nobody decides about.
    await p.goto("/workspace/automation/" + wid);
    const care = p.locator("section").filter({
      has: p.getByRole("heading", { name: "When nobody decides" }),
    });
    await expect(care.getByRole("button", { name: "Save" })).toBeDisabled();
    await care.getByLabel("Second approver").selectOption({ label: address });
    await care.getByLabel("Takes over after").selectOption("2");
    await expect(
      care.getByText("Hand over later than the reminder."),
    ).toBeVisible();
    await expect(care.getByRole("button", { name: "Save" })).toBeDisabled();
    await care.getByLabel("Remind the reviewer after").selectOption("1");
    await capture(p, "care-rules");
    await care.getByRole("button", { name: "Save" }).click();
    // The worker looks at once. Three days without a decision hand the post over.
    await expect
      .poll(
        async () =>
          (await db.query("SELECT reviewer FROM reviews WHERE id=$1", [post]))
            .rows[0].reviewer,
        { timeout: 30000 },
      )
      .toBe(seat);
    await p.goto("/workspace/reviews/" + wid);
    await expect(
      p.getByText("Waiting for " + address + " to decide."),
    ).toBeVisible();
    await p.getByText("Activity history").click();
    await expect(p.getByText("Given to another reviewer")).toBeVisible();
    await client.goto("/workspace/portal/" + wid);
    await expect(client.getByText("Spring driveways").first()).toBeVisible();
    // The owner takes it back by hand.
    const seats = p.getByLabel("Somebody else should decide");
    await seats.selectOption({ index: 1 });
    await expect(p.getByText(/^Given to .*@example\.test\.$/)).toBeVisible();
    await expect(button(p, "Approve selected")).toBeVisible();

    // A report that reaches the client without an account.
    await p.goto("/workspace/client-reports/" + wid);
    const weekly = p.getByRole("region", { name: "Every week by email" });
    await weekly.getByLabel("Who gets it").fill("nobody");
    await weekly.getByRole("button", { name: "Add" }).click();
    await expect(weekly.getByText("Enter a full email address.")).toBeVisible();
    const reader = email();
    await weekly.getByLabel("Who gets it").fill(reader);
    await weekly.getByLabel("Who gets it").press("Enter");
    await expect(weekly.getByText("No email yet")).toBeVisible();
    await weekly.getByLabel("A line above the numbers").fill("A good week.");
    await weekly
      .getByLabel("These people know that they will get this report")
      .check();
    await weekly.getByRole("button", { name: "Turn on" }).click();
    await expect(weekly.getByText("The weekly report is on.")).toBeVisible();
    await expect(
      weekly.getByText(/^The next report goes out Mon/),
    ).toBeVisible();
    await capture(p, "care-weekly");
    p.once("dialog", (d) => d.accept());
    await weekly.getByRole("button", { name: "Send now" }).click();
    await expect(
      weekly.getByText("The report goes out within a minute."),
    ).toBeVisible();
    const link = await expect
      .poll(() => mail(reader, "marketing report").catch(() => ""), {
        timeout: 45000,
      })
      .not.toBe("")
      .then(() => mail(reader, "marketing report"));
    const guest = await browser.newContext({ reducedMotion: "reduce" });
    const g = await guest.newPage();
    await g.goto(link);
    await expect(
      g.getByRole("heading", { name: "Weekly report" }),
    ).toBeVisible();
    await expect(g.getByText("A good week.")).toBeVisible();
    const inbox = await (
      await g.request.get(
        "http://127.0.0.1:58025/api/v1/search?query=" +
          encodeURIComponent("to:" + reader),
      )
    ).json();
    const message = await (
      await g.request.get(
        "http://127.0.0.1:58025/api/v1/message/" + inbox.messages[0].ID,
      )
    ).json();
    const letter = await guest.newPage();
    await letter.setViewportSize({ width: 700, height: 700 });
    await letter.setContent(message.HTML);
    await letter.screenshot({
      path: ".local/engine-shots/care-letter.png",
      fullPage: true,
    });
    const stop = message.Text.match(/http\S+\/stop-emails#\S+/)[0];
    await g.goto(stop);
    await expect(
      g.getByRole("heading", { name: "Stop these emails?" }),
    ).toBeVisible();
    await capture(g, "care-stop");
    await button(g, "Stop these emails").click();
    await expect(
      g.getByRole("heading", { name: "You are off the list" }),
    ).toBeVisible();
    await p.reload();
    await expect(
      weekly.getByText("Stopped by the person: " + reader),
    ).toBeVisible();
    await guest.close();
  } finally {
    await db.end();
  }
  expect(problems).toEqual([]);
});
