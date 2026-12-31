import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  dayMs,
  graceDays,
  type Event,
  type Link as AnyLink,
  type Plan,
  type Service,
  type State,
} from "../contracts/billing";
import { BillingError } from "./errors";
// Polar is the seller of record. Checked against its API on 2026-12-30. See docs/providers.md.
type Env = Record<string, string | undefined>;
type Paid = Exclude<Plan, "trial">;
export const checkoutReady = (env: Env = process.env) =>
  env.BILLING_LIVE === "true" &&
  !!env.POLAR_ACCESS_TOKEN &&
  !!env.POLAR_WEBHOOK_SECRET &&
  !!env.POLAR_PRODUCT_SOLO &&
  !!env.POLAR_PRODUCT_AGENCY;
const product = (plan: Paid, env: Env = process.env) =>
  plan === "solo" ? env.POLAR_PRODUCT_SOLO : env.POLAR_PRODUCT_AGENCY;
const planOf = (id: string | null | undefined, env: Env = process.env) =>
  (["solo", "agency"] as const).find((p) => !!id && product(p, env) === id);
async function ask(path: string, body: object, method = "POST") {
  const root =
    process.env.POLAR_SANDBOX === "true"
      ? "https://sandbox-api.polar.sh/v1/"
      : "https://api.polar.sh/v1/";
  const response = await fetch(root + path, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.POLAR_ACCESS_TOKEN,
    },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  }).catch(() => null);
  if (!response?.ok) {
    await response?.body?.cancel();
    throw new BillingError(
      "The payment service did not answer" +
        (response ? " as expected (HTTP " + response.status + ")" : "") +
        ". Nothing was charged. Try again shortly.",
    );
  }
  return response.json() as Promise<unknown>;
}
// Send the customer only to a page of the payment service.
function page(raw: unknown, key: "url" | "customer_portal_url") {
  const address = z.object({ [key]: z.url() }).parse(raw)[key]!;
  const url = new URL(address);
  if (url.protocol !== "https:" || !/(^|\.)polar\.sh$/.test(url.hostname))
    throw new BillingError("The payment service sent an unexpected address.");
  return url.href;
}
export async function checkout(
  workspace: string,
  email: string,
  plan: Paid,
  back: string,
) {
  return page(
    await ask("checkouts/", {
      products: [product(plan)],
      external_customer_id: workspace,
      customer_email: email,
      metadata: { workspace, plan },
      success_url: back,
    }),
    "url",
  );
}
export async function portal(workspace: string, back: string) {
  return page(
    await ask("customer-sessions/", {
      external_customer_id: workspace,
      return_url: back,
    }),
    "customer_portal_url",
  );
}
export async function stopRenewal(subscription: string) {
  await ask(
    "subscriptions/" + encodeURIComponent(subscription),
    { cancel_at_period_end: true },
    "PATCH",
  );
}
// Standard Webhooks. Newer secrets hold a base64 key after the prefix, older ones
// are used as they are. A wrong guess only fails, so both are tried.
export function signed(
  raw: Buffer,
  headers: { id: string; at: string; signature: string },
  secret: string,
  now = Date.now(),
) {
  const at = Number(headers.at);
  if (
    !headers.id ||
    !secret ||
    !Number.isSafeInteger(at) ||
    Math.abs(now / 1000 - at) > 300
  )
    return false;
  const keys = [Buffer.from(secret)];
  if (secret.startsWith("whsec_"))
    keys.push(Buffer.from(secret.slice(6), "base64"));
  const sent = headers.signature
    .split(" ")
    .filter((s) => s.startsWith("v1,"))
    .map((s) => Buffer.from(s.slice(3), "base64"));
  return keys.some((key) => {
    if (!key.length) return false;
    const mac = createHmac("sha256", key)
      .update(headers.id + "." + headers.at + ".")
      .update(raw)
      .digest();
    return sent.some((s) => s.length === mac.length && timingSafeEqual(s, mac));
  });
}
// The message ID is text. The ledger wants a UUID, always the same for one message.
export function eventId(id: string, service: Service = "polar") {
  const h = createHash("sha256")
    .update(service + ":" + id)
    .digest("hex");
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    "8" + h.slice(13, 16),
    "8" + h.slice(17, 20),
    h.slice(20, 32),
  ].join("-");
}
const time = z.iso.datetime({ offset: true }).transform((t) => Date.parse(t));
const subscription = z.object({
  id: z.string(),
  status: z.string(),
  current_period_start: time,
  current_period_end: time,
  cancel_at_period_end: z.boolean(),
  ended_at: time.nullish(),
  product_id: z.string(),
  modified_at: time.nullish(),
  created_at: time,
  metadata: z.record(z.string(), z.unknown()).nullish(),
});
const customer = z.object({ external_id: z.string().nullish() }).nullish();
const order = z.object({
  id: z.string(),
  created_at: time,
  total_amount: z.int(),
  refunded_amount: z.int().default(0),
  refunded_tax_amount: z.int().default(0),
  currency: z.string(),
  invoice_number: z.string().nullish(),
  product_id: z.string().nullish(),
  billing_reason: z.string(),
  subscription: subscription.nullish(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
  customer,
});
const message = z.object({
  type: z.string(),
  timestamp: time,
  data: z.unknown(),
});
export type PolarEvent = { type: string; at: number; workspace: string } & (
  | { kind: "order"; data: z.infer<typeof order> }
  | { kind: "subscription"; data: z.infer<typeof subscription> }
);
// Nothing for events that do not change a plan.
export function read(raw: Buffer): PolarEvent | null {
  const {
    type,
    timestamp: at,
    data,
  } = message.parse(JSON.parse(raw.toString()));
  const orders = ["order.paid", "order.refunded"].includes(type);
  if (!orders && !type.startsWith("subscription.")) return null;
  const owner = z.object({
    metadata: z.record(z.string(), z.unknown()).nullish(),
    customer,
  });
  const { metadata, customer: buyer } = owner.parse(data);
  const workspace = z
    .uuid()
    .safeParse(buyer?.external_id ?? metadata?.workspace).data;
  if (!workspace) return null;
  return orders
    ? { type, at, workspace, kind: "order", data: order.parse(data) }
    : {
        type,
        at,
        workspace,
        kind: "subscription",
        data: subscription.parse(data),
      };
}
type Link = Pick<AnyLink, "subscription" | "at">;
// The plan that follows from what the payment service says now.
export function settle(
  old: State,
  event: PolarEvent,
  id: string,
  link?: Link,
  env: Env = process.env,
): (Event & { link: AnyLink }) | null {
  const s = event.kind === "order" ? event.data.subscription : event.data;
  if (!s) return null;
  const at = Math.max(s.modified_at ?? s.created_at, event.at);
  const plan = planOf(s.product_id, env);
  if (!plan) return null;
  const refund =
    event.kind === "order" && event.type === "order.refunded"
      ? event.data
      : null;
  const paid = event.kind === "order" && !refund ? event.data : null;
  const same = link?.subscription === s.id;
  // A late message must not undo a newer one. Its payment is still recorded.
  const late = !!link && (same ? at < link.at : !paid);
  // Money back for an earlier month leaves the current one open.
  const whole =
    !!refund &&
    refund.created_at >= s.current_period_start - dayMs &&
    refund.refunded_amount + refund.refunded_tax_amount >= refund.total_amount;
  const over = ["canceled", "unpaid", "incomplete_expired", "paused"].includes(
    s.status,
  );
  const waiting = ["incomplete", "trialing", "trial_ended"].includes(s.status);
  // A refund ends the period. Only a new payment opens it again.
  const closed =
    old.status === "refunded" && old.start === s.current_period_start;
  if (!paid && !refund && (late || waiting || closed)) return null;
  const next: State = late
    ? { ...old, sequence: old.sequence + 1 }
    : {
        plan,
        start: s.current_period_start,
        end: over
          ? Math.min(s.ended_at ?? event.at, s.current_period_end)
          : s.status === "past_due"
            ? s.current_period_start + graceDays * dayMs
            : s.current_period_end,
        offset: 0,
        next: null,
        status:
          whole || (closed && !paid)
            ? "refunded"
            : over || s.cancel_at_period_end
              ? "cancelled"
              : s.status === "past_due"
                ? "grace"
                : "active",
        sequence: old.sequence + 1,
        // Credits start again with each paid period.
        cycle: "polar:" + s.id + ":" + s.current_period_start,
      };
  const money = paid ?? refund;
  return {
    workspace: event.workspace,
    id,
    action: event.type,
    state: next,
    invoice: money
      ? {
          number:
            (refund ? "REF-" : "") +
            (money.invoice_number ?? money.id.slice(0, 13)),
          amount: refund
            ? -(refund.refunded_amount + refund.refunded_tax_amount)
            : money.total_amount,
          at: event.at,
          description: refund
            ? "Refund " + (money.invoice_number ?? "")
            : plan +
              (money.billing_reason === "subscription_cycle"
                ? " renew"
                : " confirm"),
        }
      : null,
    link: {
      service: "polar",
      ...(late && link
        ? { subscription: link.subscription, at: link.at }
        : { subscription: s.id, at }),
    },
  };
}
