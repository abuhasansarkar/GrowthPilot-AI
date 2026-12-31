import { z } from "zod";
// One email to one person. A second address would be visible to the first one.
const body = z.string().min(1).max(100000).optional();
export const emailInput = z
  .strictObject({
    to: z.email().max(254),
    subject: z
      .string()
      .trim()
      .regex(/^\P{Cc}{1,200}$/u),
    html: body,
    text: body.describe("Shown when a mail program does not display HTML."),
  })
  .refine((m) => m.html || m.text, {
    path: ["text"],
    message: "Add html or text",
    // Name every missing field at once, also when another one is wrong.
    when: ({ value }) => typeof value === "object" && value !== null,
  });
export type EmailInput = z.input<typeof emailInput>;
export const emailReceipt = z.strictObject({
  status: z.literal("sent"),
  id: z.string().describe("Message ID that the mail server knows."),
  live: z
    .boolean()
    .describe("False when it only reached the inbox of a local test system."),
});
export type EmailReceipt = z.infer<typeof emailReceipt>;
