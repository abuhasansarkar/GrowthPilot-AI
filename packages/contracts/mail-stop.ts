import { z } from "zod";
// The link at the end of an email that ends a whole series for one address.
export const stopKinds = ["report", "news"] as const;
export const stopLink = z.strictObject({
  kind: z.enum(stopKinds),
  workspace: z.uuid(),
  id: z.uuid(),
  // Random and kept with the person, so a link works even after the secrets
  // of the server were replaced.
  token: z.string().regex(/^[0-9a-f]{64}$/),
});
export type StopLink = z.infer<typeof stopLink>;
export const stopped = z.strictObject({ status: z.literal("stopped") });
