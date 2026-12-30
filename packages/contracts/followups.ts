import { z } from "zod";
export const demoEmail = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._+-]{0,62}@example\.test$/)
  .pipe(z.email());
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
  }),
  z.strictObject({
    action: z.literal("pause"),
    revision: z.int().positive(),
    paused: z.boolean(),
  }),
  z.strictObject({ action: z.literal("stop"), ...row }),
  z.strictObject({ action: z.literal("stage"), ...row, stage }),
]);
export const choice = z.strictObject({
  workspace: z.uuid(),
  id: z.uuid(),
  action: z.enum(["confirm", "unsubscribe"]),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
export const consentText =
  "Email me about this quote and let the business track my follow-up in its CRM. I can unsubscribe at any time.";
export type FlowView = {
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
