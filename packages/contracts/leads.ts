import { z } from "zod";
import { cell } from "./insights";
// Quote requests of visitors, from the public form to the won job.
export const states = ["new", "answered", "won", "lost", "spam"] as const;
export type State = (typeof states)[number];
export const stateNames: Record<State, string> = {
  new: "Waiting for your answer",
  answered: "Answered",
  won: "Won",
  lost: "Not won",
  spam: "Spam",
};
// How a customer found the business. The visitor picks one of these.
export const sources = {
  google: "Google search or Maps",
  social: "Facebook or Instagram",
  friend: "Someone recommended you",
  returning: "I have been a customer before",
  seen: "I saw your van, sign or work nearby",
  ai: "ChatGPT or another AI assistant",
  ad: "An ad",
  other: "Something else",
} as const;
export type Source = keyof typeof sources;
export const source = z.enum(Object.keys(sources) as [Source]);
// The same list in the words of the owner.
export const sourceNames: Record<Source, string> = {
  google: "Google search or Maps",
  social: "Facebook or Instagram",
  friend: "Recommended by someone",
  returning: "Customer before",
  seen: "Saw a van, sign or job",
  ai: "AI assistant",
  ad: "An ad",
  other: "Something else",
};
const control = /^[^\p{Cc}]*$/u;
export const line = (max: number) =>
  z.string().trim().min(1).max(max).regex(control, "Use one line.");
export const paragraph = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/);
// Written the way people write it. Only the number of digits is checked.
export const phone = z
  .string()
  .trim()
  .max(40)
  .regex(/^\+?[\d\s().\-/]{6,}(?:\s?(?:x|ext\.?)\s?\d{1,6})?$/i)
  .refine((v) => {
    const digits = v.replace(/\D/g, "").length;
    return digits >= 7 && digits <= 20;
  });
// What a telephone app understands.
export const dial = (value: string) => {
  const [number = "", extension] = value.split(/\s?(?:x|ext\.?)\s?/i);
  return (
    (number.trim().startsWith("+") ? "+" : "") +
    number.replace(/\D/g, "") +
    (extension ? "," + extension : "")
  );
};
export const email = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
export const setup = z.strictObject({
  intro: paragraph(300),
  services: z
    .array(line(60))
    .min(1)
    .max(12)
    .refine((v) => new Set(v.map((s) => s.toLowerCase())).size === v.length),
  thanks: paragraph(300).min(1),
  // Shown to people in a hurry. Empty means no number.
  call: phone.nullable(),
  photo: z.boolean(),
});
export type Setup = z.infer<typeof setup>;
export const firstSetup = (service?: string | null): Setup => ({
  intro: "Tell us what you need and we will get back to you.",
  services: service?.trim()
    ? [service.trim().slice(0, 60), "Something else"]
    : ["General question"],
  thanks: "Thank you. We have your request and will contact you soon.",
  call: null,
  photo: true,
});
// The largest picture in the message, after the browser has made it smaller.
export const photoLimit = 700000;
const part = z.string().max(200);
export const submission = z
  .strictObject({
    token: z.string().max(120),
    name: line(80),
    email: email.nullable(),
    phone: phone.nullable(),
    service: line(60),
    area: z.string().trim().max(80).regex(control),
    message: paragraph(2000),
    heard: source.nullable(),
    photo: z.base64().max(photoLimit).nullable(),
    // Emails later on. Nobody has to agree to get a quote.
    news: z.boolean().default(false),
    // People never see this field. Programs that fill in every field do.
    company_site: z.string().max(200),
    utm: z
      .strictObject({
        source: part,
        medium: part,
        campaign: part,
        content: part,
      })
      .nullable(),
  })
  .refine((v) => v.email || v.phone, {
    path: ["phone"],
    message: "Add a phone number or an email address.",
  });
export type Submission = z.input<typeof submission>;
export const publicForm = z.strictObject({
  business: z.string(),
  locale: z.string(),
  setup,
  token: z.string(),
  // The business sends emails to customers, so the form may ask for it.
  news: z.boolean(),
});
export type PublicForm = z.infer<typeof publicForm>;
export const received = z.strictObject({ status: z.literal("received") });
const change = { id: z.uuid(), revision: z.int().positive() };
export const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("form"),
    revision: z.int().nonnegative(),
    active: z.boolean(),
    setup,
  }),
  // The old address stops at once.
  z.strictObject({
    action: z.literal("replace"),
    revision: z.int().positive(),
  }),
  z.strictObject({
    action: z.literal("move"),
    ...change,
    state: z.enum(states),
    // USD cents. Only a won job has a value.
    value: z.int().positive().max(999999999999).nullable(),
  }),
  z.strictObject({
    action: z.literal("customer"),
    ...change,
    segment: z.enum(["B2B", "B2C"]),
  }),
  z.strictObject({ action: z.literal("erase"), ...change }),
  // Somebody called or came by. The owner has already talked to this person.
  z.strictObject({
    action: z.literal("add"),
    day: z.iso.date(),
    name: line(80),
    phone: phone.nullable(),
    email: email.nullable(),
    service: line(60),
    area: z.string().trim().max(80).regex(control),
    message: paragraph(2000),
    heard: source.nullable(),
  }),
]);
// How far back a call can be added.
export const addDays = 31;
export type Command = z.infer<typeof command>;
const time = z.iso.datetime();
export const lead = z.strictObject({
  ...change,
  state: z.enum(states),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  service: z.string(),
  area: z.string(),
  message: z.string(),
  heard: source.nullable(),
  // The post that brought the visitor, when the address named one.
  post: z.strictObject({ title: z.string(), channel: z.string() }).nullable(),
  photo: z.boolean(),
  // Agreed to emails later on.
  news: z.boolean(),
  // Typed in by the owner after a call or a visit.
  manual: z.boolean(),
  value: z.int().nullable(),
  customer: z.uuid().nullable(),
  received: time,
  answered: time.nullable(),
  erased: z.boolean(),
});
export type Lead = z.infer<typeof lead>;
export const desk = z.strictObject({
  // The list that the items belong to.
  state: z.enum(states),
  form: z.strictObject({
    revision: z.int(),
    active: z.boolean(),
    setup,
    url: z.string().nullable(),
    script: z.string(),
  }),
  counts: z.strictObject(
    Object.fromEntries(states.map((s) => [s, z.int()])) as Record<
      State,
      z.ZodInt
    >,
  ),
  // Half of the answered requests of the last 90 days got an answer within this time.
  typicalMinutes: z.int().nullable(),
  items: z.array(lead),
  nextCursor: z.uuid().nullable(),
});
export type Desk = z.infer<typeof desk>;
export const view = z.strictObject({
  state: z.enum(states).default("new"),
  cursor: z.uuid().optional(),
  id: z.uuid().optional(),
  // A part of a name, a number, an address or the text. The counts follow it.
  find: z.string().trim().max(80).optional(),
});
// A row for each request, for a spreadsheet. Spam stays out.
export const sheetLimit = 5000;
export function sheet(rows: Lead[], local: (time: string) => string) {
  const lines: (string | number | null)[][] = [
    [
      "Received",
      "Name",
      "Phone",
      "Email",
      "Service",
      "Area",
      "Message",
      "State",
      "Job value (USD)",
      "Found you through",
      "Agreed to emails",
      "Answered",
    ],
  ];
  for (const r of rows)
    lines.push([
      local(r.received),
      r.erased ? "Erased" : r.name,
      r.phone,
      r.email,
      r.service,
      r.area,
      r.message,
      stateNames[r.state],
      r.value === null ? null : r.value / 100,
      r.heard ? sourceNames[r.heard] : null,
      r.news ? "Yes" : "No",
      r.answered && local(r.answered),
    ]);
  // The mark at the start tells Excel that names can hold any letter.
  return "\ufeff" + lines.map((l) => l.map(cell).join(",")).join("\r\n");
}
// Which steps the cards offer.
export const moves: Record<State, State[]> = {
  new: ["answered", "won", "lost", "spam"],
  answered: ["new", "won", "lost"],
  won: ["answered", "lost"],
  lost: ["answered", "won"],
  spam: ["new"],
};
// Every step can also be undone, so the way back is open too.
export const canMove = (from: State, to: State) =>
  moves[from].includes(to) || moves[to].includes(from);
// The owner is told again while nobody has answered.
const hour = 3600000;
export const reminders = [hour, 24 * hour, 72 * hour];
export const waitingFor = (ms: number) => {
  const hours = Math.max(1, Math.round(ms / hour)),
    days = Math.round(hours / 24);
  return hours < 24
    ? hours + (hours === 1 ? " hour" : " hours")
    : days + (days === 1 ? " day" : " days");
};
export const minutes = (n: number) =>
  n < 1 ? "Under a minute" : n < 60 ? n + " min" : waitingFor(n * 60000);
export const ago = (received: string, now: number) => {
  const minutes = Math.max(0, Math.floor((now - Date.parse(received)) / 60000));
  return minutes < 1
    ? "just now"
    : minutes < 60
      ? minutes + (minutes === 1 ? " minute" : " minutes")
      : waitingFor(minutes * 60000);
};
// Middle value, so one forgotten request does not hide the others.
export const median = (values: number[]) => {
  if (!values.length) return null;
  const list = [...values].sort((a, b) => a - b),
    half = list.length >> 1;
  return Math.round(
    list.length % 2 ? list[half]! : (list[half - 1]! + list[half]!) / 2,
  );
};
// Advertising for other websites is the usual junk in such forms.
export const looksLikeSpam = (
  v: Pick<Submission, "message" | "name" | "company_site">,
  seconds: number,
) =>
  !!v.company_site ||
  seconds < 2 ||
  /https?:|www\./i.test(v.name) ||
  (v.message.match(/https?:\/\/|www\.|\[url/gi)?.length ?? 0) > 2;
