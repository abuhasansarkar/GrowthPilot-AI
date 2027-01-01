import { expect, it } from "vitest";
import { parseCommand, type Brief } from "../packages/contracts/planner";
import { compile } from "../packages/providers/planner";
import { resolve } from "../packages/contracts/calendar";
import { change, totals } from "../packages/contracts/insights";
it("extracts written channel quantities through twelve", () => {
  expect(
    parseCommand("Generate five Facebook posts for next week."),
  ).toMatchObject({ Facebook: 5 });
  expect(
    parseCommand("Six LinkedIn posts and twelve Instagram captions"),
  ).toMatchObject({ LinkedIn: 6, Instagram: 12 });
  expect(
    parseCommand("Zero Facebook posts and one WordPress article"),
  ).toMatchObject({ Facebook: 0, WordPress: 1 });
  // The screen calls this channel "Website", so people do too.
  expect(
    parseCommand("Two website articles and three Facebook posts"),
  ).toMatchObject({ Facebook: 3, WordPress: 2 });
  expect(parseCommand("One blog post for my website")).toMatchObject({
    WordPress: 1,
  });
  expect(
    parseCommand("Publish to my website one helpful website article"),
  ).toMatchObject({ WordPress: 1 });
  expect(() => parseCommand("Post on TikTok")).toThrow(
    "Choose Website, Facebook",
  );
});
it("distinguishes contradictory and equivalent local times", () => {
  expect(() => parseCommand("Schedule at 10 am and 14:00")).toThrow();
  expect(() => parseCommand("Schedule at 25:90")).toThrow();
  expect(parseCommand("10 AM and 10:00 am").time).toBe("10:00");
  expect(parseCommand("Meet at noon").time).toBe("12:00");
  expect(parseCommand("Schedule for midnight").time).toBe("00:00");
});
it("converts leap day midnight in all six audit zones", () => {
  for (const [zone, iso] of Object.entries({
    "Asia/Dhaka": "2024-02-28T18:00",
    "America/New_York": "2024-02-29T05:00",
    "America/Los_Angeles": "2024-02-29T08:00",
    "Europe/London": "2024-02-29T00:00",
    "Europe/Berlin": "2024-02-28T23:00",
    UTC: "2024-02-29T00:00",
  })) {
    expect(
      new Date(resolve("2024-02-29T00:00", zone)).toISOString().slice(0, 16),
    ).toBe(iso);
  }
});
it("matches the owner CTR and growth fixtures", () => {
  expect(totals([{ impressions: 1000, clicks: 50, position: 3 }]).ctr).toBe(
    0.05,
  );
  expect(change(50, 40)).toBe(0.25);
});
it("reads posting days and skips excluded ones", () => {
  const days = (text: string) => parseCommand(text).days;
  expect(days("Two Facebook posts on Mondays and Friday")).toEqual([1, 5]);
  expect(days("Post on weekdays")).toEqual([1, 2, 3, 4, 5]);
  expect(days("Post on Monday, but not on Friday")).toEqual([1]);
  expect(days("Two Facebook posts")).toBeUndefined();
});
it("plans only on the chosen days and explains a shortage", () => {
  const id = crypto.randomUUID();
  const brief: Brief = {
    command: "Plan drafts",
    goal: "Quotes",
    audience: "Homeowners",
    source: id,
    start: "2030-01-07",
    timezone: "UTC",
    time: "10:00",
    cta: "/quote",
    budget: 9,
    frequency: 2,
    blackouts: "",
    days: [1, 5],
    WordPress: 0,
    Facebook: 8,
    Instagram: 0,
  };
  const build = (b: Brief) =>
    compile(
      b,
      [
        {
          id,
          value: "Driveways",
          revision: 1,
          url: "https://a.test/",
          audit: [],
        },
      ],
      ["/quote"],
    ).weeks.flatMap((w) => w.items.map((i) => i.date));
  const weekday = (d: string) => new Date(d).getUTCDay();
  expect(new Set(build(brief).map(weekday))).toEqual(new Set([1, 5]));
  // Briefs saved before posting days existed keep Tuesday and Thursday.
  expect(new Set(build({ ...brief, days: undefined }).map(weekday))).toEqual(
    new Set([2, 4]),
  );
  expect(() => build({ ...brief, days: [1] })).toThrow(/Too few posting days/);
});
