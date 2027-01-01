import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  button,
  capture,
  create,
  email,
  origin,
  person,
  register,
} from "./helpers";
test("Google profile • connect, answer a review, check the profile, read the month", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(150000);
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
    await p.goto("/workspace/reputation/" + wid + "/google");
    await expect(
      p.getByRole("heading", { name: "Connect your Google profile" }),
    ).toBeVisible();
    await capture(p, "google-connect");
    await button(p, "Connect a demo profile").click();
    await expect(
      p.getByRole("heading", { name: "Waiting for an answer 4" }),
    ).toBeVisible();
    await expect(p.getByText("Demo data", { exact: true })).toBeVisible();

    // The draft is a start. The owner changes it before it goes out.
    await button(p, "Answer Chris P.").click();
    await p
      .getByRole("group", { name: "Start with" })
      .getByRole("button")
      .first()
      .click();
    const box = p.getByLabel("Answer to Chris P.");
    await expect(box).toHaveValue(/We are sorry, Chris/);
    await box.fill("Please delete your review");
    await expect(p.getByText("Do not ask for a change")).toBeVisible();
    await box.fill(
      "We are sorry, Chris. Next time we call before we are late.",
    );
    await capture(p, "google-answer");
    await button(p, "Save demo answer").click();
    await expect(
      p.getByText("Saved as a demo answer. Nothing was sent to Google."),
    ).toBeVisible();
    await expect(
      p.getByRole("heading", { name: "Waiting for an answer 3" }),
    ).toBeVisible();
    await expect(p.getByText("Google is checking it")).toBeVisible();
    await p.reload();
    await expect(p.getByText("Next time we call before")).toBeVisible();
    await expect(p.getByText("Add your opening hours")).toBeVisible();
    await p.getByText("points are fine").click();
    await expect(
      p.getByText("Main category: Pressure washing service"),
    ).toBeVisible();
    await capture(p, "google-profile");
    p.once("dialog", (d) => d.accept());
    await button(p, "Remove the answer to Chris P.").click();
    await expect(
      p.getByRole("heading", { name: "Waiting for an answer 4" }),
    ).toBeVisible();

    // The page for asking knows the link of the profile.
    await p.getByRole("link", { name: "Google reviews" }).first().click();
    await button(p, "Use the link of my connected profile").click();
    await expect(p.getByLabel("Google review link")).toHaveValue(
      "https://g.page/r/demo-harbor-tampa/review",
    );
    await button(p, "Save link and message").click();
    const card = p.getByRole("region", { name: "Your Google profile" });
    await expect(card).toContainText("4 reviews wait for an answer");
    await capture(p, "google-reputation");

    // The month shows what happened on the profile next to the requests.
    await db.query(
      "INSERT INTO quote_requests(workspace_id,state,name,phone,email,service,area,message,heard,digest,received_at) VALUES($1,'new','Dana Reed','5125550101',NULL,'Driveway cleaning','','','google','d',now())",
      [wid],
    );
    await p.goto("/workspace/insights/" + wid + "/sources");
    const month = p.getByRole("region", { name: "From your Google profile" });
    await expect(month).toContainText("Taps on Call");
    await expect(month).toContainText(/\d+ in [A-Z][a-z]+/);
    await capture(p, "google-month");

    // Only the owner sees it.
    await db.query(
      `INSERT INTO memberships(workspace_id,user_id,role) SELECT $1,id,'editor' FROM "user" WHERE email=$2`,
      [wid, address],
    );
    const refused = await client.request.get(
      "/v1/workspaces/" + wid + "/google",
    );
    expect(refused.status()).toBe(403);
    expect(problems).toEqual([]);
  } finally {
    await db.end();
  }
});
