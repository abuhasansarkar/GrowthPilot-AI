import { z } from "zod";
import { month } from "./customer-sources";
// What Google knows about the business: reviews, the profile and how often
// people called, asked for directions or opened the website from it.
const count = z.int().nonnegative();
const time = z.iso.datetime({ offset: true });
export const googleReview = z.strictObject({
  id: z.string(),
  stars: z.int().min(1).max(5),
  // Null when the person stays anonymous.
  author: z.string().nullable(),
  text: z.string(),
  at: time,
  reply: z
    .strictObject({
      text: z.string(),
      at: time.nullable(),
      // Google checks every answer before it appears.
      state: z.enum(["pending", "approved", "rejected", "unknown"]),
    })
    .nullable(),
});
export type GoogleReview = z.infer<typeof googleReview>;
export const profileFacts = z.strictObject({
  title: z.string(),
  phone: z.boolean(),
  website: z.boolean(),
  category: z.string().nullable(),
  moreCategories: count,
  // A shop has an address. A business that drives to customers has an area.
  place: z.boolean(),
  hours: z.boolean(),
  description: count,
  services: count,
  open: z.boolean(),
  // False while Google does not show changes of the owner.
  voice: z.boolean(),
  lastPost: time.nullable(),
  reviewLink: z.string().nullable(),
  mapsLink: z.string().nullable(),
});
export type ProfileFacts = z.infer<typeof profileFacts>;
const check = z.strictObject({
  id: z.string(),
  ok: z.boolean(),
  title: z.string(),
  text: z.string(),
});
export type Check = z.infer<typeof check>;
// "off" is a server without access to Google, "connect" an owner without a profile.
const state = z.enum(["off", "connect", "issue", "ready"]);
export const googleDesk = z.strictObject({
  state,
  demo: z.boolean(),
  // Needed to connect the demo profile.
  revision: count,
  account: z.string().nullable(),
  issue: z.string().nullable(),
  canReply: z.boolean(),
  average: z.number().nullable(),
  total: count,
  reviews: z.array(googleReview),
  checks: z.array(check),
  reviewLink: z.string().nullable(),
  mapsLink: z.string().nullable(),
});
export type GoogleDesk = z.infer<typeof googleDesk>;
export const replyLimit = 4096;
const bytes = (text: string) => new TextEncoder().encode(text).length;
export const replyText = z
  .string()
  .trim()
  .min(1)
  .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/)
  .refine((v) => bytes(v) <= replyLimit, {
    message: "Shorten the answer.",
  });
const reviewId = z
  .string()
  .max(400)
  .regex(/^[\w/=+-]+$/);
export const googleCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("reply"),
    review: reviewId,
    text: replyText,
  }),
  z.strictObject({ action: z.literal("remove"), review: reviewId }),
]);
export type GoogleCommand = z.infer<typeof googleCommand>;
export const metrics = ["calls", "website", "directions", "views"] as const;
export const metricNames: Record<(typeof metrics)[number], string> = {
  calls: "Taps on Call",
  website: "Website clicks",
  directions: "Direction requests",
  views: "People who saw the profile",
};
// Null is a number that Google did not send.
const numbers = z.strictObject({
  calls: count.nullable(),
  website: count.nullable(),
  directions: count.nullable(),
  views: count.nullable(),
});
export type GoogleNumbers = z.infer<typeof numbers>;
export const googleMonth = z.strictObject({
  state,
  demo: z.boolean(),
  issue: z.string().nullable(),
  month,
  current: numbers.nullable(),
  before: numbers.nullable(),
});
export type GoogleMonth = z.infer<typeof googleMonth>;
// Rules of thumb of Google's own help pages, in the order of their weight.
export function checkProfile(
  f: ProfileFacts,
  reviews: { total: number; unanswered: number },
  now: number,
): Check[] {
  const one = (
    id: string,
    ok: boolean,
    good: string,
    bad: [string, string],
  ) => ({
    id,
    ok,
    title: ok ? good : bad[0],
    text: ok ? "" : bad[1],
  });
  const age = f.lastPost ? (now - Date.parse(f.lastPost)) / 86400000 : null;
  return [
    one("voice", f.voice, "Google shows your changes", [
      "Google does not show your changes yet",
      "Finish the verification in your Business Profile first.",
    ]),
    one("open", f.open, "The profile says you are open", [
      "The profile says you are closed",
      "Correct this first. People do not call a closed business.",
    ]),
    one("category", !!f.category, "Main category: " + f.category, [
      "The main category is missing",
      "Google uses it to decide for which searches you appear.",
    ]),
    one("phone", f.phone, "Phone number is there", [
      "Add a phone number",
      "Without it nobody can call from the map.",
    ]),
    one("hours", f.hours, "Opening hours are there", [
      "Add your opening hours",
      "People choose somebody who can answer now.",
    ]),
    one("place", f.place, "Address or service area is there", [
      "Add your service area",
      "Name the towns you drive to, if customers do not visit you.",
    ]),
    one("website", f.website, "Website is linked", [
      "Link your website",
      "Use the page with your quote form.",
    ]),
    one("services", f.services >= 3, f.services + " services are listed", [
      "List your services",
      "Write each service on its own, in the words customers use.",
    ]),
    one("description", f.description >= 150, "Description is there", [
      f.description ? "Write a longer description" : "Write a description",
      "Say what you do, where, and for whom.",
    ]),
    one("post", age !== null && age <= 30, "You posted in the last 30 days", [
      "Show a recent job",
      age === null
        ? "There is no post yet. A photo of a finished job is enough."
        : "The last post is " + Math.round(age) + " days old.",
    ]),
    one(
      "answers",
      !reviews.unanswered,
      reviews.total ? "Every recent review has an answer" : "No review waits",
      [
        "Answer " +
          reviews.unanswered +
          (reviews.unanswered === 1 ? " review" : " reviews"),
        "An answer also speaks to everybody who reads it later.",
      ],
    ),
  ];
}
const first = (author: string | null) => {
  const name = author?.trim().split(/\s+/)[0] ?? "";
  return /^\p{L}[\p{L}'’-]{1,20}$/u.test(name) ? name : "";
};
// Three starting points. The owner reads and changes the text before it goes out.
export function replyDrafts(
  r: Pick<GoogleReview, "stars" | "author" | "text">,
) {
  const name = first(r.author),
    to = name ? ", " + name : "";
  if (r.stars >= 4)
    return [
      "Thank you" +
        to +
        ". It was good to work with you, and we are happy to help again.",
      "Thanks for taking the time to write this" +
        to +
        ". The whole team reads these.",
      r.text
        ? "Thank you for the kind words" +
          to +
          ". Call us any time if something comes up."
        : "Thank you for the rating" +
          to +
          ". Call us any time if something comes up.",
    ];
  if (r.stars === 3)
    return [
      "Thank you for the honest review" +
        to +
        ". What could we have done better? Please call or write to us.",
      "Thank you" +
        to +
        ". We would like to do better next time. Please tell us what was missing.",
      "We read this carefully" +
        to +
        ". Please contact us, so that we can talk about the details.",
    ];
  return [
    "We are sorry" +
      to +
      ". This is not how we want to work. Please call us, so that we can look at it together.",
    "Thank you for telling us" +
      to +
      ". We would like to understand what went wrong. Please contact us directly.",
    "We take this seriously" +
      to +
      ". We are looking into the job and would like to speak with you.",
  ];
}
// Names of patients or addresses of customers do not belong into a public answer.
export function replyHint(text: string) {
  if (
    /\b(?:remove|delete|change|update|edit)\b[^.!?]{0,30}\breview\b/i.test(text)
  )
    return "Do not ask for a change of the review. Solve the problem first.";
  if (/\b(?:discount|coupon|gift|voucher|free)\b|\d+ ?%/i.test(text))
    return "An offer in public looks like a payment for the review. Call the person instead.";
  if (
    /\b\d{1,5}\s+\p{L}+\s+(?:st|street|ave|avenue|rd|road|dr|drive|ln|lane|blvd)\b/iu.test(
      text,
    )
  )
    return "This looks like an address. Keep details of the customer out of the answer.";
  return "";
}
