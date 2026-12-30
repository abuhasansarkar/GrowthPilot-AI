import { createHmac, randomBytes } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { dayMs, expired, type State } from "../packages/contracts/billing";
import { trial } from "../packages/providers/billing";
import {
  checkout,
  checkoutReady,
  eventId,
  portal,
  read,
  settle,
  signed,
} from "../packages/providers/polar";
const workspace = "95e5044b-aea9-485e-a92c-62051d5cf3b8";
const env = {
  BILLING_LIVE: "true",
  POLAR_ACCESS_TOKEN: "token",
  POLAR_WEBHOOK_SECRET: "secret",
  POLAR_PRODUCT_SOLO: "solo-id",
  POLAR_PRODUCT_AGENCY: "agency-id",
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const start = Date.parse("2027-01-01T00:00:00Z"),
  iso = (at: number) => new Date(at).toISOString();
const sub = (over = {}) => ({
  id: "sub-1",
  status: "active",
  created_at: iso(start),
  modified_at: iso(start),
  current_period_start: iso(start),
  current_period_end: iso(start + 31 * dayMs),
  cancel_at_period_end: false,
  product_id: "solo-id",
  ...over,
});
const event = (type: string, data: object, at = start) =>
  read(
    Buffer.from(
      JSON.stringify({
        type,
        timestamp: iso(at),
        data: { customer: { external_id: workspace }, ...data },
      }),
    ),
  )!;
const paid = (subscription: object, over = {}) => ({
  id: "0f8fad5b-d9cb-469f-a165-70867728950e",
  created_at: iso(start),
  total_amount: 4900,
  currency: "usd",
  invoice_number: "GP-0001",
  billing_reason: "subscription_create",
  subscription,
  ...over,
});
it("accepts only a fresh message with the right signature", () => {
  const raw = Buffer.from('{"a":1}'),
    now = Date.now(),
    at = String(Math.floor(now / 1000));
  const key = randomBytes(32);
  const mac = (k: Buffer) =>
    "v1," +
    createHmac("sha256", k)
      .update("m1." + at + ".")
      .update(raw)
      .digest("base64");
  const secret = "whsec_" + key.toString("base64");
  const head = { id: "m1", at, signature: "v1,AAAA " + mac(key) };
  expect(signed(raw, head, secret, now)).toBe(true);
  // Secrets from before the change are used as they are.
  const old = "whsec_plain-old-secret";
  expect(
    signed(raw, { ...head, signature: mac(Buffer.from(old)) }, old, now),
  ).toBe(true);
  expect(signed(Buffer.from('{"a":2}'), head, secret, now)).toBe(false);
  expect(signed(raw, { ...head, id: "m2" }, secret, now)).toBe(false);
  expect(signed(raw, head, secret, now + 301000)).toBe(false);
  expect(signed(raw, { ...head, signature: "" }, secret, now)).toBe(false);
  expect(signed(raw, head, "", now)).toBe(false);
  expect(eventId("m1")).toMatch(/^[0-9a-f-]{36}$/);
  expect(eventId("m1")).toBe(eventId("m1"));
  expect(eventId("m1")).not.toBe(eventId("m2"));
});
it("follows a subscription from its first payment to its end", () => {
  const go = (
    old: State,
    e: ReturnType<typeof event>,
    link?: { subscription: string; at: number },
  ) => settle(old, e, "id", link, env);
  const first = go(trial(start - dayMs), event("order.paid", paid(sub())))!;
  expect(first.state).toMatchObject({
    plan: "solo",
    status: "active",
    start,
    end: start + 31 * dayMs,
    sequence: 1,
  });
  expect(first.invoice).toMatchObject({ number: "GP-0001", amount: 4900 });
  // The same period keeps its credits. A change of plan applies at once.
  const upgrade = go(
    first.state,
    event(
      "subscription.updated",
      sub({ product_id: "agency-id", modified_at: iso(start + 1000) }),
      start + 1000,
    ),
    first.polar,
  )!;
  expect(upgrade.state).toMatchObject({
    plan: "agency",
    cycle: first.state.cycle,
  });
  expect(upgrade.invoice).toBeNull();
  // A late older message changes nothing.
  expect(
    go(
      upgrade.state,
      event("subscription.updated", sub(), start),
      upgrade.polar,
    ),
  ).toBeNull();
  const end = start + 31 * dayMs;
  const cancelled = go(
    upgrade.state,
    event(
      "subscription.canceled",
      sub({ cancel_at_period_end: true, product_id: "agency-id" }),
      start + 2000,
    ),
    upgrade.polar,
  )!;
  expect(cancelled.state).toMatchObject({ status: "cancelled", end });
  expect(expired(cancelled.state, end - 1)).toBe(false);
  const next = {
    current_period_start: iso(end),
    current_period_end: iso(end + 31 * dayMs),
    modified_at: iso(end),
  };
  const unpaid = go(
    first.state,
    event("subscription.past_due", sub({ ...next, status: "past_due" }), end),
    first.polar,
  )!;
  expect(unpaid.state).toMatchObject({ status: "grace", end: end + 3 * dayMs });
  const revoked = go(
    unpaid.state,
    event(
      "subscription.revoked",
      sub({ ...next, status: "canceled", ended_at: iso(end + dayMs) }),
      end + dayMs,
    ),
    unpaid.polar,
  )!;
  expect(expired(revoked.state, end + dayMs)).toBe(true);
  const renewed = go(
    first.state,
    event(
      "order.paid",
      paid(sub(next), {
        invoice_number: "GP-0002",
        billing_reason: "subscription_cycle",
      }),
      end,
    ),
    first.polar,
  )!;
  expect(renewed.state.cycle).not.toBe(first.state.cycle);
  expect(renewed.invoice!.description).toBe("solo renew");
});
it("closes a refunded period until the next payment", () => {
  const first = settle(
    trial(start),
    event("order.paid", paid(sub())),
    "a",
    undefined,
    env,
  )!;
  const refund = settle(
    first.state,
    event("order.refunded", paid(sub(), { refunded_amount: 4900 }), start + 5),
    "b",
    first.polar,
    env,
  )!;
  expect(refund.state.status).toBe("refunded");
  expect(refund.invoice!.amount).toBe(-4900);
  expect(
    settle(
      refund.state,
      event("subscription.updated", sub(), start + 10),
      "c",
      refund.polar,
      env,
    ),
  ).toBeNull();
  const part = settle(
    first.state,
    event("order.refunded", paid(sub(), { refunded_amount: 100 }), start + 5),
    "d",
    first.polar,
    env,
  )!;
  expect(part.state.status).toBe("active");
});
it("keeps the paid month when an older invoice is refunded", () => {
  const month = start + 31 * dayMs;
  const second = sub({
    modified_at: iso(month),
    current_period_start: iso(month),
    current_period_end: iso(month + 28 * dayMs),
  });
  const renewed = settle(
    trial(start),
    event("order.paid", paid(second, { created_at: iso(month) }), month),
    "a",
    undefined,
    env,
  )!;
  const old = event(
    "order.refunded",
    paid(second, { refunded_amount: 4900 }),
    month + 5,
  );
  const after = settle(renewed.state, old, "b", renewed.polar, env)!;
  expect(after.state).toMatchObject({
    status: "active",
    end: month + 28 * dayMs,
  });
  expect(after.invoice!.amount).toBe(-4900);
  // It does not open a month that was itself refunded.
  const closed = settle(
    { ...renewed.state, status: "refunded" },
    old,
    "c",
    renewed.polar,
    env,
  )!;
  expect(closed.state.status).toBe("refunded");
});
it("ignores what does not belong to a plan", () => {
  expect(
    read(
      Buffer.from(
        '{"type":"product.created","timestamp":"2027-01-01T00:00:00Z","data":{}}',
      ),
    ),
  ).toBeNull();
  const other = event("order.paid", paid(sub({ product_id: "other" })));
  expect(settle(trial(start), other, "x", undefined, env)).toBeNull();
  expect(checkoutReady(env)).toBe(true);
  expect(checkoutReady({ ...env, POLAR_PRODUCT_SOLO: "" })).toBe(false);
  expect(checkoutReady({ ...env, BILLING_LIVE: "false" })).toBe(false);
});
it("sends customers only to pages of the payment service", async () => {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const answer = vi.fn(async () =>
    Response.json({ url: "https://polar.sh/checkout/abc" }, { status: 201 }),
  );
  vi.stubGlobal("fetch", answer);
  expect(await checkout(workspace, "a@b.co", "solo", "https://x.co/b")).toBe(
    "https://polar.sh/checkout/abc",
  );
  const [url, init] = answer.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://api.polar.sh/v1/checkouts/");
  expect(JSON.parse(String(init.body))).toMatchObject({
    products: ["solo-id"],
    external_customer_id: workspace,
  });
  vi.stubEnv("POLAR_SANDBOX", "true");
  vi.stubGlobal("fetch", async (address: string) => {
    expect(address).toContain("https://sandbox-api.polar.sh/");
    return Response.json({ customer_portal_url: "https://evil.test/x" });
  });
  await expect(portal(workspace, "https://x.co/b")).rejects.toThrow(
    /unexpected/,
  );
  vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
  await expect(portal(workspace, "https://x.co/b")).rejects.toThrow(/HTTP 500/);
});
