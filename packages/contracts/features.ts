import { z } from "zod";
// Parts that need settings on the server. A page hides what is false.
export const features = z.strictObject({
  followups: z.boolean(),
  crm: z.boolean(),
  reports: z.boolean(),
  inbox: z.boolean(),
  pilot: z.boolean(),
});
export type Features = z.infer<typeof features>;
