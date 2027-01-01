import { describe, expect, it } from "vitest";
import { reportContent } from "../packages/contracts/office";
import {
  emptyReport,
  mailPlan,
  reportEmail,
} from "../packages/contracts/report-mail";
import type { Entry } from "../packages/contracts/review";
import {
  chase,
  firstRules,
  rulesProblem,
  waitingTitle,
  type OpenPost,
} from "../packages/contracts/waiting";
const now = Date.parse("2027-01-20T12:00:00Z"),
  daysAgo = (n: number) => new Date(now - n * 86400000).toISOString();
const entry = (action: string, days: number, parent = null): Entry => ({
  id: action + days,
  actor: "a",
  at: daysAgo(days),
  action,
  parent,
  text: "",
});
const post = (days: number, part: Partial<OpenPost> = {}): OpenPost => ({
  id: "post" + days,
  reviewer: "client",
  history: [entry("submitted", days)],
  reminded: null,
  escalated: null,
  ...part,
});
const ids = (r: ReturnType<typeof chase>) =>
  Object.fromEntries(
    Object.entries(r).map(([k, v]) => [k, v.map((p) => p.id)]),
  );
const at = (days: number) => now - days * 86400000;
describe("posts without a decision", () => {
  it("reminds once after the chosen days", () => {
    const list = [post(1), post(2), post(3, { reminded: at(1) })];
    expect(ids(chase(list, firstRules, "owner", now))).toEqual({
      remind: ["post2"],
      give: [],
      tell: [],
    });
    expect(
      ids(chase(list, { ...firstRules, remind: null }, "owner", now)),
    ).toEqual({ remind: [], give: [], tell: [] });
  });
  it("starts again after any sign of life and skips open comments", () => {
    const spoke = post(9, {
      history: [entry("submitted", 9), entry("resolve", 1)],
      reminded: at(5),
    });
    const open = post(9, {
      history: [entry("submitted", 9), entry("comment", 8)],
    });
    expect(ids(chase([spoke, open], firstRules, "owner", now))).toEqual({
      remind: [],
      give: [],
      tell: [],
    });
    const later = {
      ...spoke,
      history: [...spoke.history.slice(0, 1), entry("resolve", 3)],
    };
    expect(chase([later], firstRules, "owner", now).remind).toHaveLength(1);
  });
  it("tells the owner when a reminder did not help, and only once", () => {
    const quiet = post(4, { reminded: at(2) });
    expect(chase([quiet], firstRules, "owner", now).tell).toHaveLength(1);
    for (const same of [
      { ...quiet, escalated: at(0) },
      // The owner already knows about posts that wait for the owner.
      { ...quiet, reviewer: "owner" },
    ])
      expect(ids(chase([same], firstRules, "owner", now))).toEqual({
        remind: [],
        give: [],
        tell: [],
      });
  });
  it("gives the post to the second approver after the chosen days", () => {
    const rules = { remind: 2, backup: "backup", handover: 4 };
    const list = [
      post(3, { reminded: at(1) }),
      post(4, { reminded: at(2) }),
      post(5, { reviewer: "backup" }),
    ];
    expect(ids(chase(list, rules, "owner", now))).toEqual({
      remind: ["post5"],
      give: ["post4"],
      tell: [],
    });
  });
  it("wants the reminder before the second approver", () => {
    const rules = { remind: 3, backup: "backup", handover: 3 };
    expect(rulesProblem(rules)).toContain("later");
    expect(rulesProblem({ ...rules, handover: 4 })).toBe("");
    expect(rulesProblem({ ...rules, remind: null })).toBe("");
    expect(rulesProblem({ ...rules, backup: null })).toBe("");
  });
  it("names one post and counts several", () => {
    expect(waitingTitle(["Roof"])).toBe("Roof");
    expect(waitingTitle(["Roof", "Gutter"])).toBe("2 posts");
  });
});
const content = reportContent.parse({
  title: "Weekly report",
  business: "Reed & <b>Sons</b>",
  from: "2026-12-28",
  to: "2027-01-03",
  created: "2027-01-04",
  note: "<script>alert(1)</script>",
  brand: { name: 'Harbor "Agency"', accent: "#0f6357", contact: "" },
  simulated: false,
  posts: [],
  visits: null,
  leads: 0,
  unknown: 0,
  search: null,
  sales: null,
});
describe("the weekly client email", () => {
  it("leaves out what nobody measured and keeps a real zero", () => {
    const { subject, text } = reportEmail(
      content,
      { url: "https://app.test/shared-report#x=1&y=2", until: "2027-02-03" },
      "https://app.test/stop",
    );
    expect(subject).toBe(
      "Reed & <b>Sons</b>: marketing report, Dec 28 to Jan 3",
    );
    expect(text).toContain("Requests: 0");
    expect(text).not.toMatch(/visits|Search|Demo/i);
    expect(text).toContain("The link works until Feb 3.");
    expect(text).toContain("Stop these emails: https://app.test/stop");
  });
  it("shows words of the business as words", () => {
    const { html } = reportEmail(
      content,
      { url: "https://app.test/shared-report#x=1&y=2", until: "2027-02-03" },
      "https://app.test/stop",
    );
    expect(html).not.toMatch(/<script|<b>Sons/);
    expect(html).toContain("Reed &amp; &lt;b&gt;Sons&lt;/b&gt;");
    expect(html).toContain("#x=1&amp;y=2");
  });
  it("knows an empty week", () => {
    expect(emptyReport(content)).toBe(true);
    expect(emptyReport({ ...content, leads: 1 })).toBe(false);
    expect(
      emptyReport({
        ...content,
        search: { clicks: 0, impressions: 3, through: "2027-01-03" },
      }),
    ).toBe(false);
  });
  it("takes each address once and not more than five", () => {
    const plan = {
      revision: 0,
      active: true,
      weekday: 1,
      clock: "09:00",
      note: "",
      sales: false,
    };
    const people = (list: string[]) =>
      mailPlan.safeParse({ ...plan, people: list }).success;
    expect(people(["a@example.test"])).toBe(true);
    expect(people(["a@example.test", "A@example.test"])).toBe(false);
    expect(people([..."abcdef"].map((c) => c + "@example.test"))).toBe(false);
    expect(people(["a"])).toBe(false);
  });
});
