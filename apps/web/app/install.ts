import { channelFlags } from "../../../packages/contracts/channels";
import { networkIds, networks } from "../../../packages/contracts/demo";
import { platformIds, platforms } from "../../../packages/contracts/website";
import { partners, serviceOf } from "../../../packages/contracts/billing";
import { en } from "./en";
// What this installation may say about itself. Read on the server for each request.
export function install() {
  const env = process.env;
  return {
    live: !!env.APP_ENV && env.APP_ENV !== "local",
    invite: env.SIGNUP_MODE !== "open",
    facebook: env.META_LIVE === "true",
    // Plan channels that this server can publish to by itself.
    publishes: [
      "WordPress",
      ...(env.META_LIVE === "true" ? ["Facebook"] : []),
      ...networkIds
        .filter((n) => env[channelFlags[n]] === "true")
        .map((n) => networks[n].channel as string),
    ],
    // Emails to past customers. The local preview shows them with its test inbox.
    letters:
      !env.APP_ENV ||
      env.APP_ENV === "local" ||
      env.CUSTOMER_MAIL_LIVE === "true",
    checkout: env.BILLING_LIVE === "true",
    // The payment service by name.
    partner: partners[serviceOf(env)] as string,
    support: env.SUPPORT_EMAIL ?? "",
    company: env.LEGAL_NAME ?? "",
    address: env.LEGAL_ADDRESS ?? "",
    reviewed: env.LEGAL_REVIEWED === "true",
  };
}
export type Install = ReturnType<typeof install>;
const list = (names: string[]) =>
  names.length < 2
    ? names.join("")
    : names.slice(0, -1).join(", ") + " and " + names.at(-1);
const sites = platformIds.map((p) => platforms[p].name);
type Pair = readonly [string, string];
const swap = (items: readonly (readonly string[])[], changes: Pair[]) =>
  items.map((item) => {
    const change = changes.find(([question]) => question === item[0]);
    return change ? [item[0]!, change[1]] : item;
  });
// The local preview says that it is a preview. A live server describes what it does.
export function texts(s: Install) {
  if (!s.live) return en;
  const social = s.publishes.slice(1);
  const all = social.length === networkIds.length + 1;
  return {
    ...en,
    channelsText:
      "Write once from the same source, then adjust each post for the channel it goes to.",
    plansText: s.checkout
      ? "The trial needs no card. Paid plans renew each month until you cancel."
      : "The trial needs no card. Paid plans are billed by invoice.",
    questions: [
      ...en.questions.slice(0, -1),
      [
        "Which channels can it publish to?",
        "Websites built with " +
          list(sites) +
          (social.length ? ", and " + list(social) : "") +
          "." +
          (all
            ? ""
            : " For the other channels you download the approved caption and image and post them yourself."),
      ],
    ],
    pricing: {
      ...en.pricing,
      questions: swap(en.pricing.questions, [
        [
          "Can I change plans later?",
          s.checkout
            ? "Yes. Open Billing and choose Manage subscription. " +
              s.partner +
              ", our payment partner, shows the difference before you confirm."
            : "Yes. Write to us and we send an invoice for the new plan. It starts when the invoice is paid.",
        ],
        [
          "Will I be charged now?",
          s.checkout
            ? "No. The trial needs no card. " +
              (s.partner === "Polar"
                ? "You pay only after you choose a plan in Billing."
                : "If you choose a plan during the trial, the first payment is taken when the trial ends.")
            : "No. The trial needs no card. You get an invoice only after you choose a plan.",
        ],
      ]),
    },
    help: {
      ...en.help,
      contactText: s.support
        ? "Write to " +
          s.support +
          ". Add the code if a page showed one, and never send a password."
        : "Ask the company that gave you access.",
      topics: en.help.topics.map((topic) => ({
        ...topic,
        items: swap(topic.items, [
          [
            "Why can I not schedule a post?",
            "The post needs an approval for its current version, and its channel must be connected. A website article also needs its draft first." +
              (all
                ? ""
                : " Channels other than your website" +
                  (social.length ? ", " + list(social) : "") +
                  " are export only."),
          ],
        ]),
      })),
    },
  };
}
