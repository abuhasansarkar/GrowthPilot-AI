import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  dayMs,
  graceDays,
  type Event,
  type Link,
  type Plan,
  type State,
} from "../contracts/billing";
import { BillingError } from "./errors";
// Monthly plans through Stripe. The fields were checked against its published API
// description on 2026-12-31. See docs/providers.md.
export const version = "2026-12-16.endive";
type Env = Record<string, string | undefined>;
export type Paid = Exclude<Plan, "trial">;
const set = (env: Env, name: string) => env[name]?.trim() ?? "";
export const keyMode = (env: Env = process.env) =>
  /^(?:sk|rk)_(test|live)_\w{8,}$/.exec(set(env, "STRIPE_SECRET_KEY"))?.[1] as
    "test" | "live" | undefined;
// Test cards must not open plans for customers, and a developer's computer
// must not move real money.
export const wrongMode = (env: Env = process.env) =>
  (env.APP_ENV === "production" && keyMode(env) === "test") ||
  (env.APP_ENV === "local" && keyMode(env) === "live");
export const stripeReady = (env: Env = process.env) =>
  env.BILLING_LIVE === "true" &&
  !!keyMode(env) &&
  !wrongMode(env) &&
  ["STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_SOLO", "STRIPE_PRICE_AGENCY"].every(
    (name) => !!set(env, name),
  );
export const priceOf = (plan: Paid, env: Env = process.env) =>
  set(env, plan === "solo" ? "STRIPE_PRICE_SOLO" : "STRIPE_PRICE_AGENCY");
// A local copy may talk to a test server instead.
const local = (env: Env) =>
  env.APP_ENV === "local" &&
  /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(set(env, "STRIPE_API"))
    ? set(env, "STRIPE_API")
    : "";
type Value = string | number | boolean | Value[] | { [name: string]: Value };
export type Params = { [name: string]: Value };
// Stripe reads forms. A nested value becomes a[b][0]=c.
export function form(value: Value, name = ""): [string, string][] {
  return typeof value === "object"
    ? Object.entries(value).flatMap(([k, v]) =>
        form(v, name ? `${name}[${k}]` : k),
      )
    : [[name, String(value)]];
}
const failure = z.object({
  error: z.object({ code: z.string().optional(), type: z.string().optional() }),
});
export async function ask<T>(
  shape: z.ZodType<T>,
  method: "GET" | "POST",
  path: string,
  params: Params = {},
  // The same key never does the same thing twice, so a request can be repeated.
  once: string = randomUUID(),
): Promise<T> {
  const env = process.env,
    body = new URLSearchParams(form(params)).toString();
  const url =
    (local(env) || "https://api.stripe.com") +
    "/v1/" +
    path +
    (method === "GET" && body ? "?" + body : "");
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: "Bearer " + set(env, "STRIPE_SECRET_KEY"),
        "Stripe-Version": version,
        ...(method === "POST"
          ? {
              "Content-Type": "application/x-www-form-urlencoded",
              "Idempotency-Key": once,
            }
          : {}),
      },
      ...(method === "POST" ? { body } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    }).catch(() => null);
    const answer = await response?.json().catch(() => null);
    if (response?.ok) {
      const read = shape.safeParse(answer);
      if (read.success) return read.data;
      throw new BillingError(
        "The payment service sent an unexpected answer. Nothing was charged.",
        response.status,
      );
    }
    const status = response?.status ?? 0;
    if (attempt === 1 && (!status || status === 429 || status >= 500)) continue;
    const { code = "", type = "" } =
      failure.safeParse(answer).data?.error ?? {};
    throw new BillingError(
      "The payment service did not answer" +
        (status ? " as expected (HTTP " + status + ")" : "") +
        ". Nothing was charged. Try again shortly.",
      status,
      code || type,
    );
  }
}
const one = z.object({ id: z.string() });
export const many = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item) });
// Stripe sends either the ID or the whole object.
const ref = z.union([z.string(), one.transform((o) => o.id)]);
const seconds = z.int().transform((s) => s * 1000);
const words = z.record(z.string(), z.string()).nullish();
const invoice = z.object({
  id: z.string(),
  number: z.string().nullish(),
  status: z.string().nullish(),
  amount_paid: z.int(),
  billing_reason: z.string().nullish(),
  created: seconds,
  status_transitions: z.object({ paid_at: seconds.nullish() }).nullish(),
  parent: z
    .object({
      subscription_details: z.object({ subscription: ref }).nullish(),
    })
    .nullish(),
});
const subscription = z.object({
  id: z.string(),
  status: z.string(),
  created: seconds,
  metadata: words,
  trial_end: seconds.nullish(),
  cancel_at: seconds.nullish(),
  cancel_at_period_end: z.boolean(),
  ended_at: seconds.nullish(),
  schedule: ref.nullish(),
  items: many(
    z.object({
      price: z.object({
        id: z.string(),
        unit_amount: z.int().nullish(),
        metadata: words,
      }),
      current_period_start: seconds,
      current_period_end: seconds,
    }),
  ),
  latest_invoice: z.union([invoice, z.string()]).nullish(),
});
export type Subscription = z.infer<typeof subscription>;
export type Invoice = z.infer<typeof invoice>;
// Send the customer only to a page of the payment service.
function page(raw: { url?: string | null }) {
  const url = URL.canParse(raw.url ?? "") ? new URL(raw.url!) : null;
  if (
    !url ||
    !(
      (url.protocol === "https:" && /\.stripe\.com$/.test(url.hostname)) ||
      url.origin === local(process.env)
    )
  )
    throw new BillingError("The payment service sent an unexpected address.");
  return url.href;
}
const place = z.object({ url: z.string().nullish() });
export async function createCustomer(
  workspace: string,
  email: string,
  old: string | null,
) {
  const { id } = await ask(
    one,
    "POST",
    "customers",
    { email, metadata: { workspace } },
    // Two clicks at once make one customer.
    "customer-" +
      createHash("sha256")
        .update([workspace, email, old ?? ""].join("\n"))
        .digest("hex"),
  );
  return id;
}
// The subscriptions of a customer that have not ended.
export async function running(customer: string) {
  const { data } = await ask(many(subscription), "GET", "subscriptions", {
    customer,
    limit: 100,
    expand: ["data.latest_invoice"],
  });
  return data.filter((s) => !/^incomplete/.test(s.status));
}
// Every subscription of a customer, the newest first.
export const history = async (customer: string) =>
  (
    await ask(many(subscription), "GET", "subscriptions", {
      customer,
      status: "all",
      limit: 100,
      expand: ["data.latest_invoice"],
    })
  ).data.sort((a, b) => b.created - a.created);
// An older open page could still be paid and would then charge twice.
export async function closePages(customer: string) {
  const { data } = await ask(many(one), "GET", "checkout/sessions", {
    customer,
    status: "open",
    limit: 100,
  });
  await Promise.all(
    data.map((s) => ask(one, "POST", "checkout/sessions/" + s.id + "/expire")),
  );
}
export async function checkout(
  workspace: string,
  customer: string,
  plan: Paid,
  // Days of the trial that are left. The first payment follows after them.
  free: number,
  back: string,
  now = Date.now(),
) {
  return page(
    await ask(place, "POST", "checkout/sessions", {
      mode: "subscription",
      customer,
      client_reference_id: workspace,
      line_items: [{ price: priceOf(plan), quantity: 1 }],
      payment_method_collection: "always",
      // Customers pay the price that our own pages show.
      adaptive_pricing: { enabled: false },
      subscription_data: {
        metadata: { workspace },
        ...(free
          ? {
              trial_period_days: free,
              trial_settings: {
                end_behavior: { missing_payment_method: "cancel" },
              },
            }
          : {}),
      },
      // The days above are counted from now, so the page may not stay open for long.
      expires_at: Math.floor(now / 1000) + 3600,
      success_url: back + "?paid=1",
      cancel_url: back,
    }),
  );
}
export async function portal(customer: string, back: string) {
  const configuration = set(process.env, "STRIPE_PORTAL");
  return page(
    await ask(place, "POST", "billing_portal/sessions", {
      customer,
      return_url: back,
      ...(configuration ? { configuration } : {}),
    }),
  );
}
const at = (id: string) => "subscriptions/" + encodeURIComponent(id);
export const load = (id: string) =>
  ask(subscription, "GET", at(id), { expand: ["latest_invoice"] });
// Ends the trial and takes the first payment. If the card is refused, Stripe
// changes nothing and the trial goes on.
export async function startNow(id: string) {
  try {
    return await ask(subscription, "POST", at(id), {
      trial_end: "now",
      proration_behavior: "none",
      payment_behavior: "error_if_incomplete",
      expand: ["latest_invoice"],
    });
  } catch (e) {
    if (!(e instanceof BillingError)) throw e;
    // Without an answer nobody knows here whether the card was charged.
    throw new BillingError(
      e.status === 402
        ? "The card was refused, so your trial goes on. Check the card under Manage subscription."
        : "The payment service did not confirm the payment. Open this page again in a few minutes before you try once more.",
      e.status,
      e.code,
    );
  }
}
export async function stopRenewal(id: string) {
  const s = await load(id);
  if (["canceled", "incomplete_expired"].includes(s.status)) return;
  // A planned change of plan would refuse the cancellation.
  if (s.schedule)
    await ask(one, "POST", "subscription_schedules/" + s.schedule + "/release");
  await ask(one, "POST", at(id), { cancel_at_period_end: true });
}
// Stripe-Signature: t=time,v1=signature. While a secret is being replaced there
// is one v1 for each of the two.
export function signed(
  raw: Buffer,
  header: string,
  secret: string,
  now = Date.now(),
) {
  const parts = header.split(",").map((p) => p.trim().split("=", 2));
  const time = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (
    !secret ||
    !/^\d{1,12}$/.test(time) ||
    Math.abs(now / 1000 - Number(time)) > 300
  )
    return false;
  const mac = createHmac("sha256", secret)
    .update(time + ".")
    .update(raw)
    .digest();
  return parts.some(([k, v = ""]) => {
    if (k !== "v1" || !/^[0-9a-f]{64}$/.test(v)) return false;
    return timingSafeEqual(Buffer.from(v, "hex"), mac);
  });
}
// What Stripe has to send us. The setup guide and the check use the same list.
export const events = [
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
  "charge.refunded",
];
const message = z.object({
  id: z.string(),
  type: z.string(),
  livemode: z.boolean(),
  created: seconds,
  data: z.object({
    object: z.looseObject({ id: z.string() }),
    previous_attributes: z.looseObject({}).nullish(),
  }),
});
export type Message = z.infer<typeof message>;
// Nothing for messages that do not change a plan.
export function read(raw: Buffer, env: Env = process.env): Message | null {
  const m = message.parse(JSON.parse(raw.toString()));
  return events.includes(m.type) && m.livemode === (keyMode(env) === "live")
    ? m
    : null;
}
export type Refund = { invoice: Invoice; amount: number; whole: boolean };
export type Facts = {
  workspace: string;
  subscription: Subscription;
  // The invoice that the message is about.
  invoice?: Invoice;
  refund?: Refund;
};
const charge = z.object({
  payment_intent: ref.nullish(),
  amount_refunded: z.int(),
  refunded: z.boolean(),
});
// A message only says where to look. Messages can arrive late and in any order, so
// the plan always follows from what Stripe answers now.
export async function facts(m: Message): Promise<Facts | null> {
  const { object, previous_attributes: before } = m.data;
  let bill: Invoice | undefined, refund: Refund | undefined;
  let id: string | undefined;
  if (m.type.startsWith("customer.subscription.")) id = object.id;
  else {
    let number = object.id;
    if (m.type === "charge.refunded") {
      const c = charge.parse(object);
      if (!c.payment_intent) return null;
      const { data } = await ask(
        many(z.object({ invoice: ref })),
        "GET",
        "invoice_payments",
        {
          payment: { type: "payment_intent", payment_intent: c.payment_intent },
          limit: 1,
        },
      );
      if (!data[0]) return null;
      number = data[0].invoice;
      bill = await ask(invoice, "GET", "invoices/" + number);
      const earlier = z.int().safeParse(before?.amount_refunded).data ?? 0;
      refund = {
        invoice: bill,
        amount: c.amount_refunded - earlier,
        whole: c.refunded,
      };
    } else bill = await ask(invoice, "GET", "invoices/" + number);
    id = bill.parent?.subscription_details?.subscription;
  }
  if (!id) return null;
  const s = await load(id);
  // The account may also sell other things.
  const workspace = z.uuid().safeParse(s.metadata?.workspace).data;
  return workspace
    ? {
        workspace,
        subscription: s,
        ...(refund ? { refund } : bill ? { invoice: bill } : {}),
      }
    : null;
}
// A price that was replaced keeps its plan for the customers who still pay it.
function planOf(price: Subscription["items"]["data"][0]["price"], env: Env) {
  const names = ["solo", "agency"] as const;
  return (
    names.find((p) => priceOf(p, env) === price.id) ??
    names.find((p) => p === price.metadata?.plan)
  );
}
const hour = 3600000;
// The plan that follows from what Stripe says now. Nothing if all is recorded.
export function settle(
  old: State,
  { workspace, subscription: s, invoice: named, refund }: Facts,
  id: string,
  action: string,
  link?: Link,
  recorded: ReadonlySet<string> = new Set(),
  now = Date.now(),
  env: Env = process.env,
): Event | null {
  const item = s.items.data[0],
    plan = item && planOf(item.price, env);
  if (!item || !plan) return null;
  const { current_period_start: start, current_period_end: end } = item;
  const latest =
    typeof s.latest_invoice === "object" ? s.latest_invoice : undefined;
  const cycle = "stripe:" + s.id + ":" + start;
  const ends =
    s.cancel_at_period_end || (s.cancel_at != null && s.cancel_at <= end);
  const over = ["canceled", "unpaid", "paused", "incomplete_expired"].includes(
    s.status,
  );
  const same = link?.subscription === s.id;
  // An ended or older subscription must not touch the one that replaced it.
  const other =
    link?.service === "stripe" && !same && (over || s.created < link.at);
  const known = old.cycle === cycle;
  // Stripe opens the next period up to an hour before it takes the money.
  const paid =
    known || (latest?.status === "paid" && latest.created >= start - hour);
  let next: State = { ...old, offset: 0 };
  if (other || s.status === "incomplete") next = old;
  else if (known && old.status === "refunded")
    // Only a new payment opens a refunded period again.
    next = old;
  else if (over)
    next = {
      ...next,
      next: null,
      status: old.status === "refunded" ? "refunded" : "cancelled",
      end: Math.min(old.end, s.ended_at ?? now),
    };
  else if (s.status === "trialing")
    next = {
      plan: "trial",
      start: old.plan === "trial" ? old.start : start,
      end: s.trial_end ?? end,
      offset: 0,
      next: ends ? null : plan,
      status: "trial",
      sequence: old.sequence,
      cycle: old.plan === "trial" ? old.cycle : cycle,
    };
  else if (s.status === "past_due")
    next = {
      ...next,
      plan: known ? plan : old.plan,
      status: "grace",
      end: (latest?.created ?? start) + graceDays * dayMs,
    };
  else if (paid)
    next = {
      plan,
      start,
      end,
      offset: 0,
      next: null,
      status: ends ? "cancelled" : "active",
      sequence: old.sequence,
      cycle,
    };
  // The new period has begun, but its payment is still on the way.
  else if (same)
    next = { ...next, end: Math.max(old.end, start + graceDays * dayMs) };
  if (
    refund?.whole &&
    next.cycle === cycle &&
    refund.invoice.created >= start - hour &&
    (refund.invoice.billing_reason !== "subscription_update" ||
      refund.invoice.amount_paid >= (item.price.unit_amount ?? Infinity))
  )
    next = { ...next, status: "refunded", next: null };
  // Several refunds of one invoice are several entries.
  let back = "REF-" + (refund?.invoice.number ?? refund?.invoice.id);
  for (let n = 2, first = back; recorded.has(back); n++) back = first + "-" + n;
  const bill = refund ? undefined : (named ?? latest);
  const number = bill?.number ?? bill?.id ?? "";
  const money =
    refund && refund.amount > 0
      ? {
          number: back,
          amount: -refund.amount,
          at: now,
          description: "Refund " + (refund.invoice.number ?? ""),
        }
      : bill?.status === "paid" && bill.amount_paid > 0 && !recorded.has(number)
        ? {
            number,
            amount: bill.amount_paid,
            at: bill.status_transitions?.paid_at ?? bill.created,
            description:
              plan +
              (bill.billing_reason === "subscription_cycle" &&
              old.plan !== "trial"
                ? " renew"
                : " confirm"),
          }
        : null;
  const target: Link = other
    ? link
    : { service: "stripe", subscription: s.id, at: s.created };
  if (!money && isDeepStrictEqual(next, old) && isDeepStrictEqual(target, link))
    return null;
  return {
    workspace,
    id,
    action,
    state: { ...next, sequence: old.sequence + 1 },
    invoice: money,
    link: target,
  };
}
