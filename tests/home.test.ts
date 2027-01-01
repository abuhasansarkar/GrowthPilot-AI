import { afterEach, expect, it, vi } from "vitest";
import {
  forgetBusiness,
  inside,
  jobPays,
  keepBusiness,
  keptBusiness,
  sayBusiness,
} from "../apps/web/app/business";
import { en } from "../apps/web/app/en";
import { install } from "../apps/web/app/install";
import { plans } from "../packages/contracts/billing";
import { channels } from "../packages/contracts/planner";
import { platformIds, platforms } from "../packages/contracts/website";
import { brands } from "../packages/ui/lib/brands";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("puts the visitor's business into a sentence", () => {
  expect(
    [
      "Gutter cleaning",
      "HVAC repair",
      "roofing",
      "Élagage",
      "3D printing",
      "",
    ].map(inside),
  ).toEqual([
    "gutter cleaning",
    "HVAC repair",
    "roofing",
    "élagage",
    "3D printing",
    "",
  ]);
  const text = "{Service}{in}: ask about {service}";
  expect(sayBusiness(text, { service: " roofing ", city: " Austin " })).toBe(
    "Roofing in Austin: ask about roofing",
  );
  expect(sayBusiness(text, { service: "HVAC repair", city: "" })).toBe(
    "HVAC repair: ask about HVAC repair",
  );
  // Nothing in the words of a visitor is a pattern of its own.
  expect(sayBusiness("{service}", { service: "$& {in}", city: "x" })).toBe(
    "$& {in}",
  );
});
it("leaves no gap in any title of the sample month", () => {
  for (const [channel, title] of en.home.plan.weeks.flat()) {
    expect(channels).toContain(channel);
    for (const city of ["", "Tampa"])
      expect(
        sayBusiness(title!, { service: "Driveway cleaning", city }),
      ).not.toMatch(/[{}]| {2}|undefined/);
  }
});
it("keeps the typed business in this tab only, and forgets it", () => {
  const tab = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => tab.get(k) ?? null,
    setItem: (k: string, v: string) => tab.set(k, v),
    removeItem: (k: string) => tab.delete(k),
  });
  expect(keptBusiness()).toBeNull();
  keepBusiness({ service: "Roofing", city: "" });
  expect(keptBusiness()).toEqual({ service: "Roofing", city: "" });
  forgetBusiness();
  expect([keptBusiness(), tab.size]).toEqual([null, 0]);
  // Somebody else's value in the same place does no harm.
  for (const value of ["{", "null", "7", '{"service":{"a":1}}']) {
    tab.set("growthpilot.start", value);
    expect(keptBusiness()).toBeNull();
  }
  tab.set(
    "growthpilot.start",
    JSON.stringify({ service: "x".repeat(500), city: 4 }),
  );
  expect(keptBusiness()).toEqual({ service: "x".repeat(140), city: "" });
  vi.stubGlobal("sessionStorage", undefined);
  keepBusiness({ service: "Roofing", city: "" });
  expect(keptBusiness()).toBeNull();
});
it("counts what one job pays for", () => {
  const price = plans.solo.price / 100;
  expect([price, price * 2, price * 24 - 1, price * 24].map(jobPays)).toEqual([
    "1 month",
    "2 months",
    "23 months",
    "more than 2 years",
  ]);
  // The slider starts at $50, so no answer says "0 months".
  expect(price).toBeLessThanOrEqual(50);
  expect(en.home.free.items[1]).toContain(
    " " + plans.trial.credits + " credits",
  );
});
it("has a real logo for every channel and website platform", () => {
  for (const name of [
    ...channels,
    ...platformIds.map((id) => platforms[id].name),
  ]) {
    const brand = brands[name];
    expect(brand, name).toBeDefined();
    expect(
      brand!.parts.every(([path]) => /^M/i.test(path)),
      name,
    ).toBe(true);
  }
});
it("offers emails to past customers only where they can be sent", () => {
  const letters = (APP_ENV: string, CUSTOMER_MAIL_LIVE = "") => {
    vi.stubEnv("APP_ENV", APP_ENV);
    vi.stubEnv("CUSTOMER_MAIL_LIVE", CUSTOMER_MAIL_LIVE);
    return install().letters;
  };
  expect([
    letters("local"),
    letters("production"),
    letters("production", "true"),
  ]).toEqual([true, false, true]);
  // These two words hide the parts of the page.
  expect(en.home.customers.steps.map((s) => s.id)).toContain("return");
  expect(en.home.included.groups.flat(2)).toContain("Emails to past customers");
});
