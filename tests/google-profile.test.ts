import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  checkProfile,
  googleCommand,
  replyDrafts,
  replyHint,
  replyText,
  type ProfileFacts,
} from "../packages/contracts/google-profile";
import { againstRules } from "../packages/contracts/reputation";
import { googleIssue, noticeId, open } from "../packages/db/google-profile";
import {
  demoProfile,
  readFacts,
  readNumbers,
  readReviews,
  realProfile,
} from "../packages/providers/business-profile";
import { ChannelError } from "../packages/providers/channels";
import { namesBusiness } from "../packages/providers/crawl";
const place = "accounts/1/locations/2",
  now = Date.parse("2027-01-15T12:00:00Z");
const review = (over: object = {}) => ({
  name: place + "/reviews/AbF_1-x",
  reviewId: "AbF_1-x",
  starRating: "TWO",
  comment: "Late.",
  createTime: "2027-01-10T10:00:00Z",
  updateTime: "2027-01-11T10:00:00.123456Z",
  reviewer: { displayName: "Chris P." },
  ...over,
});
const full: ProfileFacts = {
  title: "Harbor Wash",
  phone: true,
  website: true,
  category: "Pressure washing service",
  moreCategories: 1,
  place: true,
  hours: true,
  description: 300,
  services: 4,
  open: true,
  voice: true,
  lastPost: "2027-01-10T00:00:00Z",
  reviewLink: null,
  mapsLink: null,
};
beforeEach(() => {
  vi.stubEnv("GOOGLE_CLIENT_ID", "client");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "client-secret");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("reads reviews without guessing what Google left out", () => {
  const { average, total, reviews } = readReviews({
    averageRating: 4.5,
    totalReviewCount: 90,
    reviews: [
      review(),
      review({
        starRating: "FIVE",
        comment: undefined,
        reviewer: { displayName: "A Google User", isAnonymous: true },
        reviewReply: {
          comment: "Thanks",
          updateTime: "2027-01-12T00:00:00Z",
          reviewReplyState: "REJECTED",
        },
      }),
      review({
        starRating: "ONE",
        reviewReply: { comment: "Sorry", reviewReplyState: "SOMETHING_NEW" },
      }),
      // No stars, so there is nothing true to show.
      review({ starRating: "STAR_RATING_UNSPECIFIED" }),
    ],
  });
  expect([average, total, reviews.length]).toEqual([4.5, 90, 3]);
  expect(reviews[0]).toMatchObject({
    stars: 2,
    author: "Chris P.",
    text: "Late.",
    reply: null,
  });
  expect(reviews[1]).toMatchObject({
    stars: 5,
    author: null,
    text: "",
    reply: { state: "rejected" },
  });
  expect(reviews[2]!.reply).toEqual({
    text: "Sorry",
    at: null,
    state: "unknown",
  });
  // A refused answer is not visible, so the review still waits.
  expect(reviews.map(open)).toEqual([true, true, false]);
  expect(readReviews({})).toEqual({ average: null, total: 0, reviews: [] });
});
it("adds up days and never shows an unknown number as zero", () => {
  const metric = (dailyMetric: string, ...values: (string | undefined)[]) => ({
    dailyMetric,
    timeSeries: {
      datedValues: values.map((value, i) => ({
        date: { year: 2027, month: 1, day: i + 1 },
        ...(value ? { value } : {}),
      })),
    },
  });
  expect(
    readNumbers({
      multiDailyMetricTimeSeries: [
        {
          dailyMetricTimeSeries: [
            metric("CALL_CLICKS", "3", undefined, "4"),
            metric("WEBSITE_CLICKS", undefined, undefined),
            metric("BUSINESS_IMPRESSIONS_MOBILE_MAPS", "10"),
            metric("BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "5"),
            { dailyMetric: "BUSINESS_DIRECTION_REQUESTS", timeSeries: {} },
          ],
        },
      ],
    }),
  ).toEqual({ calls: 7, website: 0, directions: null, views: 15 });
  expect(readNumbers({})).toEqual({
    calls: null,
    website: null,
    directions: null,
    views: null,
  });
});
it("keeps only addresses of Google from the profile", () => {
  const facts = (metadata: object) => readFacts({ title: "H", metadata }, null);
  expect(
    facts({
      newReviewUri: "https://search.google.com/local/writereview?placeid=1",
      mapsUri: "https://maps.google.com/?cid=1",
      hasVoiceOfMerchant: true,
    }),
  ).toMatchObject({
    reviewLink: "https://search.google.com/local/writereview?placeid=1",
    mapsLink: "https://maps.google.com/?cid=1",
    voice: true,
  });
  for (const bad of [
    "http://search.google.com/x",
    "https://google.com.evil.example/x",
    "https://evilgoogle.com/x",
    "javascript:alert(1)",
    "",
  ])
    expect(facts({ newReviewUri: bad }).reviewLink).toBeNull();
  expect(
    readFacts(
      {
        phoneNumbers: { primaryPhone: "1" },
        categories: { primaryCategory: { displayName: "Roofer" } },
        serviceArea: { places: { placeInfos: [{}] } },
        regularHours: { periods: [{}] },
        profile: { description: " 12345 " },
        serviceItems: [{}, {}],
        openInfo: { status: "OPEN" },
      },
      null,
    ),
  ).toMatchObject({
    phone: true,
    category: "Roofer",
    place: true,
    hours: true,
    description: 5,
    services: 2,
    open: true,
    website: false,
    voice: false,
  });
});
it("signs in once for a page and uses the exact addresses of Google", async () => {
  const hits: { method: string; url: URL; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = new URL(input);
      hits.push({
        method: init.method ?? "GET",
        url,
        body: typeof init.body === "string" ? JSON.parse(init.body) : null,
      });
      if (url.hostname === "oauth2.googleapis.com")
        return Response.json({ access_token: "t" });
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer t");
      if (url.pathname.endsWith("/localPosts"))
        return Response.json({
          localPosts: [
            { createTime: "2026-12-01T00:00:00Z" },
            { createTime: "2027-01-02T00:00:00Z" },
          ],
        });
      if (url.pathname.endsWith("/reviews"))
        return Response.json({ reviews: [review()], totalReviewCount: 1 });
      return Response.json({});
    }),
  );
  const p = realProfile(
    { access: "", refresh: "r", expires: null, renew: null, accounts: [] },
    { id: place, name: "Harbor Wash" },
  );
  const [list, facts] = await Promise.all([p.reviews(), p.facts()]);
  await p.numbers("2027-01-01", "2027-01-14");
  expect(list.total).toBe(1);
  expect(facts.lastPost).toBe("2027-01-02T00:00:00Z");
  expect(hits.filter((h) => h.url.hostname.startsWith("oauth2"))).toHaveLength(
    1,
  );
  const asked = (part: string) =>
    hits.find((h) => h.url.href.includes(part))!.url;
  expect(asked("/reviews?").href).toBe(
    "https://mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews?pageSize=50&orderBy=updateTime%20desc",
  );
  const info = asked("mybusinessbusinessinformation");
  expect(info.pathname).toBe("/v1/locations/2");
  expect(info.searchParams.get("readMask")).toContain("regularHours");
  const numbers = asked("businessprofileperformance");
  expect(numbers.pathname).toBe(
    "/v1/locations/2:fetchMultiDailyMetricsTimeSeries",
  );
  expect(numbers.searchParams.getAll("dailyMetrics")).toHaveLength(7);
  expect(numbers.searchParams.get("dailyRange.start_date.month")).toBe("1");
  expect(numbers.searchParams.get("dailyRange.end_date.day")).toBe("14");
  const id = place + "/reviews/AbF_1-x";
  expect(p.holds(id)).toBe(true);
  for (const bad of [
    "accounts/1/locations/3/reviews/a",
    place + "/reviews/",
    place + "/reviews/a/reply",
    place + "/reviewsX/a",
  ])
    expect(p.holds(bad)).toBe(false);
  await p.reply(id, "Thank you");
  await p.remove(id);
  const [put, gone] = hits.slice(-2);
  expect([put!.method, put!.url.pathname, put!.body]).toEqual([
    "PUT",
    "/v4/" + id + "/reply",
    { comment: "Thank you" },
  ]);
  expect([gone!.method, gone!.url.pathname]).toEqual([
    "DELETE",
    "/v4/" + id + "/reply",
  ]);
});
it("explains a refusal without the text of Google", () => {
  const say = (m: string) => googleIssue(new ChannelError(m));
  expect(say("Expired or revoked token (Google, HTTP 401)")).toContain(
    "Connect your Google profile again",
  );
  expect(say("Denied scope (Google, HTTP 403)")).toContain("did not allow");
  expect(say("Rate limited (Google, HTTP 429)")).toContain("busy");
  expect(say("Unknown outcome (Google, HTTP 500)")).toContain("did not answer");
  expect(googleIssue(Error("secret detail"))).not.toContain("secret");
});
it("names what the profile needs, in a fixed order", () => {
  const none = { total: 3, unanswered: 0 };
  expect(checkProfile(full, none, now).every((c) => c.ok)).toBe(true);
  const poor = checkProfile(
    {
      ...full,
      phone: false,
      hours: false,
      category: null,
      services: 2,
      description: 0,
      lastPost: null,
      open: false,
      voice: false,
      place: false,
      website: false,
    },
    { total: 3, unanswered: 1 },
    now,
  );
  expect(poor.every((c) => !c.ok && c.title && c.text)).toBe(true);
  expect(poor.map((c) => c.id)).toEqual([
    "voice",
    "open",
    "category",
    "phone",
    "hours",
    "place",
    "website",
    "services",
    "description",
    "post",
    "answers",
  ]);
  expect(poor.at(-1)!.title).toBe("Answer 1 review");
  const old = checkProfile(
    { ...full, lastPost: "2026-12-01T12:00:00Z" },
    none,
    now,
  ).find((c) => c.id === "post")!;
  expect(old).toMatchObject({
    ok: false,
    text: "The last post is 45 days old.",
  });
});
it("offers three honest answers for every rating", () => {
  for (const stars of [1, 2, 3, 4, 5])
    for (const author of ["Maria S.", null, "x1_<b>", "Łukasz Nowak"])
      for (const text of ["Nice.", ""]) {
        const drafts = replyDrafts({ stars, author, text });
        expect(new Set(drafts).size).toBe(3);
        for (const d of drafts) {
          expect(replyText.safeParse(d).success, d).toBe(true);
          expect(againstRules(d), d).toBe("");
          expect(replyHint(d), d).toBe("");
          expect(d).not.toContain("<");
          if (author?.startsWith("Maria")) expect(d).toContain("Maria");
          expect(d).not.toContain("Maria S");
        }
      }
});
it("warns about answers that make things worse", () => {
  expect(replyHint("Please remove your review")).toContain("Solve");
  expect(replyHint("We give you 20% next time")).toContain("payment");
  expect(replyHint("We came to 12 Ocean Drive")).toContain("address");
  expect(replyHint("Thank you, see you in spring")).toBe("");
});
it("counts the limit in bytes, as Google does", () => {
  expect(replyText.safeParse("a".repeat(4096)).success).toBe(true);
  expect(replyText.safeParse("ü".repeat(2049)).success).toBe(false);
  expect(replyText.safeParse("  ").success).toBe(false);
  for (const id of ["a/../b", "a?x", "a b", ""])
    expect(
      googleCommand.safeParse({ action: "remove", review: id }).success,
    ).toBe(false);
});
it("gives each version of a review one notice", () => {
  const a = noticeId({ id: "r", at: "1" });
  expect(a).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  expect(noticeId({ id: "r", at: "1" })).toBe(a);
  expect(noticeId({ id: "r", at: "2" })).not.toBe(a);
});
it("remembers answers in the demo and never needs the network", async () => {
  vi.stubGlobal("fetch", () => {
    throw Error("The demo must stay on this computer");
  });
  const at = new Date();
  const id = (n: number) => "demo/harbor_tampa/reviews/" + n;
  const p = demoProfile("harbor_tampa", [
    { review: id(2), text: "Sorry", at },
    { review: id(4), text: null, at },
  ]);
  const { reviews, average, total } = await p.reviews();
  expect(average).toBeCloseTo(
    reviews.reduce((n, r) => n + r.stars, 0) / total,
    5,
  );
  expect(reviews[1]!.reply).toMatchObject({ text: "Sorry", state: "pending" });
  expect(reviews[3]!.reply).toBeNull();
  expect(p.holds(id(1))).toBe(true);
  expect(p.holds("demo/harbor_orlando/reviews/1")).toBe(false);
  expect(await p.numbers("2026-12-01", "")).toEqual(
    await p.numbers("2026-12-01", ""),
  );
});
it("finds the business in structured data of a website", () => {
  const say = (v: unknown) => namesBusiness(JSON.stringify(v));
  expect(say({ "@type": "Plumber", name: "A", telephone: "1" })).toBe(true);
  expect(
    say({
      "@graph": [
        { "@type": "WebSite", name: "A" },
        { name: "A", address: {} },
      ],
    }),
  ).toBe(true);
  expect(say([{ name: "A", areaServed: "Tampa" }])).toBe(true);
  expect(say({ "@type": "WebSite", name: "A" })).toBe(false);
  expect(say({ "@type": "Person", name: "A", telephone: "1" })).toBe(false);
  expect(say({ "@type": "Plumber", telephone: "1" })).toBe(false);
  expect(say(null)).toBe(false);
  expect(namesBusiness("{broken")).toBe(false);
});
