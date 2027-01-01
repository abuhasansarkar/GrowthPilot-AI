import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  allowance,
  dayMs,
  expired,
  noPlan,
  paid,
  planNews,
  serviceOf,
  trialDays,
  type State,
} from "../packages/contracts/billing";
import { checkStripe, setUpStripe } from "../infra/stripe";
import { noTrial, trial } from "../packages/providers/billing";
import { brokenConnections } from "../packages/providers/connections";
import { deploymentChecks } from "../packages/providers/environment";
import {
  checkout,
  events,
  form,
  portal,
  settle,
  signed,
  stripeReady,
  type Subscription,
} from "../packages/providers/stripe";
import { StripeServer } from "./stripe-server";
const workspace = "95e5044b-aea9-485e-a92c-62051d5cf3b8";
// Put together here, so that a scan for secrets does not stop at a made-up key.
const key = (kind: string, mode: string, rest = "1234567890") =>
  [kind, mode, rest].join("_");
const env = {
  APP_ENV: "production",
  BILLING_LIVE: "true",
  STRIPE_SECRET_KEY: key("sk", "live"),
  STRIPE_WEBHOOK_SECRET: "whsec_abc",
  STRIPE_PRICE_SOLO: "price_solo",
  STRIPE_PRICE_AGENCY: "price_agency",
};
let stripe: StripeServer;
beforeEach(async () => {
  stripe = await new StripeServer().start();
  for (const [k, v] of Object.entries({
    ...env,
    APP_ENV: "local",
    STRIPE_API: stripe.url,
    STRIPE_SECRET_KEY: stripe.key,
    DOMAIN: "",
  }))
    vi.stubEnv(k, v);
});
afterEach(() => {
  stripe.stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("runs only with the right kind of key", () => {
  expect(stripeReady(env)).toBe(true);
  const test = { ...env, STRIPE_SECRET_KEY: key("rk", "test") };
  // Nobody may open a real plan with a test card, or pay on a developer's computer.
  expect(stripeReady(test)).toBe(false);
  expect(stripeReady({ ...test, APP_ENV: "staging" })).toBe(true);
  expect(stripeReady({ ...test, APP_ENV: "local" })).toBe(true);
  expect(stripeReady({ ...env, APP_ENV: "local" })).toBe(false);
  expect(stripeReady({ ...env, STRIPE_SECRET_KEY: key("pk", "live") })).toBe(
    false,
  );
  for (const name of Object.keys(env).slice(1))
    expect(stripeReady({ ...env, [name]: "" }), name).toBe(false);
  expect(serviceOf({})).toBe("stripe");
  expect(serviceOf({ BILLING_PROVIDER: "polar" })).toBe("polar");
});
it("names wrong payment settings before a deployment", () => {
  const names = (over: Record<string, string>) =>
    deploymentChecks({ ...env, DOMAIN: "app.growth.test", ...over }).map(
      (f) => f.name,
    );
  expect(names({})).toEqual([]);
  expect(names({ STRIPE_SECRET_KEY: key("sk", "test") })).toEqual([
    "STRIPE_SECRET_KEY",
  ]);
  expect(
    names({ STRIPE_SECRET_KEY: key("sk", "test"), APP_ENV: "staging" }),
  ).toEqual([]);
  expect(names({ STRIPE_SECRET_KEY: key("pk", "live") })).toEqual([
    "STRIPE_SECRET_KEY",
  ]);
  expect(names({ STRIPE_WEBHOOK_SECRET: "we_1" })).toEqual([
    "STRIPE_WEBHOOK_SECRET",
  ]);
  expect(names({ STRIPE_PRICE_SOLO: "prod_1" })).toEqual(["STRIPE_PRICE_SOLO"]);
  expect(names({ STRIPE_PRICE_AGENCY: "price_solo" })).toEqual([
    "STRIPE_PRICE_AGENCY",
  ]);
  expect(names({ BILLING_PROVIDER: "paypal" })).toContain("BILLING_PROVIDER");
  expect(brokenConnections({ ...env, STRIPE_WEBHOOK_SECRET: "" })).toEqual([
    {
      name: "BILLING_LIVE",
      problem: "is true, but STRIPE_WEBHOOK_SECRET is empty",
    },
  ]);
});
it("writes nested forms and checks signatures as documented", () => {
  expect(
    form({ a: { b: [{ c: 1 }, { c: true }] }, d: "x&y", e: ["z"] }),
  ).toEqual([
    ["a[b][0][c]", "1"],
    ["a[b][1][c]", "true"],
    ["d", "x&y"],
    ["e[0]", "z"],
  ]);
  const raw = Buffer.from('{"id":"evt_1"}'),
    now = 1798700000;
  const mac = (secret: string) =>
    createHmac("sha256", secret).update(`${now}.{"id":"evt_1"}`).digest("hex");
  const check = (header: string, at = now * 1000) =>
    signed(raw, header, "whsec_new", at);
  expect(check(`t=${now},v1=${mac("whsec_new")}`)).toBe(true);
  // While the secret is being replaced, both signatures come along.
  expect(
    check(`t=${now},v1=${mac("whsec_old")},v1=${mac("whsec_new")},v0=ab`),
  ).toBe(true);
  expect(check(`t=${now},v1=${mac("whsec_old")}`)).toBe(false);
  expect(check(`t=${now},v0=${mac("whsec_new")}`)).toBe(false);
  expect(check(`t=${now + 1},v1=${mac("whsec_new")}`)).toBe(false);
  expect(check(`t=${now},v1=${mac("whsec_new")}`, (now + 301) * 1000)).toBe(
    false,
  );
  expect(check(`v1=${mac("whsec_new")}`)).toBe(false);
  expect(signed(raw, `t=${now},v1=${mac("")}`, "", now * 1000)).toBe(false);
});
it("sends customers only to pages of Stripe", async () => {
  vi.stubEnv("STRIPE_API", "https://evil.test");
  const open = (url: string) => {
    vi.stubGlobal("fetch", async (address: string) => {
      // The other address is for a test server on this computer only.
      expect(address).toMatch(/^https:\/\/api\.stripe\.com\/v1\//);
      return Response.json({ url });
    });
    return portal("cus_1", "https://app.test/b");
  };
  expect(await open("https://billing.stripe.com/p/session?secret=1")).toBe(
    "https://billing.stripe.com/p/session?secret=1",
  );
  for (const url of [
    "https://evil.test/",
    "http://billing.stripe.com/",
    "https://stripe.com.evil.test/",
    "",
  ])
    await expect(open(url), url).rejects.toThrow(/unexpected address/);
});
it("repeats a request without doing its work twice", async () => {
  const keys: string[] = [];
  const answers = [
    () => Promise.reject(Error("reset")),
    async () =>
      Response.json({ url: "https://checkout.stripe.com/c/pay/cs_1" }),
  ];
  vi.stubGlobal("fetch", (_: string, init: RequestInit) => {
    keys.push((init.headers as Record<string, string>)["Idempotency-Key"]!);
    return answers.shift()!();
  });
  await checkout(workspace, "cus_1", "solo", 7, "https://app.test/b");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  // A refusal is final and is not sent again. It never quotes the answer.
  let calls = 0;
  vi.stubGlobal("fetch", async () => {
    calls++;
    return Response.json(
      { error: { code: "parameter_invalid", message: "secret detail" } },
      { status: 400 },
    );
  });
  await expect(portal("cus_1", "https://app.test/b")).rejects.toMatchObject({
    status: 400,
    code: "parameter_invalid",
    message: expect.not.stringContaining("secret detail"),
  });
  expect(calls).toBe(1);
});
const start = Date.parse("2027-01-01T00:00:00Z");
const sub = (over: object = {}, price = "price_solo", meta?: string) =>
  ({
    id: "sub_1",
    status: "active",
    created: start,
    cancel_at_period_end: false,
    items: {
      data: [
        {
          price: {
            id: price,
            unit_amount: 4900,
            metadata: meta ? { plan: meta } : {},
          },
          current_period_start: start,
          current_period_end: start + 31 * dayMs,
        },
      ],
    },
    latest_invoice: {
      id: "in_1",
      number: "GP-1",
      status: "paid",
      amount_paid: 4900,
      created: start,
    },
    ...over,
  }) as Subscription;
const go = (old: State, s: Subscription, link?: object, now = start) =>
  settle(
    old,
    { workspace, subscription: s },
    "id",
    "test",
    link as never,
    new Set(),
    now,
    env,
  );
const link = { service: "stripe", subscription: "sub_1", at: start };
it("reads the plan from the price, also from a replaced one", () => {
  const old = trial(start - dayMs);
  expect(old.end - old.start).toBe(trialDays * dayMs);
  expect(go(old, sub())!.state.plan).toBe("solo");
  expect(go(old, sub({}, "price_2026", "agency"))!.state.plan).toBe("agency");
  expect(go(old, sub({}, "price_of_something_else"))).toBeNull();
});
it("follows a change of plan and a cancellation during the trial", () => {
  const old = trial(start),
    end = start + 7 * dayMs;
  const free = { status: "trialing", trial_end: end, latest_invoice: null };
  const chosen = go(old, sub(free))!;
  expect(chosen.state).toMatchObject({ plan: "trial", next: "solo", end });
  const other = go(chosen.state, sub(free, "price_agency"), link)!;
  expect(other.state).toMatchObject({ plan: "trial", next: "agency" });
  // The customer page uses the date, older subscriptions use the flag.
  for (const how of [{ cancel_at: end }, { cancel_at_period_end: true }])
    expect(go(chosen.state, sub({ ...free, ...how }), link)!.state).toEqual({
      ...chosen.state,
      next: null,
      sequence: 2,
    });
});
it("keeps a newer subscription apart from an older one", () => {
  const paid = go(trial(start), sub())!;
  const newer = { ...link, subscription: "sub_2", at: start + dayMs };
  // The end of the old one says nothing about the new one.
  expect(
    go(
      paid.state,
      sub({
        status: "canceled",
        ended_at: start + dayMs,
        latest_invoice: null,
      }),
      newer,
    ),
  ).toBeNull();
  expect(go(paid.state, sub({ latest_invoice: null }), newer)).toBeNull();
});
it("gives no days for a first payment that has not arrived", () => {
  const over: State = { ...trial(start - 30 * dayMs), sequence: 1 };
  const open = { status: "open", id: "in_1", amount_paid: 0, created: start };
  const waiting = go(over, sub({ latest_invoice: open }))!;
  expect(waiting.state).toEqual({ ...over, sequence: 2 });
  expect(waiting.invoice).toBeNull();
  expect(go(waiting.state, sub(), link)!.state.status).toBe("active");
});
it("sets up Stripe once and finds what is missing", async () => {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((l: string) => {
    lines.push(l);
  });
  vi.stubEnv("STRIPE_SECRET_KEY", key("sk", "live"));
  await expect(setUpStripe(false)).rejects.toThrow(/live key/);
  vi.stubEnv("STRIPE_SECRET_KEY", "nonsense");
  await expect(setUpStripe(false)).rejects.toThrow(/STRIPE_SECRET_KEY/);
  vi.stubEnv("STRIPE_SECRET_KEY", key("sk", "test", "unknown_key"));
  await expect(setUpStripe(false)).rejects.toThrow(/does not know this key/);
  vi.stubEnv("STRIPE_SECRET_KEY", stripe.key);
  await setUpStripe(false);
  const first = lines.splice(0).join("\n");
  await setUpStripe(false);
  expect(lines.splice(0).join("\n")).toBe(first);
  for (const line of first.split("\n").slice(1)) {
    const [name, value] = line.split("=");
    vi.stubEnv(name!, value);
  }
  const [page] = [...stripe.portals.values()];
  expect(stripe.portals.size).toBe(1);
  expect(page.features).toMatchObject({
    subscription_cancel: { enabled: "true", mode: "at_period_end" },
    subscription_update: { trial_update_behavior: "continue_trial" },
  });
  expect(await checkStripe()).toBe(true);
  expect(lines.splice(0).join("\n")).toContain("stripe listen --events");
  vi.stubEnv("DOMAIN", "app.growth.test");
  expect(await checkStripe()).toBe(false);
  stripe.hooks.push({
    url: "https://app.growth.test/v1/billing/stripe",
    status: "enabled",
    enabled_events: events.slice(1),
  });
  lines.length = 0;
  expect(await checkStripe()).toBe(false);
  expect(lines.join("\n")).toContain("does not send " + events[0]);
  stripe.hooks[0]!.enabled_events = ["*"];
  expect(await checkStripe()).toBe(true);
  // A price that differs from our own pages is found before a customer sees it.
  stripe.prices.solo.unit_amount = 5900;
  expect(await checkStripe()).toBe(false);
  expect(lines.join("\n")).not.toContain(stripe.key);
});
it("keeps a renewing plan open while its payment is confirmed", () => {
  const end = trialDays * dayMs,
    chosen: State = { ...trial(0), next: "solo" };
  // Nothing was chosen, so the trial ends to the minute.
  expect(expired(trial(0), end)).toBe(true);
  expect(expired(chosen, end + 59 * 60000)).toBe(false);
  expect(expired(chosen, end + 61 * 60000)).toBe(true);
  const active: State = {
    ...chosen,
    plan: "solo",
    next: null,
    status: "active",
  };
  expect(expired(active, end + 59 * 60000)).toBe(false);
  for (const status of ["cancelled", "grace"] as const)
    expect(expired({ ...active, status }, end)).toBe(true);
  expect(expired({ ...active, status: "refunded" }, 1)).toBe(true);
});
it("gives an account one trial with one workspace, and more once it pays", () => {
  const now = Date.now(),
    at = (state: State | null, id = "a") => ({
      id,
      name: "Harbor Wash",
      state,
    }),
    solo = { ...trial(now), plan: "solo", status: "active" } as const;
  expect(allowance(false, [])).toMatchObject({
    next: "trial",
    workspace: null,
  });
  // The trial does not come back with a new workspace.
  expect(allowance(true, [])).toMatchObject({ next: "plan", workspace: null });
  for (const state of [
    null,
    trial(now),
    trial(now - 8 * dayMs),
    { ...trial(now), next: "solo" },
    { ...solo, status: "refunded" },
    { ...solo, status: "cancelled", end: now - 1 },
    noTrial(now),
  ] as (State | null)[])
    expect(allowance(true, [at(state)])).toMatchObject({
      next: "none",
      workspace: { id: "a", name: "Harbor Wash" },
    });
  for (const status of ["active", "grace", "cancelled"] as const)
    expect(
      allowance(true, [at(null), at({ ...solo, status }, "b")]),
    ).toMatchObject({ next: "plan", workspace: null });
  expect(
    allowance(true, [at({ ...trial(now), next: "solo" })]).message,
  ).toContain("Start it today in Billing");
});
it("keeps a workspace without a trial closed until it is paid for", () => {
  const now = Date.now(),
    state = noTrial(now);
  expect(noPlan(state)).toBe(true);
  expect(expired(state)).toBe(true);
  expect(noPlan(trial(now))).toBe(false);
  expect(noPlan(trial(now - 30 * dayMs))).toBe(false);
  // It had no trial, so nobody hears that one has ended.
  expect(planNews(state, false, String)).toEqual([]);
  const solo = { ...state, plan: "solo", status: "active" } as const;
  expect(paid({ ...solo, end: now + dayMs })).toBe(true);
  expect(noPlan(solo)).toBe(false);
});
it("knows what the owner has to hear about a plan, and when", () => {
  const day = (at: number) => "day " + at / dayMs;
  const news = (over: Partial<State> = {}, renews = false) =>
    planNews({ ...trial(0), ...over }, renews, day).map((n) => [
      n.kind,
      n.from / dayMs,
      n.text,
    ]);
  expect(news()).toEqual([
    [
      "plan_ended",
      7,
      "Your free trial has ended. Nothing is deleted. Choose a plan in Billing to go on.",
    ],
    [
      "plan_ending",
      5,
      "Your free trial ends on day 7. Choose a plan in Billing to keep working.",
    ],
  ]);
  // Somebody who chose a plan hears the price and not that the work stops.
  expect(news({ next: "agency" }, true)[1]).toEqual([
    "plan_ending",
    5,
    "Your free trial ends on day 7. The Agency plan starts then for $149.00 a month.",
  ]);
  const solo = { plan: "solo", status: "active", end: 30 * dayMs } as const;
  // A plan that renews by itself needs no reminder. One paid by invoice does.
  expect(news(solo, true).map(([kind]) => kind)).toEqual(["plan_ended"]);
  expect(news(solo)[1]![2]).toBe(
    "Your Solo plan ends on day 30. Renew it in Billing to keep working.",
  );
  expect(news({ ...solo, status: "cancelled" })[1]![1]).toBe(28);
  expect(news({ ...solo, status: "grace", end: 33 * dayMs }, true)[1]).toEqual([
    "plan_payment",
    30,
    "Update the card in Billing before day 33 to keep the Solo plan.",
  ]);
  expect(news({ ...solo, start: 5 * dayMs, status: "refunded" })).toEqual([
    [
      "plan_ended",
      5,
      "Your Solo plan has ended. Nothing is deleted. Choose a plan in Billing to go on.",
    ],
  ]);
});
