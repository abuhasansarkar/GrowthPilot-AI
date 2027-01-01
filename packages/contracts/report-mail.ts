import { z } from "zod";
import type { ReportContent } from "./office";
// A client report that goes out every week by email.
export const reportPeople = 5;
export const mailPlan = z.strictObject({
  revision: z.int().nonnegative(),
  active: z.boolean(),
  weekday: z.int().min(0).max(6),
  clock: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  note: z.string().trim().max(500),
  sales: z.boolean(),
  people: z
    .array(
      z
        .email()
        .max(254)
        .transform((v) => v.toLowerCase()),
    )
    .max(reportPeople)
    .refine((v) => new Set(v).size === v.length),
});
export type MailPlan = z.infer<typeof mailPlan>;
export const mailCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("save"), plan: mailPlan }),
  z.strictObject({ action: z.literal("now"), revision: z.int().positive() }),
]);
export type MailCommand = z.infer<typeof mailCommand>;
const time = z.iso.datetime().nullable();
export const mailDesk = z.strictObject({
  plan: mailPlan,
  timezone: z.string(),
  next: time,
  last: time,
  issue: z.string().nullable(),
  // Everybody who got or stopped the report, with the last email.
  history: z.array(
    z.strictObject({ email: z.string(), sent: time, stopped: time }),
  ),
});
export type MailDesk = z.infer<typeof mailDesk>;
// A week in which nothing happened is not worth an email.
export const emptyReport = (c: ReportContent) =>
  !c.posts.length &&
  !c.visits &&
  !c.leads &&
  !c.search?.clicks &&
  !c.search?.impressions &&
  !c.sales?.some((s) => s.net);
const shortDay = (value: string) =>
  new Date(value.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
export const safe = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function reportEmail(
  c: ReportContent,
  link: { url: string; until: string },
  stop: string,
) {
  const range = shortDay(c.from) + " to " + shortDay(c.to);
  const n = (v: number) => v.toLocaleString("en-US");
  // A number that nobody measured is left out. It is not a zero.
  const rows: [string, string][] = [
    ["Posts published", n(c.posts.length)],
    ...(c.visits === null ? [] : [["Website visits", n(c.visits)] as const]),
    ...(c.leads === null ? [] : [["Requests", n(c.leads)] as const]),
    ...(c.search
      ? [["Google Search clicks", n(c.search.clicks)] as const]
      : []),
  ].map(([a, b]) => [a!, b!]);
  const intro = "Here is the week from " + range + ".",
    until = "The link works until " + shortDay(link.until) + ".",
    why =
      "You get this email every week because " +
      c.brand.name +
      " added your address.";
  const demo = c.simulated ? "Demo report. Some numbers are test data." : "";
  return {
    subject: c.business + ": marketing report, " + range,
    text: [
      "Hello,",
      intro,
      demo,
      c.note,
      rows.map(([a, b]) => a + ": " + b).join("\n"),
      "Read the full report:\n" + link.url + "\n" + until,
      [c.brand.name, c.brand.contact].filter(Boolean).join("\n"),
      why + " Stop these emails: " + stop,
    ]
      .filter(Boolean)
      .join("\n\n"),
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f3f6f5;font-family:Arial,Helvetica,sans-serif;color:#17312e"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:100%;background:#ffffff;border-radius:12px;overflow:hidden"><tr><td style="background:${c.brand.accent};color:#ffffff;padding:22px 26px">${c.brand.name === c.business ? "" : `<div style="font-size:14px">${safe(c.brand.name)}</div>`}<div style="font-size:21px;font-weight:bold">${safe(c.business)}</div></td></tr><tr><td style="padding:22px 26px;font-size:16px;line-height:1.5"><p style="margin:0 0 14px">Hello,</p><p style="margin:0 0 14px">${intro}</p>${demo && `<p style="margin:0 0 14px"><b>${demo}</b></p>`}${c.note && `<p style="margin:0 0 14px;white-space:pre-line">${safe(c.note)}</p>`}<table width="100%" cellpadding="0" cellspacing="0" style="font-size:16px">${rows.map(([a, b]) => `<tr><td style="padding:9px 0;border-top:1px solid #dfe7e5">${a}</td><td align="right" style="padding:9px 0;border-top:1px solid #dfe7e5"><b>${b}</b></td></tr>`).join("")}</table><p style="margin:22px 0 8px"><a href="${safe(link.url)}" style="display:inline-block;background:${c.brand.accent};color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Read the full report</a></p><p style="margin:0;font-size:14px;color:#52696b">${until}</p>${c.brand.contact && `<p style="margin:18px 0 0">${safe(c.brand.contact)}</p>`}</td></tr></table><p style="max-width:560px;font-size:13px;line-height:1.5;color:#52696b">${safe(why)}<br><a href="${safe(stop)}" style="color:#52696b">Stop these emails</a></p></td></tr></table></body></html>`,
  };
}
