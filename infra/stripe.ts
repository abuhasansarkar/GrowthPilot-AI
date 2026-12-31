import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import {
  plans,
  usd,
  type Event,
  type State,
} from "../packages/contracts/billing";
import {
  ask,
  events,
  history,
  keyMode,
  many,
  priceOf,
  settle,
  type Paid,
  type Params,
} from "../packages/providers/stripe";
import { BillingError } from "../packages/providers/errors";
// Operator commands for monthly plans at Stripe. They print IDs and results, never
// a key.
const names = ["solo", "agency"] as const;
const title = (plan: Paid) =>
  "GrowthPilot " + plan[0]!.toUpperCase() + plan.slice(1);
const price = z.object({
  id: z.string(),
  active: z.boolean(),
  currency: z.string(),
  unit_amount: z.int().nullish(),
  product: z.string(),
  recurring: z
    .object({ interval: z.string(), interval_count: z.int() })
    .nullish(),
});
type Price = z.infer<typeof price>;
const fits = (p: Price, plan: Paid) =>
  p.active &&
  p.currency === "usd" &&
  p.unit_amount === plans[plan].price &&
  p.recurring?.interval === "month" &&
  p.recurring.interval_count === 1;
const page = z.object({
  id: z.string(),
  active: z.boolean(),
  metadata: z.record(z.string(), z.string()).nullish(),
});
const endpoint = z.object({
  url: z.string(),
  status: z.string(),
  enabled_events: z.array(z.string()),
});
const domain = () => process.env.DOMAIN?.trim() ?? "";
function mode() {
  const found = keyMode();
  if (!found)
    throw Error(
      "Check STRIPE_SECRET_KEY. It starts with sk_test_, rk_test_, sk_live_ or rk_live_.",
    );
  return found;
}
async function step<T>(name: string, run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (!(e instanceof BillingError)) throw e;
    const why =
      e.status === 401
        ? "Stripe does not know this key."
        : e.status === 403
          ? "This key may not do that. Give the restricted key more permissions."
          : `Stripe answered ${e.status || "nothing"} ${e.code}`.trim() + ".";
    throw Error(`Could not ${name}. ${why}`);
  }
}
async function monthly(plan: Paid) {
  const lookup_key = `growthpilot_${plan}_monthly`;
  const { data } = await ask(many(price), "GET", "prices", {
    lookup_keys: [lookup_key],
    active: true,
  });
  const old = data[0];
  if (old && fits(old, plan)) return old;
  // Customers of a replaced price keep it. New customers get the new one.
  return ask(price, "POST", "prices", {
    currency: "usd",
    unit_amount: plans[plan].price,
    recurring: { interval: "month" },
    lookup_key,
    transfer_lookup_key: true,
    metadata: { plan },
    ...(old
      ? { product: old.product }
      : { product_data: { name: title(plan) } }),
  });
}
// Makes what is missing. Running it again changes nothing.
export async function setUpStripe(live: boolean) {
  if (mode() === "live" && !live)
    throw Error("This is a live key. Add --live if you mean it.");
  const made = await step("make the prices", async () => ({
    solo: await monthly("solo"),
    agency: await monthly("agency"),
  }));
  const features: Params = {
    customer_update: {
      enabled: true,
      allowed_updates: ["name", "address", "tax_id"],
    },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: "at_period_end" },
    subscription_update: {
      enabled: true,
      default_allowed_updates: ["price"],
      products: names.map((n) => ({
        product: made[n].product,
        prices: [made[n].id],
      })),
      // An upgrade is paid at once. A downgrade waits for the next month.
      proration_behavior: "always_invoice",
      schedule_at_period_end: {
        conditions: [{ type: "decreasing_item_amount" }],
      },
      trial_update_behavior: "continue_trial",
    },
  };
  const path = "billing_portal/configurations";
  const portal = await step("make the customer page", async () => {
    const { data } = await ask(many(page), "GET", path, {
      active: true,
      limit: 100,
    });
    const old = data.find((c) => c.metadata?.app === "growthpilot");
    return ask(page, "POST", old ? path + "/" + old.id : path, {
      features,
      metadata: { app: "growthpilot" },
      ...(domain()
        ? {
            business_profile: {
              privacy_policy_url: `https://${domain()}/privacy`,
              terms_of_service_url: `https://${domain()}/terms`,
            },
          }
        : {}),
    });
  });
  console.log(`Ready in ${mode()} mode. Put these into the settings:
STRIPE_PRICE_SOLO=${made.solo.id}
STRIPE_PRICE_AGENCY=${made.agency.id}
STRIPE_PORTAL=${portal.id}`);
  return true;
}
export async function checkStripe() {
  const wrong: string[] = [];
  console.log("Key: " + mode() + " mode");
  for (const plan of names) {
    const id = priceOf(plan),
      name = "STRIPE_PRICE_" + plan.toUpperCase();
    if (!id) {
      wrong.push(name + " is empty. Run stripe-setup.");
      continue;
    }
    const p = await step("read " + name, () =>
      ask(price, "GET", "prices/" + encodeURIComponent(id)),
    );
    if (fits(p, plan))
      console.log(`${title(plan)}: ${usd(plans[plan].price)} each month`);
    else
      wrong.push(
        `${name} is not an active price of ${usd(plans[plan].price)} each month in USD.`,
      );
  }
  const portal = process.env.STRIPE_PORTAL?.trim();
  if (!portal)
    wrong.push(
      "STRIPE_PORTAL is empty, so customers may not find how to cancel.",
    );
  else if (
    (
      await step("read STRIPE_PORTAL", () =>
        ask(
          page,
          "GET",
          "billing_portal/configurations/" + encodeURIComponent(portal),
        ),
      )
    ).active
  )
    console.log("Customer page: ready");
  else wrong.push("STRIPE_PORTAL is switched off at Stripe.");
  if (!domain())
    console.log(`No DOMAIN is set, so no webhook address was looked up. On this computer run
  stripe listen --events ${events.join(",")} --forward-to ${process.env.API_URL || "http://127.0.0.1:4000"}/v1/billing/stripe
and put the whsec_ secret that it shows into STRIPE_WEBHOOK_SECRET.`);
  else {
    const url = `https://${domain()}/v1/billing/stripe`;
    const { data } = await step("read the webhook addresses", () =>
      ask(many(endpoint), "GET", "webhook_endpoints", { limit: 100 }),
    );
    const hook = data.find((h) => h.url === url && h.status === "enabled");
    const missing = events.filter(
      (e) =>
        !hook?.enabled_events.includes(e) &&
        !hook?.enabled_events.includes("*"),
    );
    if (!hook) wrong.push("Stripe has no active webhook for " + url + ".");
    else if (missing.length)
      wrong.push("The webhook does not send " + missing.join(", ") + ".");
    else console.log("Webhook: ready");
  }
  for (const line of wrong) console.log("  " + line);
  console.log(wrong.length ? "Not ready." : "Everything here is ready.");
  return !wrong.length;
}
// For messages that never arrived, for example after a wrong webhook secret.
export async function syncStripe(
  pg: PoolClient,
  only: string | undefined,
  current: (pg: PoolClient, id: string) => Promise<State>,
  apply: (pg: PoolClient, event: Event) => Promise<void>,
) {
  mode();
  const { rows } = await pg.query<{ id: string; customer: string }>(
    `SELECT workspace_id AS id,stripe_customer AS customer FROM subscriptions
     WHERE stripe_customer IS NOT NULL AND ($1::uuid IS NULL OR workspace_id=$1) ORDER BY workspace_id`,
    [only ?? null],
  );
  let changed = 0,
    lost = 0;
  for (const { id, customer } of rows) {
    // The state is read first and held, so a message cannot slip in between.
    await pg.query("BEGIN");
    try {
      const old = await current(pg, id);
      const all = (await history(customer)).filter(
        (s) => s.metadata?.workspace === id,
      );
      const s =
        all.find((x) => !/^(canceled|incomplete)/.test(x.status)) ?? all[0];
      const { rows: known } = await pg.query(
        `SELECT s.provider_state->'link' AS link,
          array(SELECT payload->'invoice'->>'number' FROM billing_events b WHERE b.workspace_id=s.workspace_id AND payload->'invoice'<>'null') AS paid
         FROM subscriptions s WHERE s.workspace_id=$1`,
        [id],
      );
      const event =
        s &&
        settle(
          old,
          { workspace: id, subscription: s },
          randomUUID(),
          "sync",
          known[0].link ?? undefined,
          new Set(known[0].paid),
        );
      if (event) {
        await apply(pg, event);
        changed++;
        console.log(
          `${id}: ${event.state.plan}, ${event.state.status}, until ${new Date(event.state.end).toISOString().slice(0, 10)}`,
        );
      }
      await pg.query("COMMIT");
    } catch (e) {
      await pg.query("ROLLBACK");
      if (!(e instanceof BillingError)) throw e;
      lost++;
      console.log(`${id}: Stripe answered ${e.status || "nothing"} ${e.code}`);
    }
  }
  console.log(`${rows.length} customer(s) read, ${changed} plan(s) corrected.`);
  return !lost;
}
