import { z } from "zod";
export const plans = {
  trial: { price: 0, credits: 12 },
  solo: { price: 4900, credits: 24 },
  agency: { price: 14900, credits: 72 },
};
export type Plan = keyof typeof plans;
export const dayMs = 86400000;
export const eraseDays = 7;
export const usd = (cents: number) => "$" + (cents / 100).toFixed(2);
export type State = {
  plan: Plan;
  start: number;
  end: number;
  offset: number;
  next: Plan | null;
  status: "trial" | "active" | "grace" | "cancelled" | "refunded";
  sequence: number;
  cycle: string;
};
export type Invoice = {
  number: string;
  amount: number;
  at: number;
  description: string;
};
export type Event = {
  workspace: string;
  id: string;
  state: State;
  invoice: Invoice | null;
  action: string;
  // The subscription at the payment service that this state came from.
  polar?: { subscription: string; at: number };
};
export type Checkout = {
  id: string;
  plan: "solo" | "agency";
  amount: number;
  expires: number;
  sequence: number;
};
export const operation = z.strictObject({
  delay: z.boolean().optional(),
  action: z.enum([
    "checkout",
    "confirm",
    "cancel",
    "renew",
    "downgrade",
    "fail",
    "expire",
    "refund",
    "replay",
    "reconcile",
    "delete",
    "keep",
    "support",
  ]),
  plan: z.enum(["solo", "agency"]).optional(),
  checkout: z.uuid().optional(),
  event: z.uuid().optional(),
  sequence: z.int().nonnegative(),
});
export type Action = z.infer<typeof operation>;
// What an owner may still do after the plan has ended.
export const openAfterEnd = (path: string) =>
  /\/(billing(\/checkout|\/portal)?|access|render|disconnect|revoke|pause|cancel|close)$/.test(
    path,
  );
export const purchase = z.strictObject({ plan: z.enum(["solo", "agency"]) });
export type View = {
  state: State;
  used: number;
  checkout: Checkout | null;
  readonly: boolean;
  // The plan renews by itself through the payment service.
  subscribed: boolean;
  invoices: Invoice[];
  deletion: string | null;
  // Older requests were only recorded, so they have no date.
  erases: string | null;
  events: { id: string; action: string; outcome: string; sequence: number }[];
  cost: number;
};
export function expired(s: State, now = Date.now()) {
  return s.status === "refunded" || now + s.offset >= s.end;
}
export function price(s: State, to: "solo" | "agency", now = Date.now()) {
  if (expired(s, now) || s.plan === "trial") return plans[to].price;
  return Math.max(
    0,
    Math.ceil(
      ((plans[to].price - plans[s.plan].price) * (s.end - now - s.offset)) /
        (s.end - s.start),
    ),
  );
}
