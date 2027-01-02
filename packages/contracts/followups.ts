import { z } from "zod";
export const demoEmail = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._+-]{0,62}@example\.test$/)
  .pipe(z.email());
// Nobody owns these names, so such an email would only come back.
const unowned =
  /[@.](?:test|example|invalid|localhost|example\.(?:com|net|org))$/;
export const customerEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email())
  .refine((a) => !unowned.test(a), "Use a real address.");
// Takes the place of an address that the workspace may no longer keep.
export const removedEmail = (id: string) =>
  "removed-" + id + "@removed.invalid";
export const isRemoved = (email: string) => email.endsWith("@removed.invalid");
// Every email names the business and lets the customer answer it.
export const sender = z.strictObject({
  replyTo: customerEmail,
  address: z
    .string()
    .trim()
    .min(10)
    .max(200)
    .regex(/^\P{Cc}+$/u),
});
export const realSignup = z.strictObject({
  email: customerEmail,
  optIn: z.literal(true),
});
// Two fields that a form tool can add. Every other field is still ignored.
export const formFields = ["followup_email", "followup_consent"] as const;
const agreed = ["true", "yes", "on", "1", "accepted", "checked"];
export function formSignup(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const found = Object.fromEntries(
    Object.entries(body).map(([name, value]) => [
      name
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_"),
      value as unknown,
    ]),
  );
  const [email, consent] = formFields.map((name) => found[name]);
  if (!agreed.includes(String(consent).trim().toLowerCase())) return null;
  const parsed = realSignup.safeParse({ email, optIn: true });
  return parsed.success ? parsed.data : null;
}
export const signup = z.strictObject({
  email: demoEmail,
  optIn: z.literal(true),
});
export const steps = z
  .array(
    z.strictObject({
      subject: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .regex(/^[^\r\n\u0000]+$/),
      body: z.string().trim().min(1).max(1800),
      minutes: z.int().min(0).max(43200),
    }),
  )
  .min(1)
  .max(3)
  .refine(
    (list) => list.slice(1).every((s) => s.minutes >= 1),
    "Allow at least one minute between emails.",
  );
export type Steps = z.infer<typeof steps>;
export const initial: Steps = [
  {
    subject: "Thanks for your quote request",
    body: "We received your request. What would you like us to cover in your estimate?",
    minutes: 0,
  },
  {
    subject: "A quick follow-up on your request",
    body: "Do you still need an estimate? Reply with a convenient time to discuss the details.",
    minutes: 1440,
  },
];
export const stage = z.enum(["new", "contacted", "won", "lost"]);
const row = { id: z.uuid(), revision: z.int().positive() };
export const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("save"),
    revision: z.int().nonnegative(),
    active: z.boolean(),
    steps,
    sender: sender.optional(),
  }),
  z.strictObject({
    action: z.literal("pause"),
    revision: z.int().positive(),
    paused: z.boolean(),
  }),
  z.strictObject({ action: z.literal("stop"), ...row }),
  z.strictObject({ action: z.literal("stage"), ...row, stage }),
  // Ends the follow-up and removes the address for good.
  z.strictObject({ action: z.literal("erase"), ...row }),
]);
export const contactPage = 100;
export const contactQuery = z.strictObject({
  before: z.uuid().optional(),
  find: z.string().trim().max(100).optional(),
});
export const choice = z.strictObject({
  workspace: z.uuid(),
  id: z.uuid(),
  action: z.enum(["confirm", "unsubscribe"]),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
// What a mail program sends after "Unsubscribe" (RFC 8058).
export const oneClickForm = z.object({
  "List-Unsubscribe": z.literal("One-Click"),
});
export const consentText =
  "Email me about this quote and let the business track my follow-up in its CRM. I can unsubscribe at any time.";
export type FlowView = {
  // Real customers and real emails. False in the local demo.
  live: boolean;
  sender: z.infer<typeof sender> | null;
  // Send it back as "before" to read older contacts.
  next: string | null;
  active: boolean;
  steps: Steps;
  revision: number;
  contacts: {
    id: string;
    revision: number;
    email: string;
    status: string;
    sent: number;
    total: number;
    due: string;
    confirmed: boolean;
    stage: z.infer<typeof stage> | null;
    version: number;
    history: { at: string; event: string }[];
  }[];
};
export type MailCommand = z.infer<typeof command>;
