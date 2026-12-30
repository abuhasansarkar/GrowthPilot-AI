import { en } from "./en";
// What this installation may say about itself. Read on the server for each request.
export function install() {
  const env = process.env;
  return {
    live: !!env.APP_ENV && env.APP_ENV !== "local",
    invite: env.SIGNUP_MODE !== "open",
    facebook: env.META_LIVE === "true",
    support: env.SUPPORT_EMAIL ?? "",
    company: env.LEGAL_NAME ?? "",
    address: env.LEGAL_ADDRESS ?? "",
    reviewed: env.LEGAL_REVIEWED === "true",
  };
}
export type Install = ReturnType<typeof install>;
type Pair = readonly [string, string];
const swap = (items: readonly (readonly string[])[], changes: Pair[]) =>
  items.map((item) => {
    const change = changes.find(([question]) => question === item[0]);
    return change ? [item[0]!, change[1]] : item;
  });
// The local preview says that it is a preview. A live server describes what it does.
export function texts(s: Install) {
  if (!s.live) return en;
  const publishes = s.facebook ? "WordPress and Facebook Pages" : "WordPress";
  return {
    ...en,
    channelsText:
      "Write once from the same source, then adjust each post for the channel it goes to.",
    plansText: "The trial needs no card. Paid plans are billed by invoice.",
    questions: [
      ...en.questions.slice(0, -1),
      [
        "Which channels can it publish to?",
        publishes +
          ". For the other channels you download the approved caption and image and post them yourself.",
      ],
    ],
    pricing: {
      ...en.pricing,
      questions: swap(en.pricing.questions, [
        [
          "Can I change plans later?",
          "Yes. Write to us and we send an invoice for the new plan. It starts when the invoice is paid.",
        ],
        [
          "Will I be charged now?",
          "No. The trial needs no card. You get an invoice only after you choose a plan.",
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
            "The post needs an approval for its current version, and its channel must be connected. A WordPress article also needs its draft first. " +
              (s.facebook
                ? "Channels other than WordPress and Facebook are"
                : "Channels other than WordPress are") +
              " export only.",
          ],
        ]),
      })),
    },
  };
}
