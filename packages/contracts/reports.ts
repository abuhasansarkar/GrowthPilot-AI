import { z } from "zod";
export const reportPlan = z.strictObject({
  active: z.boolean(),
  revision: z.int().nonnegative(),
  weekday: z.int().min(0).max(6),
  clock: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
export const metrics = z.strictObject({
  quotes: z.int().nonnegative(),
  confirmations: z.int().nonnegative(),
  withdrawals: z.int().nonnegative(),
  updates: z.int().nonnegative(),
});
export type Plan = z.infer<typeof reportPlan>;
export type Digest = {
  from: string;
  to: string;
  timezone: string;
  counts: z.infer<typeof metrics>;
};
export type ReportView = {
  plan: Plan;
  timezone: string;
  next: string | null;
  issue: string | null;
  preview: Digest;
  history: Digest[];
};
