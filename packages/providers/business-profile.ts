import { z } from "zod";
import type {
  GoogleNumbers,
  GoogleReview,
  ProfileFacts,
} from "../contracts/google-profile";
import type { Account, Grant } from "./channels/base";
import { call } from "./channels/base";
import { access } from "./channels/google";
// Reading the Business Profile. Checked on 2027-01-01. See docs/providers.md.
// Reviews use v4.9. Its replacement is still an alpha version, and Google has
// announced no end for v4.9.
const name = "Google";
export type Profile = {
  // Only reviews of this profile can be answered with this connection.
  holds(review: string): boolean;
  reviews(): Promise<{
    average: number | null;
    total: number;
    reviews: GoogleReview[];
  }>;
  facts(): Promise<ProfileFacts>;
  reply(review: string, text: string): Promise<void>;
  remove(review: string): Promise<void>;
  // Both days belong to the period. Dates are written like 2026-12-01.
  numbers(from: string, to: string): Promise<GoogleNumbers>;
};
const stars = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 } as const;
const replies = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
} as const;
const list = z.object({
  averageRating: z.number().optional(),
  totalReviewCount: z.int().default(0),
  reviews: z
    .array(
      z.object({
        name: z.string(),
        starRating: z.string(),
        comment: z.string().default(""),
        updateTime: z.string(),
        reviewer: z
          .object({
            displayName: z.string().optional(),
            isAnonymous: z.boolean().default(false),
          })
          .optional(),
        reviewReply: z
          .object({
            comment: z.string().default(""),
            updateTime: z.string().optional(),
            reviewReplyState: z.string().optional(),
          })
          .optional(),
      }),
    )
    .default([]),
});
export function readReviews(raw: unknown) {
  const r = list.parse(raw);
  return {
    average: r.averageRating ?? null,
    total: r.totalReviewCount,
    reviews: r.reviews.flatMap((v): GoogleReview[] => {
      const rating = stars[v.starRating as keyof typeof stars];
      // A rating that we do not know is not turned into a guess.
      if (!rating) return [];
      const reply = v.reviewReply;
      return [
        {
          id: v.name,
          stars: rating,
          author: v.reviewer?.isAnonymous
            ? null
            : (v.reviewer?.displayName ?? null),
          text: v.comment,
          at: v.updateTime,
          reply: reply
            ? {
                text: reply.comment,
                at: reply.updateTime ?? null,
                state:
                  replies[reply.reviewReplyState as keyof typeof replies] ??
                  "unknown",
              }
            : null,
        },
      ];
    }),
  };
}
const fields = [
  "title",
  "phoneNumbers",
  "categories",
  "storefrontAddress",
  "websiteUri",
  "regularHours",
  "serviceArea",
  "profile",
  "serviceItems",
  "openInfo",
  "metadata",
].join(",");
const category = z.object({ displayName: z.string().optional() });
const location = z.object({
  title: z.string().default(""),
  phoneNumbers: z.object({ primaryPhone: z.string().optional() }).optional(),
  categories: z
    .object({
      primaryCategory: category.optional(),
      additionalCategories: z.array(category).default([]),
    })
    .optional(),
  storefrontAddress: z
    .object({ addressLines: z.array(z.string()).default([]) })
    .optional(),
  websiteUri: z.string().optional(),
  regularHours: z
    .object({ periods: z.array(z.unknown()).default([]) })
    .optional(),
  serviceArea: z
    .object({
      places: z
        .object({ placeInfos: z.array(z.unknown()).default([]) })
        .optional(),
    })
    .optional(),
  profile: z.object({ description: z.string().default("") }).optional(),
  serviceItems: z.array(z.unknown()).default([]),
  openInfo: z.object({ status: z.string().optional() }).optional(),
  metadata: z
    .object({
      hasVoiceOfMerchant: z.boolean().default(false),
      newReviewUri: z.string().optional(),
      mapsUri: z.string().optional(),
    })
    .optional(),
});
const safeLink = (value?: string) => {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" &&
    /(^|\.)(google\.[a-z.]{2,6}|goo\.gl|g\.page)$/i.test(url.hostname)
    ? url.href
    : null;
};
export function readFacts(raw: unknown, lastPost: string | null): ProfileFacts {
  const l = location.parse(raw);
  return {
    title: l.title,
    phone: !!l.phoneNumbers?.primaryPhone,
    website: !!l.websiteUri,
    category: l.categories?.primaryCategory?.displayName ?? null,
    moreCategories: l.categories?.additionalCategories.length ?? 0,
    place:
      !!l.storefrontAddress?.addressLines.length ||
      !!l.serviceArea?.places?.placeInfos.length,
    hours: !!l.regularHours?.periods.length,
    description: l.profile?.description.trim().length ?? 0,
    services: l.serviceItems.length,
    open: l.openInfo?.status === "OPEN",
    voice: !!l.metadata?.hasVoiceOfMerchant,
    lastPost,
    reviewLink: safeLink(l.metadata?.newReviewUri),
    mapsLink: safeLink(l.metadata?.mapsUri),
  };
}
const names = {
  calls: ["CALL_CLICKS"],
  website: ["WEBSITE_CLICKS"],
  directions: ["BUSINESS_DIRECTION_REQUESTS"],
  views: [
    "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
    "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
    "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
    "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  ],
} as const;
const series = z.object({
  multiDailyMetricTimeSeries: z
    .array(
      z.object({
        dailyMetricTimeSeries: z
          .array(
            z.object({
              dailyMetric: z.string(),
              timeSeries: z
                .object({
                  datedValues: z
                    .array(
                      // Google leaves the value out on a day with zero.
                      z.object({ value: z.coerce.number().default(0) }),
                    )
                    .optional(),
                })
                .optional(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});
// A metric without any day is unknown. It is never shown as zero.
export function readNumbers(raw: unknown): GoogleNumbers {
  const found = new Map<string, number>();
  for (const group of series.parse(raw).multiDailyMetricTimeSeries)
    for (const m of group.dailyMetricTimeSeries) {
      const days = m.timeSeries?.datedValues;
      if (days?.length)
        found.set(
          m.dailyMetric,
          (found.get(m.dailyMetric) ?? 0) +
            days.reduce((n, d) => n + d.value, 0),
        );
    }
  const sum = (keys: readonly string[]) => {
    const values = keys.flatMap((k) => found.get(k) ?? []);
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  return {
    calls: sum(names.calls),
    website: sum(names.website),
    directions: sum(names.directions),
    views: sum(names.views),
  };
}
const inside = (place: string, review: string) =>
  review.startsWith(place + "/reviews/") &&
  /^[\w-]+$/.test(review.slice(place.length + 9));
const v4 = "https://mybusiness.googleapis.com/v4/";
export function realProfile(grant: Grant, account: Account): Profile {
  // One sign-in serves all questions of a page.
  let key: Promise<string> | undefined;
  const ask = async (url: string, more: Parameters<typeof call>[2] = {}) =>
    (await call(name, url, { token: await (key ??= access(grant)), ...more }))
      .data;
  const own = (review: string) => v4 + review + "/reply";
  const place = "locations/" + account.id.split("/").at(-1);
  return {
    holds: (review) => inside(account.id, review),
    async reviews() {
      return readReviews(
        await ask(
          v4 + account.id + "/reviews?pageSize=50&orderBy=updateTime%20desc",
        ),
      );
    },
    async facts() {
      const raw = await ask(
        "https://mybusinessbusinessinformation.googleapis.com/v1/" +
          place +
          "?readMask=" +
          fields,
      );
      const posts = z
        .object({
          localPosts: z
            .array(z.object({ createTime: z.string().optional() }))
            .default([]),
        })
        .parse(await ask(v4 + account.id + "/localPosts?pageSize=20"));
      const last = posts.localPosts
        .flatMap((p) => p.createTime ?? [])
        .sort()
        .at(-1);
      return readFacts(raw, last ?? null);
    },
    // The same answer twice is still one answer, so this can be repeated.
    async reply(review, text) {
      await ask(own(review), { method: "PUT", json: { comment: text } });
    },
    async remove(review) {
      await ask(own(review), { method: "DELETE", allow: [404] });
    },
    async numbers(from, to) {
      const query = new URLSearchParams();
      for (const m of Object.values(names).flat())
        query.append("dailyMetrics", m);
      for (const [side, date] of [
        ["start_date", from],
        ["end_date", to],
      ] as const) {
        const [year, month, day] = date.split("-").map(Number);
        query.set("dailyRange." + side + ".year", String(year));
        query.set("dailyRange." + side + ".month", String(month));
        query.set("dailyRange." + side + ".day", String(day));
      }
      return readNumbers(
        await ask(
          "https://businessprofileperformance.googleapis.com/v1/" +
            place +
            ":fetchMultiDailyMetricsTimeSeries?" +
            query,
        ),
      );
    },
  };
}
// A made-up profile for local work. The page always says that it is a demo.
const base = Date.parse("2026-12-01T15:00:00Z");
const samples = [
  [
    "Maria S.",
    5,
    "They cleaned the whole driveway before the party. It looks new.",
    27,
  ],
  [
    "Chris P.",
    2,
    "The work was fine, but nobody called when the team came two hours late.",
    24,
  ],
  [null, 4, "", 19],
  [
    "Joan Park",
    5,
    "Friendly crew, and they moved the plants back where they were.",
    9,
  ],
  [
    "Theo W.",
    3,
    "Good result. I would have liked a clear price before the start.",
    2,
  ],
] as const;
export function demoProfile(
  handle: string,
  answers: { review: string; text: string | null; at: Date }[],
): Profile {
  const reviews = samples.map(
    ([author, rating, text, days], i): GoogleReview => {
      const id = "demo/" + handle + "/reviews/" + (i + 1);
      const said = answers.find((a) => a.review === id);
      const old = i === 3;
      return {
        id,
        stars: rating,
        author,
        text,
        at: new Date(base + days * 86400000).toISOString(),
        reply: said
          ? said.text === null
            ? null
            : { text: said.text, at: said.at.toISOString(), state: "pending" }
          : old
            ? {
                text: "Thank you, Joan. The plants looked too good to leave them aside.",
                at: new Date(base + 10 * 86400000).toISOString(),
                state: "approved",
              }
            : null,
      };
    },
  );
  return {
    holds: (review) => reviews.some((r) => r.id === review),
    reviews: async () => ({ average: 3.8, total: reviews.length, reviews }),
    facts: async () => ({
      title: "Harbor Wash (demo)",
      phone: true,
      website: true,
      category: "Pressure washing service",
      moreCategories: 1,
      place: true,
      hours: false,
      description: 90,
      services: 2,
      open: true,
      voice: true,
      lastPost: new Date(base - 40 * 86400000).toISOString(),
      reviewLink:
        "https://g.page/r/demo-" + handle.replace("_", "-") + "/review",
      mapsLink: null,
    }),
    // The caller writes the answer into the log, which is the memory of the demo.
    reply: async () => undefined,
    remove: async () => undefined,
    // The same month always shows the same numbers.
    numbers: async (from) => {
      const n = Number(from.slice(5, 7));
      return {
        calls: 14 + ((n * 7) % 11),
        website: 31 + ((n * 5) % 17),
        directions: 9 + ((n * 3) % 8),
        views: 640 + ((n * 41) % 230),
      };
    },
  };
}
