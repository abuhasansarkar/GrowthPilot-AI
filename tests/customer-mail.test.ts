import { expect, it } from "vitest";
import {
  choose,
  fillName,
  greet,
  inAudience,
  kinds,
  letter,
  newsEmail,
  setup,
  start,
  type Kind,
  type Letter,
  type Person,
} from "../packages/contracts/customer-mail";
import { againstRules } from "../packages/contracts/reputation";
import { trades } from "../packages/contracts/trades";
const now = Date.parse("2027-01-15T12:00:00Z");
const person = (over: Partial<Person> = {}): Person => ({
  customer: "11111111-1111-4111-8111-111111111111",
  name: "Dana Reed",
  email: "dana@example.test",
  state: "agreed",
  how: "person",
  agreed: "2026-06-01T00:00:00.000Z",
  lastJob: null,
  lastMail: null,
  ...over,
});
const text: Letter = {
  kind: "own",
  audience: "all",
  subject: "Hello {name}",
  body: "Hi {name},\n\nthe pool opens on Monday.",
  button: null,
};
it("writes only to people who agreed, once for each address", () => {
  const list = [
    person(),
    person({ email: "DANA@example.test" }),
    person({ email: "b@example.test", state: "none" }),
    person({ email: "c@example.test", state: "stopped" }),
    person({ email: "d@example.test", state: "blocked" }),
    person({ email: "e@example.test", lastMail: "2027-01-05T00:00:00.000Z" }),
    person({ email: "f@example.test", lastMail: "2027-01-01T11:00:00.000Z" }),
  ];
  const { ready, resting } = choose(list, "all", now);
  expect(ready.map((p) => p.email)).toEqual([
    "dana@example.test",
    "f@example.test",
  ]);
  expect(resting.map((p) => p.email)).toEqual(["e@example.test"]);
});
it("sorts people by their last job", () => {
  const at = (lastJob: string | null) =>
    (["all", "recent", "away"] as const).filter((a) =>
      inAudience({ lastJob }, a, now),
    );
  expect(at(null)).toEqual(["all"]);
  expect(at("2027-01-10")).toEqual(["all", "recent"]);
  expect(at("2026-07-16")).toEqual(["all", "recent"]);
  expect(at("2026-06-01")).toEqual(["all"]);
  expect(at("2026-01-15")).toEqual(["all", "away"]);
});
it("greets by first name only when it is one", () => {
  expect(greet("Dana Reed")).toBe("Dana");
  expect(greet("Łukasz Nowak")).toBe("Łukasz");
  for (const odd of ["", "ACME3 Ltd", "dana", "J. Smith", "$& Co"])
    expect(greet(odd)).toBe("there");
  expect(fillName("Hi {name}, {name}!", "Dana $&")).toBe("Hi Dana, Dana!");
});
it("starts with honest texts for every trade and month", () => {
  const services = Object.values(trades).map((t) => t.name);
  for (const kind of Object.keys(kinds) as Kind[])
    for (const service of ["", ...services])
      for (let month = 0; month < 12; month++) {
        const c = { business: "Harbor Wash", service, month };
        const { subject, body } = start(kind, c);
        if (kind === "own") {
          expect(subject).toBe("");
          continue;
        }
        const full = letter.safeParse({ ...text, kind, subject, body });
        expect(full.success, subject).toBe(true);
        // No price, no promise and nothing in return.
        expect(againstRules(body), body).toBe("");
        expect(body).not.toMatch(/\d|guarantee|always|best|cheap/i);
      }
});
it("refuses a subject that pretends and braces that stay open", () => {
  const ok = (over: object) => letter.safeParse({ ...text, ...over }).success;
  expect(ok({})).toBe(true);
  for (const subject of ["Re: your job", "FWD: hello", "fw : x", "", "a\nb"])
    expect(ok({ subject }), subject).toBe(false);
  expect(ok({ subject: "Ready for spring?" })).toBe(true);
  expect(ok({ subject: "Hello {first}" })).toBe(false);
  expect(ok({ body: "Hi {first}, this stays open." })).toBe(false);
  expect(ok({ body: "Too short" })).toBe(false);
  const button = (url: string) => ok({ button: { label: "Look", url } });
  expect(button("https://harbor.example/quote?a=1")).toBe(true);
  for (const bad of [
    "http://harbor.example",
    "javascript:alert(1)",
    "https://user:pass@harbor.example",
    "harbor.example",
  ])
    expect(button(bad), bad).toBe(false);
  const sender = { name: "Harbor", reply: "A@Example.test" };
  expect(
    setup.parse({ ...sender, address: " 1 Ocean Dr\nAustin, TX 78701 " }),
  ).toEqual({
    name: "Harbor",
    reply: "a@example.test",
    address: "1 Ocean Dr\nAustin, TX 78701",
  });
  expect(setup.safeParse({ ...sender, address: "Austin" }).success).toBe(false);
});
it("always names the sender, the address and the way to stop", () => {
  const from = {
    name: "Harbor <b>Wash</b>",
    reply: "a@example.test",
    address: "1 Ocean Dr\nAustin, TX 78701",
  };
  const mail = newsEmail(
    {
      ...text,
      body: "Hi {name},\n\n<script>alert(1)</script>\nsecond line",
      button: { label: 'Look "here"', url: "https://a.example/?x=1&y=2" },
    },
    from,
    { name: "Dana Reed", stop: "https://app.test/stop-emails#a=1&b=2" },
  );
  expect(mail.subject).toBe("Hello Dana");
  for (const part of [
    "Hi Dana,",
    "1 Ocean Dr\nAustin, TX 78701",
    "This is advertising from ",
    "Stop these emails: https://app.test/stop-emails#a=1&b=2",
    "https://a.example/?x=1&y=2",
  ])
    expect(mail.text).toContain(part);
  expect(mail.html).not.toContain("<script>");
  expect(mail.html).not.toContain("<b>Wash");
  expect(mail.html).toContain("&lt;script&gt;");
  expect(mail.html).toContain('href="https://a.example/?x=1&amp;y=2"');
  expect(mail.html).toContain(
    'href="https://app.test/stop-emails#a=1&amp;b=2"',
  );
  expect(mail.html).toContain("Austin, TX 78701");
});
