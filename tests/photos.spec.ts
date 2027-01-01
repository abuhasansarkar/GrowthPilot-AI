import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import sharp from "sharp";
import {
  button,
  capture,
  create,
  email,
  evidencePath,
  origin,
  register,
  website,
} from "./helpers";
test("Photo to post • two photos become a draft for each channel", async ({
  page: p,
}) => {
  test.setTimeout(150000);
  p.setDefaultTimeout(10000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  const problems: string[] = [];
  p.on("pageerror", (e) => problems.push(e.message));
  await register(p, email(), randomUUID());
  const wid = await create(p, "Harbor Wash", "Austin");
  await p.getByRole("link", { name: "Photo to post", exact: true }).click();
  await expect(
    p.getByRole("heading", { name: "Confirm your service first" }),
  ).toBeVisible();
  await capture(p, "photo-empty");
  const db = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    await website(db, wid);
    // The page for requests is approved by the owner in Brand Hub.
    await db.query(
      "INSERT INTO brand_facts(workspace_id,page_id,field,value,original,state) SELECT workspace_id,page_id,'cta','/quote','/quote','approved' FROM brand_facts WHERE workspace_id=$1",
      [wid],
    );
  } finally {
    await db.end();
  }
  await p.reload();
  await expect(p.getByLabel("Your trade")).toHaveValue("exterior");
  await expect(p.getByLabel("Title", { exact: true })).toHaveValue(
    /Driveway cleaning/,
  );
  // An idea for the season goes to the list of ideas, apart from the post.
  await button(p, "Save idea").click();
  await expect(p.getByText("Saved in Ideas")).toBeVisible();
  const text = p.locator("textarea");
  const first = await text.inputValue();
  await p
    .getByRole("group", { name: "Text ideas" })
    .getByRole("button")
    .nth(1)
    .click();
  await expect(text).not.toHaveValue(first);
  await p.getByLabel("Your trade").selectOption("roofing");
  await expect(
    p.getByRole("group", { name: "Text ideas" }).getByRole("button").first(),
  ).toHaveAttribute("aria-pressed", "true");
  await p.getByLabel("Your trade").selectOption("exterior");

  await p.getByLabel(/^Describe the photo/).fill("A clean driveway");
  await p.getByLabel(/These are my own photos/).check();
  await button(p, "Make the posts").click();
  await expect(p.getByText("Add the photo of the finished job.")).toBeVisible();
  const before = p.getByLabel("Photo before", { exact: false }),
    after = p.getByLabel(/^Photo after/);
  await before.setInputFiles({
    name: "notes.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("not a picture"),
  });
  await expect(p.getByText("This photo could not be opened")).toBeVisible();
  // Two drawn driveways stand in for the photos of a phone.
  const drive = (stone: string, stains: string) =>
    sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1800"><rect width="2400" height="1800" fill="#9db98a"/><rect width="2400" height="620" fill="#b9d2e4"/><rect x="760" y="240" width="880" height="420" fill="#b5694d"/><path d="M1000 660h400l520 1140H480z" fill="${stone}"/><g fill="${stains}"><circle cx="1120" cy="1100" r="120"/><circle cx="1400" cy="1450" r="190"/><circle cx="860" cy="1560" r="150"/></g></svg>`,
      ),
    )
      .jpeg()
      .toBuffer();
  const file = async (stone: string, stains: string) => ({
    name: "job.jpg",
    mimeType: "image/jpeg",
    buffer: await drive(stone, stains),
  });
  await before.setInputFiles(await file("#77736c", "#4c4842"));
  await expect(p.getByAltText("Photo before")).toBeVisible();
  await after.setInputFiles(await file("#d9d4c9", "#d9d4c9"));
  await expect(p.getByAltText("Photo after")).toBeVisible();
  const preview = p.getByRole("region", { name: "Preview" });
  await expect(preview.getByText("Before", { exact: true })).toBeVisible();
  await expect(preview.getByText("Google Business")).toBeVisible();
  await p.getByRole("checkbox", { name: "Instagram" }).check();
  await expect(
    p.getByText("Uses 3 credits, one for each channel."),
  ).toBeVisible();
  await capture(p, "photo-post");
  // A price is refused, and nothing that was typed is lost.
  await text.fill("Only 99 dollars for a clean driveway.");
  await button(p, "Make the posts").click();
  await expect(p.getByText(/^Remove unverified claims/)).toBeVisible();
  await expect(p.getByAltText("Photo after")).toBeVisible();
  await p
    .getByRole("group", { name: "Text ideas" })
    .getByRole("button")
    .first()
    .click();
  await button(p, "Make the posts").click();
  await p.waitForURL(/\/workspace\/studio\//);
  const id = p.url().split("/").at(-1)!;
  await expect(p.getByRole("img", { name: "A clean driveway" })).toBeVisible();
  await capture(p, "photo-studio");
  const sql = new Pool({
    connectionString: process.env.MIGRATION_DATABASE_URL,
  });
  try {
    const { rows } = await sql.query(
      "SELECT v.snapshot,a.image FROM studio_versions v JOIN studio_assets a USING (workspace_id,campaign_id) WHERE v.campaign_id=$1",
      [id],
    );
    expect(rows).toHaveLength(1);
    expect(
      rows[0].snapshot.items.map((i: { channel: string }) => i.channel),
    ).toEqual(["Facebook", "Instagram", "Google Business"]);
    await sharp(rows[0].image).toFile(evidencePath + "photo-joined.png");
  } finally {
    await sql.end();
  }
  expect(problems).toEqual([]);
});
