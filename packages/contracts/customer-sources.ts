import { z } from "zod";
import { source, sourceNames, type Source } from "./leads";
import { usd } from "./strategy";
// Where the requests of one month came from, and what became of them.
export const month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const sourcesView = z.strictObject({ month: month.optional() });
export const shift = (value: string, by: number) => {
  const [year, index] = value.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, index - 1 + by, 1)).toISOString().slice(0, 7);
};
const count = z.int().nonnegative();
const tally = z.strictObject({
  // Every request but spam.
  asked: count,
  waiting: count,
  won: count,
  // USD cents of the won jobs that have a value.
  value: count,
  // Won jobs without a value, so the total is not taken for complete.
  unpriced: count,
});
export type Tally = z.infer<typeof tally>;
export const steps = [
  "leads",
  "economics",
  "photo-post",
  "reputation",
] as const;
const advice = z.strictObject({
  title: z.string(),
  text: z.string(),
  page: z.enum(steps),
  link: z.string(),
});
export type Advice = z.infer<typeof advice>;
export const customerSources = z.strictObject({
  month,
  // The month that has just begun counts up to today.
  current: z.boolean(),
  // The first month with a request. Null before the first one.
  first: month.nullable(),
  total: tally,
  before: tally,
  // Null is a person who did not say.
  sources: z.array(
    tally.extend({ source: source.nullable() }).omit({ waiting: true }),
  ),
  posts: z.array(
    tally
      .extend({ title: z.string(), channel: z.string() })
      .omit({ waiting: true, unpriced: true }),
  ),
  // Costs that the owner imported. Null when there are none for the month.
  adSpend: count.nullable(),
  // Only requests of the form, because a phone call is answered at once.
  typicalMinutes: count.nullable(),
  reviewsAsked: count,
  advice: z.array(advice),
});
export type CustomerSources = z.infer<typeof customerSources>;
export const sourceLabel = (s: Source | null) =>
  s ? sourceNames[s] : "Did not say";
const people = (n: number) => n + (n === 1 ? " person" : " people");
// What to do with the source that brought the most won jobs.
const more: Record<Source, Omit<Advice, "title"> & { do: string }> = {
  google: {
    do: "Ask every customer for a Google review",
    text: "New reviews help people choose you on Google Maps.",
    page: "reputation",
    link: "Open Google reviews",
  },
  friend: {
    do: "Thank the people who recommend you",
    text: "Send them your form address, so that passing you on takes one message.",
    page: "leads",
    link: "Copy the form address",
  },
  social: {
    do: "Show the next finished job",
    text: "A photo of real work is the simplest post to make.",
    page: "photo-post",
    link: "Turn a photo into a post",
  },
  returning: {
    do: "Stay in touch with past customers",
    text: "Show a seasonal job, so they remember what else you do.",
    page: "photo-post",
    link: "Turn a photo into a post",
  },
  seen: {
    do: "Put your QR code where people see your work",
    text: "Van, yard sign and invoice can all lead to the same form.",
    page: "leads",
    link: "Get the QR code",
  },
  ai: {
    do: "Ask every customer for a Google review",
    text: "Assistants also read public reviews and your website.",
    page: "reputation",
    link: "Open Google reviews",
  },
  ad: {
    do: "Compare the ad costs with these jobs",
    text: "Import what you spent before you decide on the next budget.",
    page: "economics",
    link: "Open ad costs",
  },
  other: {
    do: "Ask what “something else” was",
    text: "Write it into the message of the request, so you can use it.",
    page: "leads",
    link: "Open quote requests",
  },
};
// At most three steps. Each one names the number behind it.
export function advise(
  r: Pick<
    CustomerSources,
    "total" | "sources" | "adSpend" | "typicalMinutes" | "reviewsAsked"
  >,
): Advice[] {
  const list: Advice[] = [],
    { total } = r;
  if (!total.asked)
    return [
      {
        title: "Share your quote form",
        text: "Nobody asked for a quote in this month. Put the form on your website and the QR code on your van, and add people who call.",
        page: "leads",
        link: "Open quote requests",
      },
    ];
  if (total.waiting)
    list.push({
      title: "Answer " + people(total.waiting),
      text:
        total.waiting === 1
          ? "This person is still waiting for an answer."
          : "They are still waiting for an answer.",
      page: "leads",
      link: "Open quote requests",
    });
  const of = (s: Source | null) => r.sources.find((x) => x.source === s);
  const ad = of("ad");
  if (r.adSpend && !ad?.asked)
    list.push({
      title: "Check your ads before you spend more",
      text:
        "You recorded " +
        usd(r.adSpend) +
        " of ad costs, and nobody in this month named an ad. People do not always remember, so ask callers too.",
      page: "economics",
      link: "Open ad costs",
    });
  if (total.won && !r.reviewsAsked)
    list.push({
      title: "Ask for reviews",
      text:
        people(total.won) +
        " became " +
        (total.won === 1 ? "a customer" : "customers") +
        ", and you asked nobody for a Google review in this month.",
      page: "reputation",
      link: "Open Google reviews",
    });
  const silent = of(null)?.asked ?? 0;
  if (silent >= 3 && silent * 3 >= total.asked)
    list.push({
      title: "Ask how people found you",
      text:
        people(silent) +
        " did not say. One question on the phone tells you where your money works.",
      page: "leads",
      link: "Open quote requests",
    });
  if (total.unpriced)
    list.push({
      title: "Add what the jobs are worth",
      text:
        total.unpriced === 1
          ? "One won job has no value yet, so the total is too low."
          : total.unpriced +
            " won jobs have no value yet, so the total is too low.",
      page: "leads",
      link: "Open quote requests",
    });
  const best = r.sources
    .filter((s) => s.source && s.won)
    .sort((a, b) => b.won - a.won || b.value - a.value)[0];
  if (best?.source) {
    const { do: title, ...step } = more[best.source];
    if (
      !list.some((a) => a.page === step.page && a.title === "Ask for reviews")
    )
      list.push({
        title,
        ...step,
        text:
          sourceNames[best.source] +
          ": " +
          best.won +
          (best.won === 1 ? " won job" : " won jobs") +
          " in this month. " +
          step.text,
      });
  }
  return list.slice(0, 3);
}
