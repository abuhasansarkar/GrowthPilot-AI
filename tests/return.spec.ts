import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  button,
  create,
  email,
  origin,
  register,
  root,
  signIn,
} from "./helpers";
test("a link from an email opens after the sign-in, and a lost sign-in keeps the text", async ({
  page: p,
}) => {
  test.setTimeout(120000);
  const address = email(),
    password = randomUUID();
  await register(p, address, password);
  const wid = await create(p, "Harbor Wash", "Tampa"),
    ideas = "/workspace/ideas/" + wid;
  await p.context().clearCookies();
  await p.goto(ideas);
  await expect(p).toHaveURL(origin + "/account?next=" + ideas);
  await expect(
    p.getByText("Sign in to open the page you asked for."),
  ).toBeVisible();
  await signIn(p, address, password);
  await expect(p).toHaveURL(origin + ideas);

  // The session ends while somebody writes.
  await button(p, "Add idea").first().click();
  const title = p.getByLabel("Idea", { exact: true });
  await title.fill("Written for a long time");
  await p.context().clearCookies();
  // The page reads by itself when somebody comes back to the tab.
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const notice = p.getByText("You have been signed out.", { exact: true });
  await expect(notice).toBeVisible();
  await expect(title).toHaveValue("Written for a long time");
  await p
    .locator("form")
    .getByRole("button", { name: /save|add/i })
    .click();
  await expect(p.locator("main p[role=alert]")).toContainText(
    "You have been signed out, so this was not saved",
  );
  await expect(title).toHaveValue("Written for a long time");

  // After the sign-in in another tab the text is saved here.
  const other = await p.context().newPage();
  await other.goto("/account");
  await signIn(other, address, password);
  await expect(other).toHaveURL(origin + "/workspace");
  await other.close();
  await p
    .locator("form")
    .getByRole("button", { name: /save|add/i })
    .click();
  await expect(p.getByText("Written for a long time")).toBeVisible();
  await expect(notice).toHaveCount(0);

  // Nobody has typed here, so the page leads to the sign-in at once.
  await p.goto("/workspace/tasks/" + wid);
  await expect(p.getByRole("heading", { level: 1 })).toBeVisible();
  await p.context().clearCookies();
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(p).toHaveURL(origin + "/account?next=/workspace/tasks/" + wid);

  // Another website cannot use the sign-in to send people away.
  await p.goto("/account?next=https://invalid.test/workspace");
  await signIn(p, address, password);
  await expect(p).toHaveURL(origin + "/workspace");
});
test("the tab counts who waits, and the owner finds a request again", async ({
  page: p,
}) => {
  test.setTimeout(120000);
  await register(p, email(), randomUUID());
  const wid = await create(p, "Harbor Roofing", "Austin"),
    path = root + "/" + wid + "/leads";
  const { form } = await (await p.request.get(path)).json();
  await p.request.post(path, {
    headers: { origin },
    data: {
      action: "form",
      revision: form.revision,
      active: true,
      setup: form.setup,
    },
  });
  for (const [name, number] of [
    ["Grace Holt", "(813) 555-0120"],
    ["Sam Rivers", "(813) 555-0121"],
  ]) {
    const added = await p.request.post(path, {
      headers: { origin },
      data: {
        action: "add",
        name,
        phone: number,
        email: null,
        service: "Roof repair",
        area: "",
        message: "",
        heard: null,
        day: new Date().toISOString().slice(0, 10),
      },
    });
    expect(added.status(), await added.text()).toBe(201);
  }
  await p.goto("/workspace/leads/" + wid);
  await p.getByRole("button", { name: /^Answered/ }).click();
  await expect(p.getByText("Grace Holt")).toBeVisible();
  const search = p.getByRole("searchbox", { name: "Search requests" });
  await search.fill("555-0121");
  await expect(p.getByText("Sam Rivers")).toBeVisible();
  await expect(p.getByText("Grace Holt")).toHaveCount(0);
  await search.fill("nobody");
  await expect(p.getByRole("heading", { name: "No match here" })).toBeVisible();
  await search.fill("");
  await expect(p.getByText("Grace Holt")).toBeVisible();
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.getByRole("link", { name: "Download all requests (CSV)" }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("quote-requests.csv");

  // One of them waits again, and the tab says so on every page.
  const back = await (await p.request.get(path + "?state=answered")).json();
  await p.request.post(path, {
    headers: { origin },
    data: {
      action: "move",
      id: back.items[0].id,
      revision: back.items[0].revision,
      state: "new",
      value: null,
    },
  });
  await p.goto("/workspace/tasks/" + wid);
  await expect(p).toHaveTitle("(1) Tasks · GrowthPilot");
  await p.getByRole("link", { name: "Ideas", exact: true }).click();
  await expect(p).toHaveTitle("(1) Ideas · GrowthPilot");
});
