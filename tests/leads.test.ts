import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "../apps/web/proxy";
import {
  ago,
  command,
  dial,
  firstSetup,
  looksLikeSpam,
  median,
  moves,
  phone,
  setup,
  states,
  submission,
  waitingFor,
} from "../packages/contracts/leads";
import { usesSession } from "../packages/contracts/replay";
const sent = {
  token: "1",
  name: "  Dana Reed ",
  email: null,
  phone: "(555) 010-2030",
  service: "Roof repair",
  area: "",
  message: "",
  heard: null,
  photo: null,
  company_site: "",
  utm: null,
};
describe("phone numbers", () => {
  it.each([
    "(555) 010-2030",
    "+1 555 010 2030",
    "555.010.2030",
    "020 7946 0018",
    "+44 20 7946 0018 ext. 12",
    "555-0102",
  ])("accepts %s as people write it", (v) =>
    expect(phone.safeParse(v).success).toBe(true),
  );
  it.each(["", "12345", "call me", "555-010-2030; DROP", "1".repeat(21)])(
    "refuses %s",
    (v) => expect(phone.safeParse(v).success).toBe(false),
  );
  it("gives the telephone app only what it understands", () => {
    expect(dial("(555) 010-2030")).toBe("5550102030");
    expect(dial("+1 555 010 2030 x12")).toBe("+15550102030,12");
  });
});
describe("a quote request", () => {
  it("needs a way to answer", () => {
    expect(submission.parse(sent)).toMatchObject({ name: "Dana Reed" });
    expect(
      submission.parse({ ...sent, phone: null, email: "Dana@Example.test" })
        .email,
    ).toBe("dana@example.test");
    const none = submission.safeParse({ ...sent, phone: null });
    expect(none.error?.issues[0]?.path).toEqual(["phone"]);
  });
  it.each([
    { name: "" },
    { name: "A\nB" },
    { name: "x".repeat(81) },
    { message: "x".repeat(2001) },
    { heard: "tv" },
    { photo: "not base64!" },
    { extra: 1 },
  ])("refuses %o", (part) =>
    expect(submission.safeParse({ ...sent, ...part }).success).toBe(false),
  );
  it("keeps line breaks in the message", () =>
    expect(submission.parse({ ...sent, message: "One\nTwo" }).message).toBe(
      "One\nTwo",
    ));
  it("recognizes programs, not people", () => {
    const v = { name: "Dana", message: "Two windows leak.", company_site: "" };
    expect(looksLikeSpam(v, 20)).toBe(false);
    expect(
      looksLikeSpam({ ...v, message: "See https://photos.test/1" }, 20),
    ).toBe(false);
    expect(looksLikeSpam({ ...v, company_site: "x" }, 20)).toBe(true);
    expect(looksLikeSpam(v, 1)).toBe(true);
    expect(looksLikeSpam({ ...v, name: "www.seo.test" }, 20)).toBe(true);
    expect(
      looksLikeSpam({ ...v, message: "http://a http://b www.c.test" }, 20),
    ).toBe(true);
  });
});
describe("the form of a business", () => {
  it("starts with the service of the workspace", () => {
    expect(setup.parse(firstSetup("Gutter cleaning")).services).toEqual([
      "Gutter cleaning",
      "Something else",
    ]);
    expect(setup.parse(firstSetup("x".repeat(140))).services[0]).toHaveLength(
      60,
    );
    expect(setup.parse(firstSetup(" ")).services).toEqual(["General question"]);
  });
  it("lists each service once", () =>
    expect(
      setup.safeParse({ ...firstSetup(), services: ["Roof", "roof"] }).success,
    ).toBe(false));
});
it("can undo every step", () => {
  for (const from of states)
    for (const to of moves[from]) {
      const back = moves[to].includes(from);
      // A job that was won or lost goes back over Answered.
      expect(back || moves[to].includes("answered"), from + " " + to).toBe(
        true,
      );
    }
});
it("gives a value only as positive cents", () => {
  const move = {
    action: "move",
    id: crypto.randomUUID(),
    revision: 1,
    state: "won",
  };
  expect(command.safeParse({ ...move, value: 45000 }).success).toBe(true);
  for (const value of [0, -5, 1.5, NaN])
    expect(command.safeParse({ ...move, value }).success).toBe(false);
});
it("describes times and the typical answer", () => {
  const now = Date.parse("2030-01-10T12:00:00Z");
  const before = (ms: number) => new Date(now - ms).toISOString();
  expect(ago(before(20000), now)).toBe("just now");
  expect(ago(before(60000), now)).toBe("1 minute");
  expect(ago(before(59 * 60000), now)).toBe("59 minutes");
  expect(ago(before(3600000), now)).toBe("1 hour");
  expect(waitingFor(24 * 3600000)).toBe("1 day");
  expect(waitingFor(72 * 3600000)).toBe("3 days");
  expect(median([])).toBeNull();
  expect(median([5])).toBe(5);
  expect(median([90, 1, 3])).toBe(3);
  expect(median([1, 2, 4, 1000])).toBe(3);
});
it("needs no session for the public form", () => {
  expect(usesSession("/v1/quote/" + "a".repeat(22), "POST")).toBe(false);
  expect(usesSession("/v1/workspaces/1/leads", "POST")).toBe(true);
});
it("lets other websites show the quote form and nothing else", () => {
  const policy = (path: string) =>
    proxy(new NextRequest("http://127.0.0.1:3000" + path)).headers.get(
      "content-security-policy",
    );
  expect(policy("/quote/" + "a".repeat(22))).toContain("frame-ancestors *");
  for (const path of [
    "/",
    "/workspace",
    "/account",
    "/quote",
    "/quotes/x",
    "/workspace/leads/quote/",
  ])
    expect(policy(path), path).toContain("frame-ancestors 'none'");
});
