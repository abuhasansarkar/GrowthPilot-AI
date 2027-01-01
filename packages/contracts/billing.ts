import { z } from "zod";
export const plans = {
  trial: { price: 0, credits: 12 },
  solo: { price: 4900, credits: 24 },
  agency: { price: 14900, credits: 72 },
};
export type Plan = keyof typeof plans;
export const dayMs = 86400000;
// Free, once for each account, with one workspace and without a card.
export const trialDays = 7;
// Access goes on this long after a failed payment.
export const graceDays = 3;
export const eraseDays = 7;
// The owner hears about the end of a plan this long before it.
export const warnDays = 2;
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
  link?: Link;
};
// Who takes the money. The owner of the server picks one.
export const partners = { stripe: "Stripe", polar: "Polar" } as const;
export type Service = keyof typeof partners;
export const serviceOf = (env: Record<string, string | undefined>): Service =>
  env.BILLING_PROVIDER?.trim() === "polar" ? "polar" : "stripe";
export type Link = { service: Service; subscription: string; at: number };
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
  /\/(billing(\/checkout|\/portal|\/start)?|access|render|disconnect|revoke|pause|cancel|close)$/.test(
    path,
  );
export const purchase = z.strictObject({
  plan: z.enum(["solo", "agency"]),
  // Pay today and get the credits of the plan, without the rest of the trial.
  today: z.boolean().optional(),
});
export type View = {
  state: State;
  used: number;
  checkout: Checkout | null;
  readonly: boolean;
  // The plan renews by itself through the payment service.
  subscribed: boolean;
  // There is something to manage there, also after a cancellation.
  linked: boolean;
  invoices: Invoice[];
  deletion: string | null;
  // Older requests were only recorded, so they have no date.
  erases: string | null;
  events: { id: string; action: string; outcome: string; sequence: number }[];
  cost: number;
};
// A plan that renews by itself stays open while its payment is confirmed.
// Otherwise a post that is due in that minute would be stopped.
export const closes = (s: State) =>
  s.end -
  s.offset +
  (s.status === "active" || (s.status === "trial" && s.next) ? 3600000 : 0);
export function expired(s: State, now = Date.now()) {
  return s.status === "refunded" || now >= closes(s);
}
// A plan that somebody pays for, and that still runs.
export const paid = (s: State, now = Date.now()) =>
  s.plan !== "trial" && !expired(s, now);
// The account had its trial in another workspace, so this one starts with a plan.
export const noPlan = (s: State) => s.plan === "trial" && s.end <= s.start;
// What an account may do next. "trial": its first workspace, free for seven days.
// "plan": another workspace, which needs a plan of its own. "none": first a plan
// for the workspace that it already has.
export type Allowance = {
  next: "trial" | "plan" | "none";
  workspace: { id: string; name: string } | null;
  message: string;
};
export function allowance(
  used: boolean,
  owned: { id: string; name: string; state: State | null }[],
): Allowance {
  if (!owned.length || owned.some((w) => w.state && paid(w.state)))
    return {
      next: used ? "plan" : "trial",
      workspace: null,
      message: used
        ? "Your account has already used its free trial, so this workspace starts with a plan. You choose it in the next step."
        : "Your free trial starts with this workspace. It lasts " +
          trialDays +
          " days, covers one workspace and needs no card.",
    };
  const { id, name, state } = owned[0]!;
  const chosen = state?.status === "trial" && state.next && !expired(state);
  return {
    next: "none",
    workspace: { id, name },
    message: chosen
      ? "The free trial covers one workspace. Your plan for " +
        name +
        " starts after the trial. Start it today in Billing to add more workspaces now."
      : "The free trial covers one workspace. Choose a plan for " +
        name +
        ", then you can add more workspaces.",
  };
}
export const planName = (plan: Plan) =>
  plan === "trial"
    ? "free trial"
    : plan[0]!.toUpperCase() + plan.slice(1) + " plan";
// The reason that an automation gives when it stops itself.
export const planStop = (then: string) =>
  "The plan has ended. Choose one in Billing, then " + then + ".";
// What the owner has to hear about the plan, from when and until when.
export type PlanNews = {
  kind: "plan_ending" | "plan_payment" | "plan_ended";
  from: number;
  until: number;
  text: string;
};
export function planNews(
  s: State,
  renews: boolean,
  date: (at: number) => string,
): PlanNews[] {
  // Nothing began here, so nothing can end.
  if (noPlan(s)) return [];
  const end = s.end - s.offset,
    name = planName(s.plan),
    day = date(end);
  const news: PlanNews[] = [
    {
      kind: "plan_ended",
      from: s.status === "refunded" ? s.start : closes(s),
      // A plan that ended long ago is no news.
      until: s.status === "refunded" ? Infinity : closes(s) + 3 * dayMs,
      text:
        "Your " +
        name +
        " has ended. Nothing is deleted. Choose a plan in Billing to go on.",
    },
  ];
  if (s.status === "refunded") return news;
  if (s.status === "grace")
    news.push({
      kind: "plan_payment",
      from: end - graceDays * dayMs,
      until: end,
      text:
        "Update the card in Billing before " +
        day +
        " to keep the " +
        name +
        ".",
    });
  else if (s.next && s.next !== "trial" && s.status === "trial")
    news.push({
      kind: "plan_ending",
      from: end - warnDays * dayMs,
      until: end,
      text:
        "Your free trial ends on " +
        day +
        ". The " +
        planName(s.next) +
        " starts then for " +
        usd(plans[s.next].price) +
        " a month.",
    });
  else if (!renews)
    news.push({
      kind: "plan_ending",
      from: end - warnDays * dayMs,
      until: end,
      text:
        "Your " +
        name +
        " ends on " +
        day +
        (s.plan === "trial"
          ? ". Choose a plan in Billing to keep working."
          : ". Renew it in Billing to keep working."),
    });
  return news;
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
