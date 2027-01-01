import { z } from "zod";
// Asking customers for a Google review. The owner sends every message from
// their own phone or mail program. Google's rules checked on 2027-01-01:
// https://support.google.com/contributionpolicy/answer/7400114
const hosts = [
  "g.page",
  "search.google.com",
  "maps.app.goo.gl",
  "goo.gl",
  "www.google.com",
  "google.com",
];
export const reviewLink = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    if (!URL.canParse(v)) return false;
    const url = new URL(v);
    return (
      url.protocol === "https:" &&
      hosts.includes(url.hostname) &&
      !url.port &&
      !url.username &&
      url.pathname.length + url.search.length > 2
    );
  });
// What Google removes reviews for. Empty when the text is fine.
export function againstRules(message: string) {
  if (
    /\b(discounts?|coupons?|gift ?cards?|gifts?|rewards?|vouchers?|refunds?|free|raffle|prizes?|win|enter(?:ed)? to|cash|credit)\b|\d+ ?%|[$£€] ?\d/i.test(
      message,
    )
  )
    return "Google does not allow anything in return for a review. Remove the offer.";
  if (
    /\b(?:5|five)[\s-]*stars?\b|★|⭐|\b(?:good|great|positive|nice|best|top|excellent)\b[^.!?]{0,20}\b(?:reviews?|ratings?)\b/i.test(
      message,
    )
  )
    return "Ask for an honest review. Google does not allow asking for a good one.";
  if (
    /\bif\b[^.!?]{0,40}\b(?:happy|satisfied|pleased|liked|loved|enjoyed)\b|\b(?:unhappy|not happy|problems?|complaints?)\b/i.test(
      message,
    )
  )
    return "Ask every customer the same way, not only the happy ones.";
  return "";
}
export const message = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/)
  .refine((v) => v.split("{link}").length === 2)
  .refine((v) => !againstRules(v));
export const firstMessage =
  "Hi {name}, thank you for choosing {business}. Would you share your experience in a Google review? It helps other people in the area decide. {link}";
export const reminderStart = "A short reminder, and the last one: ";
export const fill = (
  text: string,
  v: { name: string; business: string; link: string },
) =>
  text
    .replaceAll("{name}", () => v.name.split(" ")[0] ?? "")
    .replaceAll("{business}", () => v.business)
    .replaceAll("{link}", () => v.link);
export const days = 86400000;
// One reminder, a week later. Nobody is asked a third time.
export const remindAfter = 7 * days;
// Older jobs stay out of the list, because people no longer expect the question.
export const freshFor = 180 * days;
const change = { id: z.uuid(), revision: z.int().positive() };
export const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("setup"),
    revision: z.int().nonnegative(),
    link: reviewLink,
    message,
  }),
  z
    .strictObject({
      action: z.literal("ask"),
      request: z.uuid().nullable(),
      customer: z.uuid().nullable(),
      // The person does not want messages.
      refused: z.boolean(),
    })
    .refine((v) => v.request || v.customer),
  z.strictObject({ action: z.literal("remind"), ...change }),
  // Takes back the last step, when no message left the phone.
  z.strictObject({ action: z.literal("undo"), ...change }),
]);
export type Command = z.infer<typeof command>;
const time = z.iso.datetime();
export const ask = z.strictObject({
  ...change,
  state: z.enum(["asked", "reminded", "refused"]),
  asked: time,
  reminded: time.nullable(),
});
export const person = z.strictObject({
  request: z.uuid().nullable(),
  customer: z.uuid().nullable(),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  job: z.string(),
  finished: time,
  ask: ask.nullable(),
});
export type Person = z.infer<typeof person>;
export const desk = z.strictObject({
  business: z.string(),
  setup: z.strictObject({
    revision: z.int(),
    link: z.string().nullable(),
    message: z.string(),
  }),
  people: z.array(person),
  // Everybody who was asked in the last 90 days.
  asked: z.int(),
});
export type Desk = z.infer<typeof desk>;
export const remindable = (p: Person, now: number) =>
  p.ask?.state === "asked" && now - Date.parse(p.ask.asked) >= remindAfter;
type Known = Pick<Person, "customer" | "email" | "phone" | "request">;
// Google shows one review for each person, so a second job is not a second question.
export const same = (a: Known, b: Known) =>
  (!!a.customer && a.customer === b.customer) ||
  (!!a.email && a.email === b.email) ||
  (!!a.phone &&
    !!b.phone &&
    a.phone.replace(/\D/g, "").slice(-10) ===
      b.phone.replace(/\D/g, "").slice(-10));
