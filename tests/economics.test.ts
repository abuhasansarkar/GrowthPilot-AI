import { expect, it } from "vitest";
import {
  attribute,
  budgetAdvice,
  checkAd,
  costBatch,
  landing,
  readCosts,
  width,
  type AdDraft,
} from "../packages/contracts/economics";
import {
  readable,
  reportContent,
  validRange,
} from "../packages/contracts/office";
import { campaignTitle } from "../packages/db/campaigns";
const google = {
  platform: "Google Ads",
  market: "B2B",
  campaign: null,
} as const;
it("reads a Google export with a title, thousands separators and totals", () => {
  const { rows, problems } = readCosts(
    [
      "\uFEFFCampaign performance",
      '"Jun 1, 2026 - Jun 2, 2026"',
      "Day,Campaign,Currency code,Cost,Impr.,Clicks",
      '2026-06-01,"Brand, search",USD,"1,204.50","12,000",310',
      '2026-06-01,"Brand, search",USD,0.25,100,1',
      '2026-06-02,"Brand, search",USD,0,--,0',
      'Total: Campaigns,,USD,"1,204.75","12,100",311',
    ].join("\r\n"),
    google,
  );
  expect(problems).toEqual([]);
  expect(rows).toHaveLength(2);
  // Two rows of one campaign and day become one record.
  expect(rows[0]).toMatchObject({
    day: "2026-06-01",
    label: "Brand, search",
    amount: 120475,
    impressions: 12100,
    clicks: 311,
  });
  expect(rows[1]).toMatchObject({ amount: 0, impressions: null, clicks: 0 });
  expect(costBatch.safeParse(rows).success).toBe(true);
});
it("reads a tab-separated Meta export and keeps references stable", () => {
  const text =
    "Campaign name\tReporting starts\tReporting ends\tAmount spent (USD)\tImpressions\tLink clicks\nগ্রীষ্ম\t2026-06-01\t2026-06-01\t12.30\t400\t9";
  const meta = { ...google, platform: "Meta Ads" } as const;
  const first = readCosts(text, meta).rows[0]!;
  expect(first).toMatchObject({ amount: 1230, clicks: 9, label: "গ্রীষ্ম" });
  expect(readCosts(text.replace("12.30", "14"), meta).rows[0]!.ref).toBe(
    first.ref,
  );
  expect(readCosts(text, google).rows[0]!.ref).not.toBe(first.ref);
  expect(readCosts(text.replace("গ্রীষ্ম", "শীত"), meta).rows[0]!.ref).not.toBe(
    first.ref,
  );
});
it("explains what is wrong instead of guessing", () => {
  const issues = (body: string, head = "Day,Campaign,Currency,Cost") =>
    readCosts(head + "\n" + body, google).problems.map((p) => p.reason);
  expect(issues("06/01/2026,A,USD,1")[0]).toMatch(/Use dates like/);
  expect(issues("2026-06-01,A,EUR,1")[0]).toMatch(/Only USD/);
  expect(issues("2026-06-01,A,USD,-4")[0]).toMatch(/positive/);
  expect(issues("1,2", "Name,Value")[0]).toMatch(/No header/);
  expect(issues("")[0]).toMatch(/no cost rows/);
  const many = Array.from(
    { length: 301 },
    (_, i) => "2026-06-01,C" + i + ",USD,1",
  );
  expect(issues(many.join("\n"))[0]).toMatch(/301 daily records/);
});
it("gives each lead one credit in every model", () => {
  const leads = [
    ["LinkedIn", "Facebook", "LinkedIn"],
    ["Facebook"],
    [],
    ["Threads", "Facebook"],
  ];
  const credit = attribute(leads);
  for (const model of Object.values(credit))
    expect([...model.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(3, 10);
  expect(credit.first.get("LinkedIn")).toBe(1);
  expect(credit.last.get("Facebook")).toBe(2);
  expect(credit.linear.get("LinkedIn")).toBeCloseTo(2 / 3, 10);
});
it("does not suggest a budget change from a few results", () => {
  const say = (spend: number, leads: number, customers: number, net: number) =>
    budgetAdvice({ spend, leads, customers, net });
  expect(say(0, 0, 0, 0)).toMatch(/No paid spend/);
  expect(say(5000, 3, 1, 90000)).toMatch(/Too little data/);
  expect(say(5000, 20, 4, 1000)).toMatch(/below spend/);
  expect(say(5000, 20, 4, 20000)).toMatch(/Consider a small increase/);
  expect(say(5000, 20, 1, 0)).toMatch(/Hold/);
});
const ad: AdDraft = {
  format: "Google Search",
  name: "Spring office",
  url: "https://example.test/quote?ref=1",
  audience: null,
  headlines: ["Office cleaning", "Ask for a quote", "Talk to our team"],
  texts: ["Tell us about your office.", "We reply with clear next steps."],
  daily: 2000,
  days: 14,
};
it("checks ad limits, duplicates and claims against approved facts", () => {
  expect(checkAd(ad, [])).toEqual({ errors: [], notes: [] });
  const errors = (more: Partial<AdDraft>, facts: string[] = []) =>
    checkAd({ ...ad, ...more }, facts).errors.join(" ");
  expect(errors({ headlines: ["One", "Two"] })).toMatch(/3 to 15 headlines/);
  expect(errors({ headlines: ["Same", "same", "Other"] })).toMatch(/different/);
  expect(errors({ headlines: ["x".repeat(31), "B", "C"] })).toMatch(/31 of 30/);
  expect(width("東京オフィス")).toBe(12);
  expect(errors({ texts: ["Fully insured team", "B"] })).toMatch(
    /fully insured/,
  );
  expect(
    errors({ texts: ["Fully insured team", "B"] }, ["We are fully insured."]),
  ).toBe("");
  expect(errors({ texts: ["Save 20% today", "B"] })).toMatch(/20%/);
  const meta: AdDraft = {
    ...ad,
    format: "Meta feed",
    headlines: ["A headline that is longer than the preview"],
    texts: ["Short text"],
  };
  expect(checkAd(meta, [])).toMatchObject({
    errors: [],
    notes: [expect.stringMatching(/may be cut after 27/)],
  });
});
it("builds a tracked landing address and keeps existing values", () => {
  expect(landing(ad)).toBe(
    "https://example.test/quote?ref=1&utm_source=google&utm_medium=cpc&utm_campaign=spring-office",
  );
});
it("names a campaign for people and survives an empty snapshot", () => {
  const snapshot = {
    brief: { goal: "Win offices", start: "2026-06-01" },
    plan: null,
  };
  expect(campaignTitle(snapshot)).toBe("Win offices · 2026-06-01");
  expect(campaignTitle({ plan: { service: "Cleaning" } })).toBe("Cleaning");
  expect(campaignTitle({})).toBe("Untitled brief");
});
it("keeps costs out of a client report and accents readable", () => {
  expect(Object.keys(reportContent.shape).join()).not.toMatch(
    /cost|spend|margin|budget|customer/,
  );
  expect(readable("#0f6357")).toBe(true);
  expect(readable("#ffd400")).toBe(false);
  expect(validRange("2026-06-01", "2026-06-30")).toBe(true);
  expect(validRange("2026-01-01", "2026-12-31")).toBe(false);
});
