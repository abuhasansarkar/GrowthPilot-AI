import { z } from "zod";
import { email, line, paragraph } from "./leads";
import { safe } from "./report-mail";
import { seasonOf, tradeOf, trades } from "./trades";
// Emails to people who were customers and agreed to hear from the business.
// Rules of the FTC, checked on 2027-01-01: a true sender and subject, a postal
// address, a clear word that it is advertising, and a way to stop on one page.
// https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business
export const kinds = {
  season: "Seasonal reminder",
  back: "It has been a while",
  recommend: "Ask for a recommendation",
  own: "My own text",
} as const;
export type Kind = keyof typeof kinds;
export const audiences = {
  all: "Everybody who agreed",
  recent: "Had a job in the last six months",
  away: "No job for a year or longer",
} as const;
export type Audience = keyof typeof audiences;
export const ways = {
  form: "In the quote form",
  person: "In person",
  phone: "On the phone",
  email: "By email",
  paper: "On paper",
} as const;
export type Way = keyof typeof ways;
const keys = <T extends object>(v: T) =>
  z.enum(Object.keys(v) as [Extract<keyof T, string>]);
const day = 86400000;
// Two weeks without another email, so nobody is flooded.
export const rest = 14 * day;
export const mostPeople = 500;
export const setup = z.strictObject({
  name: line(60),
  reply: email,
  address: paragraph(200).min(10),
});
export type Setup = z.infer<typeof setup>;
// A leftover brace would reach the customer as it is.
const closed = (v: string) => !/[{}]/.test(v.replaceAll("{name}", ""));
export const letter = z.strictObject({
  kind: keys(kinds),
  audience: keys(audiences),
  // "Re:" would pretend that there was a conversation.
  subject: line(120)
    .refine((v) => !/^(?:re|fwd?)\s*:/i.test(v))
    .refine(closed),
  body: paragraph(3000).min(20).refine(closed),
  button: z
    .strictObject({
      label: line(40),
      url: z
        .url({ protocol: /^https$/ })
        .max(500)
        .refine((v) => {
          const url = URL.canParse(v) && new URL(v);
          return url && !url.username && !url.password;
        }),
    })
    .nullable(),
});
export type Letter = z.infer<typeof letter>;
const change = { id: z.uuid(), revision: z.int().positive() };
export const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("setup"),
    revision: z.int().nonnegative(),
    setup,
  }),
  // The owner confirms that this person said yes, and how.
  z.strictObject({
    action: z.literal("agree"),
    customer: z.uuid(),
    how: z.enum(["person", "phone", "email", "paper"]),
  }),
  z.strictObject({ action: z.literal("withdraw"), customer: z.uuid() }),
  z.strictObject({
    action: z.literal("save"),
    id: z.uuid(),
    // Zero for a new draft.
    revision: z.int().nonnegative(),
    letter,
  }),
  z.strictObject({ action: z.literal("delete"), ...change }),
  z.strictObject({ action: z.literal("test"), ...change }),
  // The number that the owner saw. Another number means that the list changed.
  z.strictObject({
    action: z.literal("send"),
    ...change,
    people: z.int().positive(),
  }),
  z.strictObject({ action: z.literal("resume"), ...change }),
  z.strictObject({ action: z.literal("cancel"), ...change }),
]);
export type Command = z.infer<typeof command>;
const count = z.int().nonnegative(),
  time = z.iso.datetime();
export const person = z.strictObject({
  customer: z.uuid(),
  name: z.string(),
  email: z.string(),
  // "none" has not said anything. "stopped" pressed the link in an email.
  state: z.enum(["agreed", "none", "stopped", "blocked"]),
  how: keys(ways).nullable(),
  agreed: time.nullable(),
  lastJob: z.iso.date().nullable(),
  lastMail: time.nullable(),
});
export type Person = z.infer<typeof person>;
export const desk = z.strictObject({
  business: z.string(),
  service: z.string(),
  month: z.int().min(0).max(11),
  // "local" keeps every email on this computer. "off" sends none.
  sending: z.enum(["live", "local", "off"]),
  // Emails that leave in one hour at most. Null while nothing leaves for real.
  hourly: z.int().nullable(),
  revision: count,
  setup: setup.nullable(),
  people: z.array(person),
  // How many would get an email now, and how many had one a short time ago.
  audiences: z.strictObject({
    all: z.strictObject({ ready: count, resting: count }),
    recent: z.strictObject({ ready: count, resting: count }),
    away: z.strictObject({ ready: count, resting: count }),
  }),
  letters: z.array(
    z.strictObject({
      ...change,
      state: z.enum(["draft", "sending", "paused", "sent", "cancelled"]),
      letter,
      issue: z.string().nullable(),
      created: time,
      started: time.nullable(),
      waiting: count,
      sent: count,
      failed: count,
      skipped: count,
    }),
  ),
});
export type Desk = z.infer<typeof desk>;
export const inAudience = (
  p: Pick<Person, "lastJob">,
  audience: Audience,
  now: number,
) => {
  if (audience === "all") return true;
  if (!p.lastJob) return false;
  const age = now - Date.parse(p.lastJob + "T12:00:00Z");
  return audience === "recent" ? age <= 183 * day : age >= 365 * day;
};
export const resting = (p: Pick<Person, "lastMail">, now: number) =>
  !!p.lastMail && now - Date.parse(p.lastMail) < rest;
// The people who get this email now. One address gets it once.
export function choose(people: Person[], audience: Audience, now: number) {
  const seen = new Set<string>();
  const fits = people.filter((p) => {
    if (p.state !== "agreed" || !inAudience(p, audience, now)) return false;
    const key = p.email.toLowerCase();
    return !seen.has(key) && !!seen.add(key);
  });
  return {
    ready: fits.filter((p) => !resting(p, now)),
    resting: fits.filter((p) => resting(p, now)),
  };
}
// Only a plain first name is used. Anything else would look like a mistake.
export function greet(name: string) {
  const word = name.trim().split(/\s+/)[0] ?? "";
  return /^\p{Lu}[\p{L}'’-]{1,20}$/u.test(word) ? word : "there";
}
export const fillName = (text: string, name: string) =>
  text.replaceAll("{name}", () => greet(name));
// Starting points without promises or prices. The owner changes them.
export function start(
  kind: Kind,
  c: { business: string; service: string; month: number },
): Pick<Letter, "subject" | "body"> {
  const service = c.service.toLowerCase() || "our work";
  if (kind === "season") {
    const topic = trades[tradeOf(c.service)].seasons[seasonOf(c.month)]!;
    return {
      subject: topic.title,
      body:
        "Hi {name},\n\n" +
        topic.text +
        "\n\nIf you would like us to take a look, answer this email.",
    };
  }
  if (kind === "back")
    return {
      subject: "Does anything need doing?",
      body: "Hi {name},\n\nIt has been a while since we worked for you. If something needs attention, answer this email and tell us what you see. A photo helps.\n\nIf everything is fine, keep this email for later.",
    };
  if (kind === "recommend")
    return {
      subject: "Do you know somebody who needs " + service + "?",
      body:
        "Hi {name},\n\nThank you again for choosing " +
        c.business +
        ".\n\nIf you know somebody who is looking for " +
        service +
        ", please pass this email on. They can answer it, and we take it from there.",
    };
  return { subject: "", body: "Hi {name},\n\n" };
}
export const reason = (name: string) =>
  "This is advertising from " + name + ". You agreed to get these emails.";
export function newsEmail(
  l: Letter,
  s: Setup,
  who: { name: string; stop: string },
) {
  const body = fillName(l.body, who.name),
    subject = fillName(l.subject, who.name);
  const why = reason(s.name);
  const button = l.button;
  // Many people write the name as the first line of the address as well.
  const address = s.address.startsWith(s.name + "\n")
    ? s.address.slice(s.name.length + 1)
    : s.address;
  return {
    subject,
    text: [
      body,
      button && button.label + ":\n" + button.url,
      s.name + "\n" + address,
      why + " Stop these emails: " + who.stop,
    ]
      .filter(Boolean)
      .join("\n\n"),
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f3f6f5;font-family:Arial,Helvetica,sans-serif;color:#17312e"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:100%;background:#ffffff;border-radius:12px"><tr><td style="padding:26px;font-size:16px;line-height:1.55"><p style="margin:0 0 18px;font-size:18px;font-weight:bold">${safe(s.name)}</p>${body
      .split(/\n{2,}/)
      .map(
        (p) => `<p style="margin:0 0 14px;white-space:pre-line">${safe(p)}</p>`,
      )
      .join(
        "",
      )}${button ? `<p style="margin:22px 0 8px"><a href="${safe(button.url)}" style="display:inline-block;background:#0b6b5f;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">${safe(button.label)}</a></p>` : ""}</td></tr></table><p style="max-width:560px;font-size:13px;line-height:1.5;color:#52696b">${safe(s.name)}<br><span style="white-space:pre-line">${safe(address)}</span><br><br>${safe(why)}<br><a href="${safe(who.stop)}" style="color:#52696b">Stop these emails</a></p></td></tr></table></body></html>`,
  };
}
