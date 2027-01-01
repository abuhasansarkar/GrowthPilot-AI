import { expect, it } from "vitest";
import { newsEmail } from "../packages/contracts/customer-mail";
import { plainName, systemEmail } from "../packages/contracts/system-mail";

it("shows a code in large type and a labeled address as a button", () => {
  const html = systemEmail(
    "Your code is 012345\n\nConfirm without the code:\nhttps://app.test/verify?a=1&b=2\n\nIf you did not request this, ignore this message.",
  );
  expect(html).toMatch(/letter-spacing:6px">012345</);
  expect(html).toContain('href="https://app.test/verify?a=1&amp;b=2"');
  expect(html).toContain(">Confirm without the code</a>");
  // Also as text, because link tracking can replace the address of a button.
  expect(html).toContain("<br>https://app.test/verify?a=1&amp;b=2</p>");
  expect(html).toContain("If you did not request this");
});

it("opens an address on a line of its own", () => {
  const html = systemEmail(
    "Unsubscribe from quote emails\nhttps://app.test/emails#stop",
  );
  expect(html).toContain(
    '<a href="https://app.test/emails#stop" style="color:#0b6b5f;word-break:break-all">',
  );
});

it("never runs text of a customer as HTML", () => {
  const html = systemEmail(
    'New quote request: <img src=x onerror="alert(1)">\n\nOpen it in GrowthPilot: https://app.test/"><script>alert(1)</script>',
  );
  expect(html).not.toMatch(/<img|<script/);
});

it("keeps a web address out of an invitation", () => {
  for (const name of [
    "Win at evil.com",
    "https://evil",
    "www.evil",
    "a@evil.test",
  ])
    expect(plainName(name)).toBe("a workspace");
  for (const name of ["Harbor Wash", "St. John Roofing", "A.B. Movers, Inc."])
    expect(plainName(name)).toBe(name);
});

it("writes the name of a business once above its address", () => {
  const mail = (address: string) =>
    newsEmail(
      { subject: "Hello", body: "Hi {name}", button: null } as never,
      { name: "Harbor Wash", address } as never,
      { name: "Dana", stop: "https://app.test/stop" },
    );
  for (const address of [
    "Harbor Wash\n100 Example Street",
    "100 Example Street",
  ]) {
    expect(mail(address).text).toContain("\n\nHarbor Wash\n100 Example Street");
    expect(mail(address).text).not.toContain("Harbor Wash\nHarbor Wash");
    expect(mail(address).html).not.toContain(">Harbor Wash\n100");
  }
});
