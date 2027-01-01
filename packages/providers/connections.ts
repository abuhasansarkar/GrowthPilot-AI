import { channelFlags } from "../contracts/channels";
import { networkIds, networks, type Network } from "../contracts/demo";
import { serviceOf, type Service } from "../contracts/billing";
// Everything outside this server that the owner can switch on with settings.
// The order is the order in which it helps most.
type Env = Record<string, string | undefined>;
type Connection = {
  name: string;
  keys: string[];
  // Turned on last, after the provider has approved the app.
  flag: string;
  // Entered at the provider. A path on this server.
  addresses: { label: string; path: string }[];
  before: string;
  // One of several services for the same work. BILLING_PROVIDER picks it.
  service?: Service;
};
const oauth = "/v1/channels/callback";
const needs: Record<Network, { keys: string[]; before: string }> = {
  instagram: {
    keys: ["META_APP_ID", "META_APP_SECRET"],
    before:
      "Meta business verification and App Review for instagram_basic and instagram_content_publish.",
  },
  linkedin: {
    keys: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
    before: "LinkedIn approval of the Community Management API.",
  },
  google: {
    keys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    before:
      "Google approval of the Business Profile APIs and verification of the OAuth app.",
  },
  threads: {
    keys: ["THREADS_APP_ID", "THREADS_APP_SECRET"],
    before: "Meta App Review for threads_content_publish.",
  },
  pinterest: {
    keys: ["PINTEREST_APP_ID", "PINTEREST_APP_SECRET"],
    before:
      "Pinterest Standard access. With Trial access only you see the Pins.",
  },
};
export const connections: Connection[] = [
  {
    name: "Facebook Pages",
    keys: ["META_APP_ID", "META_APP_SECRET"],
    flag: "META_LIVE",
    addresses: [{ label: "Redirect address", path: "/v1/facebook/callback" }],
    before: "Meta business verification and App Review for Page posts.",
  },
  ...networkIds.map((n) => ({
    name: networks[n].channel,
    keys: needs[n].keys,
    flag: channelFlags[n],
    addresses: [{ label: "Redirect address", path: oauth }],
    before: needs[n].before,
  })),
  {
    name: "Search Console",
    keys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    flag: "GSC_LIVE",
    addresses: [
      { label: "Redirect address", path: "/v1/google-search/callback" },
      { label: "Google sign-in", path: "/api/auth/callback/google" },
    ],
    before: "Google verification of the OAuth app.",
  },
  {
    name: "Payments with Stripe",
    service: "stripe",
    keys: [
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "STRIPE_PRICE_SOLO",
      "STRIPE_PRICE_AGENCY",
    ],
    flag: "BILLING_LIVE",
    addresses: [{ label: "Webhook address", path: "/v1/billing/stripe" }],
    before:
      "A Stripe account in a supported country, and one trial, payment, cancellation and refund with test cards on staging.",
  },
  {
    name: "Payments with Polar",
    service: "polar",
    keys: [
      "POLAR_ACCESS_TOKEN",
      "POLAR_WEBHOOK_SECRET",
      "POLAR_PRODUCT_SOLO",
      "POLAR_PRODUCT_AGENCY",
    ],
    flag: "BILLING_LIVE",
    addresses: [{ label: "Webhook address", path: "/v1/billing/webhook" }],
    before: "Polar approval of the business and one paid test in its sandbox.",
  },
  {
    name: "Phone notifications with Expo",
    keys: ["EXPO_ACCESS_TOKEN"],
    flag: "PUSH_LIVE",
    addresses: [],
    before:
      "The phone app in both stores and enhanced push security switched on at Expo.",
  },
];
export type ConnectionState = "off" | "incomplete" | "test" | "live";
export function connectionReport(env: Env) {
  const set = (key: string) => !!env[key]?.trim();
  const chosen = connections.filter(
    (c) => !c.service || c.service === serviceOf(env),
  );
  return chosen.map((c) => {
    const missing = c.keys.filter((k) => !set(k)),
      on = env[c.flag] === "true";
    const state: ConnectionState = missing.length
      ? missing.length === c.keys.length && !on
        ? "off"
        : "incomplete"
      : on
        ? "live"
        : "test";
    return {
      ...c,
      state,
      missing,
      addresses: c.addresses.map((a) => ({
        label: a.label,
        url:
          "https://" + (env.DOMAIN?.trim() || "your-domain.example") + a.path,
      })),
    };
  });
}
// A switch that is on without its keys would fail in front of customers.
export const brokenConnections = (env: Env) =>
  connectionReport(env)
    .filter((c) => env[c.flag] === "true" && c.missing.length)
    .map((c) => ({
      name: c.flag,
      problem: "is true, but " + c.missing.join(" and ") + " is empty",
    }));
