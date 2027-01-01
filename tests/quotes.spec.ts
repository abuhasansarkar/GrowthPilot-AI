import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import { desk } from "../packages/contracts/leads";
import {
  button,
  capture,
  create,
  email,
  evidencePath,
  origin,
  register,
  root,
} from "./helpers";
test("Quote requests • form, alert, answer, won job and a form on another website", async ({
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
  const wid = await create(p, "Harbor Roofing", "Austin");
  const read = async (state = "new") =>
    desk.parse(
      await (
        await p.request.get(root + "/" + wid + "/leads?state=" + state)
      ).json(),
    );
  await p.getByRole("link", { name: "Quote requests", exact: true }).click();
  await expect(
    p.getByRole("heading", { name: "Open your quote form" }),
  ).toBeVisible();
  const services = p.getByLabel("Services to choose from");
  await services.fill("Roof repair\nroof repair");
  await button(p, "Open the form").click();
  await expect(p.getByText("Write one to twelve services")).toBeVisible();
  await expect(services).toBeFocused();
  await services.fill("Roof repair\nGutter cleaning\nSomething else");
  await p
    .getByLabel("Phone number for people in a hurry")
    .fill("(555) 010-9999");
  await capture(p, "quote-form-setup");
  await button(p, "Open the form").click();
  await expect(p.getByText("Your form is open")).toBeVisible();
  await expect(
    p.getByRole("heading", { name: "Nobody is waiting" }),
  ).toBeVisible();
  const address = await p
    .getByLabel("Address for posts and messages")
    .inputValue();
  expect(address.startsWith(origin + "/quote/")).toBe(true);
  await p.getByText("QR code for your van, cards and signs").click();
  await p.getByText("Put it on your website").click();
  const code = await p.locator("code").innerText();
  await capture(p, "quote-share");

  // A visitor on a phone, without an account.
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const v = await phone.newPage();
  v.setDefaultTimeout(10000);
  v.on("pageerror", (e) => problems.push(e.message));
  await v.goto(address);
  await expect(
    v.getByRole("heading", { name: "Ask Harbor Roofing for a quote" }),
  ).toBeVisible();
  await expect(v).toHaveTitle(/Harbor Roofing/);
  await capture(v, "quote-public");
  await v.setViewportSize({ width: 390, height: 844 });
  await button(v, "Send request").click();
  await expect(v.getByLabel("What do you need?")).toBeFocused();
  for (const text of [
    "Choose what you need.",
    "Enter your name.",
    "Enter a phone number or an email address",
  ])
    await expect(v.getByText(text)).toBeVisible();
  await v.getByLabel("What do you need?").selectOption("Gutter cleaning");
  await expect(v.getByText("Choose what you need.")).toHaveCount(0);
  await button(v, "Send request").click();
  await expect(v.getByLabel("Your name")).toBeFocused();
  await v.getByLabel("Your name").fill("Dana Reed");
  await button(v, "Send request").click();
  await expect(
    v.getByText("Enter a phone number or an email address"),
  ).toBeVisible();
  await v.getByLabel("Phone", { exact: true }).fill("12");
  await button(v, "Send request").click();
  await expect(v.getByText("Check the phone number")).toBeVisible();
  await v.getByLabel("Phone", { exact: true }).fill("(555) 010-2030");
  await v.getByLabel("ZIP code or city").fill("78701");
  await v.getByLabel("Tell us more").fill("Two floors.\nA birch drops leaves.");
  await v.getByLabel("How did you find us?").selectOption("google");
  await v.locator("input[type=file]").setInputFiles({
    name: "notes.png",
    mimeType: "image/png",
    buffer: Buffer.from("not a picture"),
  });
  await expect(v.getByText("This picture could not be opened")).toBeVisible();
  // Larger than the message may be, so the browser has to shrink it.
  const side = 2600;
  const photo = await sharp(
    Buffer.from(
      Array.from({ length: side * side * 3 }, (_, i) => (i * 7919) % 251),
    ),
    { raw: { width: side, height: side, channels: 3 } },
  )
    .jpeg({ quality: 95 })
    .toBuffer();
  expect(photo.length).toBeGreaterThan(1000000);
  await v.locator("input[type=file]").setInputFiles({
    name: "gutter.jpg",
    mimeType: "image/jpeg",
    buffer: photo,
  });
  await expect(v.getByAltText("The picture you will send")).toBeVisible();
  // Nobody answers the phone at once: a lost connection keeps what was typed.
  await phone.setOffline(true);
  await button(v, "Send request").click();
  await expect(v.getByText(/^Offline/)).toBeVisible();
  await expect(v.getByLabel("Your name")).toHaveValue("Dana Reed");
  await phone.setOffline(false);
  await button(v, "Send request").click();
  await expect(
    v.getByRole("heading", { name: "Your request is with Harbor Roofing" }),
  ).toBeFocused();
  await capture(v, "quote-sent");

  // The owner sees it without reloading by hand, after the next check.
  await p.goto("/workspace");
  await expect(
    p.getByRole("heading", { name: "Answer a quote request" }),
  ).toBeVisible();
  await expect(
    p.locator(".side-nav").getByLabel("1 waiting for an answer"),
  ).toBeVisible();
  await capture(p, "quote-home");
  await p.getByRole("link", { name: "Open quote requests" }).click();
  const card = p.getByRole("listitem").filter({ hasText: "Dana Reed" });
  await expect(card).toContainText("Gutter cleaning");
  await expect(card).toContainText("Just now");
  await expect(card).toContainText("Google search or Maps");
  await expect(
    card.getByRole("link", { name: "Call (555) 010-2030" }),
  ).toHaveAttribute("href", "tel:5550102030");
  await expect(card.getByRole("link", { name: "Text" })).toHaveAttribute(
    "href",
    /^sms:5550102030\?&body=Hi%20Dana/,
  );
  const picture = card.getByAltText("Picture from Dana Reed");
  await expect
    .poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(800);
  await capture(p, "quote-requests");
  await button(p, "Mark as answered").click();
  await expect(p.getByText("Moved to Answered.")).toBeVisible();
  await expect(card).toHaveCount(0);
  await p.getByRole("button", { name: "Undo for Dana Reed" }).click();
  await expect(p.getByText("Put back.")).toBeVisible();
  await expect(card).toBeVisible();
  // The same from the last step, with one wrong click.
  await card.getByRole("button", { name: "Not won", exact: true }).click();
  await expect(card).toHaveCount(0);
  await p.getByRole("button", { name: "Undo for Dana Reed" }).click();
  await expect(card).toBeVisible();
  await button(p, "Mark as answered").click();
  await p.getByRole("button", { name: /^Answered/ }).click();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Add to Sales CRM" }).click();
  await card.getByLabel("Who is the customer?").selectOption("B2C");
  await card.getByRole("button", { name: "Add to Sales CRM" }).click();
  await expect(p.getByText("Dana Reed is in Sales CRM.")).toBeVisible();
  await card.getByRole("button", { name: "Won", exact: true }).click();
  await card.getByLabel("What is the job worth? (USD)").fill("-3");
  await card.getByRole("button", { name: "Save as won" }).click();
  await expect(card.getByRole("alert")).toContainText("Enter an amount");
  await card.getByLabel("What is the job worth? (USD)").fill("450.50");
  await card.getByRole("button", { name: "Save as won" }).click();
  await expect(p.getByText("Won for $450.50.")).toBeVisible();
  await p.getByRole("button", { name: /^Won/ }).click();
  await expect(card).toContainText("$450.50");
  await capture(p, "quote-won");
  expect((await read("won")).items[0]).toMatchObject({
    value: 45050,
    state: "won",
  });
  await card.getByRole("link", { name: "In Sales CRM" }).click();
  await button(p, "B2C").click();
  await expect(p.getByRole("link", { name: "(555) 010-2030" })).toBeVisible();

  // Most people call, so a call goes on the same list.
  await p.goto("/workspace/leads/" + wid);
  await button(p, "Add a call or visit").click();
  const call = p.getByRole("form", { name: "Add a call or visit" });
  await call.getByRole("button", { name: "Add to Answered" }).click();
  await expect(call.getByText("Enter a name, such as Dana")).toBeVisible();
  await expect(call.getByLabel("Name")).toBeFocused();
  await call.getByLabel("Name").fill("Sam Ortiz");
  await call.getByLabel("Phone").fill("(555) 010-4040");
  await call.getByLabel("What they need").fill("Roof repair");
  await call
    .getByLabel("How they found you")
    .selectOption("Recommended by someone");
  await capture(p, "quote-call");
  await call.getByRole("button", { name: "Add to Answered" }).click();
  await expect(p.getByText("Sam Ortiz is under Answered.")).toBeVisible();
  const sam = p.getByRole("listitem").filter({ hasText: "Sam Ortiz" });
  await expect(sam).toContainText("Call or visit on");
  await expect(
    sam.getByRole("button", { name: "Back to waiting" }),
  ).toHaveCount(0);
  await sam.getByRole("button", { name: "Won", exact: true }).click();
  await sam.getByLabel("What is the job worth? (USD)").fill("1200");
  await sam.getByRole("button", { name: "Save as won" }).click();
  await expect(p.getByText("Won for $1,200.00.")).toBeVisible();

  // The month adds both up.
  await p.getByRole("link", { name: "Where customers came from" }).click();
  const totals = p.getByRole("region", { name: "Totals of the month" });
  await expect(totals).toContainText("$1,650.50");
  const row = (name: string) => p.getByRole("row", { name: new RegExp(name) });
  await expect(row("Google search or Maps")).toContainText("$450.50");
  await expect(row("Recommended by someone")).toContainText("$1,200");
  await expect(p.getByText("Ask for reviews")).toBeVisible();
  await expect(button(p, "Month after")).toBeDisabled();
  await expect(button(p, "Month before")).toBeDisabled();
  await capture(p, "sources-month");

  // Asking this customer for a review.
  await p.getByRole("link", { name: "Google reviews", exact: true }).click();
  await p.getByLabel("Google review link").fill("https://example.test/r");
  await p
    .locator("textarea[name=message]")
    .fill("Get 10% off for a review {link}");
  await expect(
    p.getByText("Google does not allow anything in return"),
  ).toBeVisible();
  await expect(button(p, "Save link and message")).toBeDisabled();
  await p
    .locator("textarea[name=message]")
    .fill("Hi {name}, how was the work of {business}? {link}");
  await button(p, "Save link and message").click();
  await expect(p.getByText("Paste the link from Google.")).toBeVisible();
  await p
    .getByLabel("Google review link")
    .fill("https://g.page/r/CQharbor/review");
  await capture(p, "reviews-setup");
  await button(p, "Save link and message").click();
  const ready = p.getByRole("region", { name: "Ready to ask" });
  const dana = p.getByRole("listitem").filter({ hasText: "Dana Reed" });
  await expect(ready).toContainText("Dana Reed");
  const sms = await dana
    .getByRole("link", { name: "Text" })
    .getAttribute("href");
  expect(decodeURIComponent(sms!)).toBe(
    "sms:5550102030?&body=Hi Dana, how was the work of Harbor Roofing? https://g.page/r/CQharbor/review",
  );
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await dana.getByRole("button", { name: "Copy message" }).click();
  expect(await p.evaluate(() => navigator.clipboard.readText())).toContain(
    "Hi Dana,",
  );
  await expect(p.getByText("Did your message to Dana go out?")).toBeVisible();
  await capture(p, "reviews-ask");
  await dana.getByRole("button", { name: "Not yet" }).click();
  await expect(ready).toContainText("Dana Reed");
  await dana.getByRole("button", { name: "Copy message" }).click();
  await dana.getByRole("button", { name: "Yes, it is sent" }).click();
  const asked = p.getByRole("region", { name: "Already asked" });
  await expect(asked).toContainText("Dana Reed");
  await expect(asked).toContainText("Reminder possible");
  await p.getByRole("button", { name: "Undo for Dana Reed" }).click();
  await expect(ready).toContainText("Dana Reed");
  // Only the card for the customer reaches the paper.
  await p.emulateMedia({ media: "print" });
  await expect(p.getByText("How was our work?")).toBeVisible();
  await expect(p.getByRole("heading", { name: "Google reviews" })).toBeHidden();
  await p.screenshot({ path: evidencePath + "reviews-card.png" });
  await p.emulateMedia({ media: "screen" });

  // The same form on the website of the business, which is another origin.
  const site = createServer((_, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end(
      "<!doctype html><title>Harbor</title><h1>Contact</h1>" +
        code +
        "<p id=after>After</p>",
    );
  });
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
  const home = "http://127.0.0.1:" + (site.address() as AddressInfo).port;
  const wanted =
    "?utm_source=facebook&utm_medium=social&utm_campaign=gp-1&utm_content=abc";
  await v.goto(home + "/contact" + wanted);
  const frame = v.frameLocator("iframe[title='Ask for a quote']");
  await expect(frame.getByLabel("Your name")).toBeVisible();
  expect(await v.locator("iframe").getAttribute("src")).toContain(
    "utm_content=abc",
  );
  // The frame takes the height of the form, so it has no scroll bar of its own.
  await expect
    .poll(() =>
      v.locator("iframe").evaluate((f: HTMLIFrameElement) => f.style.height),
    )
    .not.toBe("900px");
  await frame.getByLabel("What do you need?").selectOption("Roof repair");
  await frame.getByLabel("Your name").fill("Lee Park");
  await frame.getByLabel("Email").fill("lee@example.test");
  await frame.getByLabel("Tell us more").fill("After the storm");
  await v.waitForTimeout(2000);
  await frame.getByRole("button", { name: "Send request" }).click();
  await expect(
    frame.getByRole("heading", { name: "Your request is with Harbor Roofing" }),
  ).toBeVisible();
  await expect
    .poll(async () => (await v.locator("iframe").boundingBox())!.height)
    .toBeLessThan(500);
  expect((await read()).items[0]).toMatchObject({
    name: "Lee Park",
    post: null,
  });
  // No other page of the app may be framed.
  const page = (path: string) => p.request.get(path);
  expect((await page("/workspace")).headers()["x-frame-options"]).toBe("DENY");
  expect(
    (await page(new URL(address).pathname)).headers()["x-frame-options"],
  ).toBeUndefined();
  site.close();

  // The open screen of the owner notices new requests by itself.
  await p.goto("/workspace/leads/" + wid);
  const waiting = p.getByRole("listitem").filter({ hasText: "Lee Park" });
  await expect(waiting).toBeVisible();
  p.once("dialog", (d) => d.accept());
  await waiting.getByRole("button", { name: "Erase details" }).click();
  await expect(p.getByText("Details erased.")).toBeVisible();
  await expect(
    p.getByText("The name and contact details were erased."),
  ).toBeVisible();
  await button(p, "Edit the form").click();
  p.once("dialog", (d) => d.accept());
  await button(p, "Close the form").click();
  await expect(
    p.getByText("The form is closed. Nobody can send a request now."),
  ).toBeVisible();
  await v.goto(address);
  await expect(
    v.getByRole("heading", { name: "This form is not available" }),
  ).toBeVisible();
  await capture(v, "quote-closed");
  await phone.close();
  expect(problems).toEqual([]);
});
