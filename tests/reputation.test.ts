import { describe, expect, it } from "vitest";
import {
  againstRules,
  fill,
  firstMessage,
  message,
  remindable,
  reviewLink,
  same,
  type Person,
} from "../packages/contracts/reputation";
describe("the review link", () => {
  it.each([
    "https://g.page/r/CQabc123/review",
    "https://search.google.com/local/writereview?placeid=ChIJ123",
    "https://maps.app.goo.gl/AbC123",
  ])("accepts %s", (v) => expect(reviewLink.parse(v)).toBe(v));
  it.each([
    "",
    "g.page/r/CQabc/review",
    "http://g.page/r/CQabc/review",
    "https://g.page",
    "https://g.page.evil.test/r/review",
    "https://evil.test/?https://g.page/r/x",
    "https://me@g.page/r/x",
    "https://g.page:8443/r/x",
    "javascript:alert(1)//g.page",
  ])("refuses %s", (v) => expect(reviewLink.safeParse(v).success).toBe(false));
});
describe("the message", () => {
  it("starts with a text that follows the rules", () => {
    expect(againstRules(firstMessage)).toBe("");
    expect(message.parse(firstMessage)).toBe(firstMessage);
  });
  it.each([
    "Get 10% off your next visit for a review {link}",
    "Leave a review and win a prize {link}",
    "Review us for a $20 gift card {link}",
    "Please give us 5 stars {link}",
    "We would love a five-star review {link}",
    "Please leave a positive review {link}",
    "If you were happy with us, review us {link}",
    "Unhappy? Call us first. Otherwise: {link}",
    "⭐⭐⭐⭐⭐ {link}",
  ])("refuses what Google forbids: %s", (v) => {
    expect(againstRules(v)).not.toBe("");
    expect(message.safeParse(v).success).toBe(false);
  });
  it.each([
    "Hi {name}, how was the work on your roof? Tell others here: {link}",
    "Thanks for the great day! Your honest opinion helps. {link}",
    "Your feedback helps our small team. {link}",
  ])("lets an honest question pass: %s", (v) =>
    expect(message.parse(v)).toBe(v),
  );
  it("needs the link exactly once", () => {
    expect(message.safeParse("Please review us").success).toBe(false);
    expect(message.safeParse("{link} {link}").success).toBe(false);
  });
  it("fills in names as they are written", () =>
    expect(
      fill("Hi {name} from {business}: {link}", {
        name: "Dana $& Reed",
        business: "A$1 {link}",
        link: "https://g.page/r/x",
      }),
    ).toBe("Hi Dana from A$1 https://g.page/r/x: https://g.page/r/x"));
});
it("knows one person behind two jobs", () => {
  const who = (v: Partial<Person>) => ({
    request: null,
    customer: null,
    email: null,
    phone: null,
    ...v,
  });
  expect(same(who({ customer: "a" }), who({ customer: "a" }))).toBe(true);
  expect(same(who({ email: "a@x.test" }), who({ email: "a@x.test" }))).toBe(
    true,
  );
  expect(
    same(who({ phone: "+1 (555) 010-2030" }), who({ phone: "555-010-2030" })),
  ).toBe(true);
  expect(same(who({}), who({}))).toBe(false);
  expect(same(who({ phone: "555-010-2030" }), who({ phone: null }))).toBe(
    false,
  );
});
it("allows one reminder after a week", () => {
  const now = Date.parse("2030-02-10T00:00:00Z");
  const asked = (state: "asked" | "reminded" | "refused", days: number) =>
    remindable(
      {
        ask: {
          id: "",
          revision: 1,
          state,
          asked: new Date(now - days * 86400000).toISOString(),
          reminded: null,
        },
      } as Person,
      now,
    );
  expect(asked("asked", 6)).toBe(false);
  expect(asked("asked", 7)).toBe(true);
  expect(asked("reminded", 30)).toBe(false);
  expect(asked("refused", 30)).toBe(false);
});
