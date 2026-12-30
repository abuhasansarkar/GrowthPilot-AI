import { z } from "zod";
export const channels = ["facebook", "instagram", "email"] as const;
const text = z.string().trim().min(1).max(1500),
  label = z
    .string()
    .trim()
    .min(1)
    .max(55)
    .regex(/^[^\r\n]+$/);
const key = { id: z.uuid(), revision: z.int().positive() };
export const sample = z.strictObject({
  action: z.literal("receive"),
  event: z.uuid(),
  conversation: z.uuid(),
  channel: z.enum(channels),
  sender: label,
  body: text,
});
export const replies = z
  .array(z.strictObject({ label, body: text }))
  .max(20)
  .refine(
    (items) =>
      new Set(items.map((x) => x.label.toLowerCase())).size === items.length,
  );
export const inboxAction = z.discriminatedUnion("action", [
  sample,
  z.strictObject({
    action: z.literal("settings"),
    revision: z.int().nonnegative(),
    autoAssign: z.uuid().nullable(),
    suggestions: z.boolean(),
    replies,
  }),
  z.strictObject({
    action: z.literal("assign"),
    ...key,
    seat: z.uuid().nullable(),
  }),
  z.strictObject({
    action: z.literal("draft"),
    ...key,
    body: z.string().trim().max(1500),
  }),
  z.strictObject({
    action: z.literal("status"),
    ...key,
    state: z.enum(["open", "resolved", "review"]),
  }),
  z.strictObject({ action: z.literal("simulate"), ...key }),
]);
export type InboxAction = z.infer<typeof inboxAction>;
export type InboxConfig = Omit<
  Extract<InboxAction, { action: "settings" }>,
  "action"
>;
export type Conversation = {
  id: string;
  revision: number;
  sender: string;
  channel: string;
  conversation: string;
  assigned: string | null;
  state: string;
  topic: string;
  tone: string;
  draft: string;
  updated: string;
  suggestion: string | null;
  messages: { id: string; body: string; reply: boolean; at: string }[];
};
export type Desk = {
  owner: boolean;
  me: string;
  seats: { id: string; name: string }[];
  config: InboxConfig;
  threads: Conversation[];
};
export function classify(body: string) {
  const negative =
    /\b(refund|broken|angry|terrible|complaint|disappointed|fraud|scam|hate|damaged|awful|threat|unhappy)\b|not (?:good|happy)|অভিযোগ|খারাপ|ফেরত|প্রতারণা/i.test(
      body,
    );
  const positive =
    /\b(thanks?|great|love|excellent|amazing|awesome)\b|ধন্যবাদ|দারুণ/i.test(
      body,
    );
  const review =
    negative ||
    /https?:\/\/|www\.|\b(password|otp|credit card|unsubscribe|stop|abuse|spam|legal)\b|পাসওয়ার্ড|বন্ধ করুন/i.test(
      body,
    );
  const topic = review
    ? "Review"
    : /\b(pric(?:e|ing|es)|cost|quote|estimate)\b|দাম|মূল্য/i.test(body)
      ? "Pricing"
      : /\b(book(?:ing)?|available|appointment|schedule)\b|বুকিং|সময়/i.test(body)
        ? "Booking"
        : positive
          ? "Feedback"
          : "General";
  return {
    topic,
    review,
    tone: negative ? "negative" : positive ? "positive" : "neutral",
  };
}
// Local templates never copy inbound instructions into an outgoing response.
export function suggest(topic: string, body: string) {
  const bn = /[\u0980-\u09ff]/.test(body);
  switch (topic) {
    case "Pricing":
      return bn
        ? "কোন সেবাটির দাম জানতে চান? বিস্তারিত জানালে আমরা খরচের হিসাব দিতে পারব।"
        : "Which service are you interested in? A few details will help us prepare an estimate.";
    case "Booking":
      return bn
        ? "কোন দিন ও সময় আপনার জন্য সুবিধাজনক? আমরা সময় দেখে জানাব।"
        : "What day and time would suit you? We can check availability and get back to you.";
    case "Feedback":
      return bn
        ? "অভিজ্ঞতা জানানোর জন্য ধন্যবাদ।"
        : "Thank you for taking the time to share your experience.";
    case "Review":
      return null;
    default:
      return bn
        ? "যোগাযোগ করার জন্য ধন্যবাদ। কীভাবে সাহায্য করতে পারি?"
        : "Thank you for reaching out. How can we help?";
  }
}
