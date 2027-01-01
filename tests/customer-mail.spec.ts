import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  button,
  capture,
  create,
  email,
  inbox,
  mail,
  origin,
  register,
} from "./helpers";
test("Customer emails • sender, consent, draft, test, send and stop", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(180000);
  p.setDefaultTimeout(10000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  const problems: string[] = [];
  p.on("pageerror", (e) => problems.push(e.message));
  const own = email();
  await register(p, own, randomUUID());
  const wid = await create(p, "Harbor Wash", "Austin");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  const dana = email(),
    lee = email();
  try {
    for (const [name, address, days] of [
      ["Dana Reed", dana, 20],
      ["Lee Ortiz", lee, 500],
      ["Sam Quiet", email(), 30],
    ] as const) {
      const id = randomUUID();
      await db.query(
        "INSERT INTO sales_customers(id,workspace_id,segment,name,decision,email) VALUES($1,$2,'B2C',$3,'',$4)",
        [id, wid, name, address],
      );
      await db.query(
        "INSERT INTO sales_deals(workspace_id,customer,ref,title,value,history) VALUES($1,$2,$3,'Driveway',25000,$4)",
        [
          wid,
          id,
          name.slice(0, 3).toUpperCase() + "-1",
          JSON.stringify([
            {
              stage: "Ordered",
              day: new Date(Date.now() - days * 86400000)
                .toISOString()
                .slice(0, 10),
              reason: null,
            },
          ]),
        ],
      );
    }
    await p.goto("/workspace/customer-mail/" + wid);
    await expect(
      p.getByRole("heading", { name: "Who the emails come from" }),
    ).toBeVisible();
    // Without an address nothing is saved.
    await p.getByLabel("Answers go to").fill("owner@example.test");
    await button(p, "Save the sender").click();
    await expect(
      p.getByText("Write the full address, with city and ZIP."),
    ).toBeVisible();
    await expect(p.getByLabel("Postal address")).toBeFocused();
    await capture(p, "mail-sender");
    await p.getByLabel("Postal address").fill("1 Ocean Dr\nAustin, TX 78701");
    await expect(
      p.getByText("Write the full address, with city and ZIP."),
    ).toHaveCount(0);
    await button(p, "Save the sender").click();
    await expect(p.getByText("The sender is saved.")).toBeVisible();
    await expect(p.getByText("Nobody has agreed yet.")).toBeVisible();

    for (const name of ["Dana Reed", "Lee Ortiz"]) {
      await button(p, name + " said yes").click();
      await button(p, "On the phone").click();
      await expect(p.getByText(name + " is on the list.")).toBeVisible();
    }
    await capture(p, "mail-start");

    // The seasonal start is a text that the owner changes.
    await p.getByRole("button", { name: /^Seasonal reminder/ }).click();
    await expect(button(p, "Send to 2 people")).toBeVisible();
    await p.getByLabel("Who gets it").selectOption("away");
    await expect(button(p, "Send to 1 person")).toBeVisible();
    await p.getByLabel("Who gets it").selectOption("all");
    await p.getByLabel("Subject").fill("Re: your driveway");
    await button(p, "Save draft").click();
    await expect(p.getByText("Write one line of up to")).toBeVisible();
    await p.getByLabel("Subject").fill("Is your driveway ready, {name}?");
    await p.getByLabel("Add a button").check();
    await p.getByLabel("Text of the button").fill("Ask for a quote");
    await p.getByLabel("Opens").fill("harbor-wash.test/quote");
    await button(p, "Save draft").click();
    await expect(p.getByText("Write a full address")).toBeVisible();
    await p.getByLabel("Opens").fill("https://harbor-wash.test/quote");
    const preview = p.getByRole("region", { name: "Preview" });
    await expect(preview).toContainText("Is your driveway ready, Dana?");
    await expect(preview).toContainText("Austin, TX 78701");
    await capture(p, "mail-editor");
    await button(p, "Save draft").click();
    await expect(p.getByText("Draft saved.")).toBeVisible();

    await button(p, "Send me a test").click();
    await expect(
      p.getByText("A test is on its way to your own address."),
    ).toBeVisible();
    await mail(own, "Test: Is your driveway ready");

    p.once("dialog", (d) => d.accept());
    await button(p, "Send to 2 people").click();
    await expect(p.getByText("The email goes out now.")).toBeVisible();
    await expect
      .poll(
        async () =>
          (
            await db.query(
              "SELECT state FROM news_letters WHERE workspace_id=$1",
              [wid],
            )
          ).rows[0]?.state,
        { timeout: 45000 },
      )
      .toBe("sent");
    await p.reload();
    await expect(p.getByText("2 people got it.")).toBeVisible();
    await capture(p, "mail-sent");

    const stop = await mail(dana, "Is your driveway ready, Dana?");
    expect(stop).toContain("/stop-emails#kind=news");
    const { messages } = await (
      await fetch(inbox + "search?query=" + encodeURIComponent("to:" + dana))
    ).json();
    const letter = await (
      await fetch(inbox + "message/" + messages[0].ID)
    ).json();
    expect(letter.From.Name).toBe("Harbor Wash");
    const guest = await browser.newContext({ reducedMotion: "reduce" });
    const view = await guest.newPage();
    await view.setViewportSize({ width: 700, height: 720 });
    await view.setContent(letter.HTML);
    await view.screenshot({
      path: ".local/engine-shots/mail-letter.png",
      fullPage: true,
    });
    await view.goto(stop);
    await expect(
      view.getByText("You will get no more messages from this business."),
    ).toBeVisible();
    await button(view, "Stop these emails").click();
    await expect(
      view.getByRole("heading", { name: "You are off the list" }),
    ).toBeVisible();
    await guest.close();
    await p.reload();
    await expect(p.getByText("Stopped your emails")).toBeVisible();
    expect(problems).toEqual([]);
  } finally {
    await db.end();
  }
});
