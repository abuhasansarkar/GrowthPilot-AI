import type { Install } from "./install";
import { trialDays } from "../../../packages/contracts/billing";
type Part = readonly [title: string, text: string];
type Policies = Record<"terms" | "privacy" | "disconnect" | "deletion", Part[]>;
// Both versions describe what the software really does. Change them together with it.
export function policies(s: Install): Policies {
  const us = s.company || "the company that runs this service";
  const contact = s.support
    ? "Write to " + s.support + "."
    : "Ask the company that gave you access.";
  const disconnect: Part[] = [
    [
      "Website",
      "In Approvals, open Channels and choose Disconnect. The saved login is deleted here. Also remove the Application Password, app, token or key in WordPress, Shopify, Webflow, Ghost or Wix.",
    ],
    [
      "Instagram, LinkedIn, Google Business, Threads and Pinterest",
      "In Approvals, open Channels and choose Disconnect on the card of the channel. The encrypted access is deleted here. You can also remove the app in the settings of that network.",
    ],
    [
      "Facebook",
      "Disconnect Page deletes the encrypted tokens of that workspace. The Page name and ID stay in the review records. Revoke Facebook access withdraws this app from the whole Facebook account, including other Pages.",
    ],
    [
      "Search Console",
      "In Insights, Disconnect search deletes the encrypted access and keeps the imported totals. Remove the app in your Google Account to withdraw access at Google.",
    ],
  ];
  const deletion: Part[] = [
    [
      "Delete a workspace",
      "The owner chooses Request deletion in Billing. Publishing stops at once. After seven days the workspace, its content, images, connections and members are erased. The owner can withdraw the request until then.",
    ],
    [
      "Delete your account",
      "Open Settings and choose Delete account. Your name, email, password, sessions and memberships are removed. An empty record without personal details stays, so that shared history remains complete.",
    ],
    [
      "What stays",
      "Invoice numbers, amounts and dates of a deleted workspace are kept for bookkeeping. Uploaded pictures leave our file storage within a day of the deletion. Backups are deleted on their own schedule, normally within 30 days. After a restore the erased workspaces are removed again.",
    ],
    [
      "Facebook and Google data",
      "Disconnect Page in Approvals and Disconnect search in Insights delete the stored tokens at once. To have everything we received from Facebook removed, delete the workspace. " +
        contact,
    ],
    [
      "Posts on your channels",
      "Posts that were published stay on your website or Page. Delete them there.",
    ],
  ];
  // Data of people who never had an account here. The business decides about it.
  const customers: Part[] = [
    [
      "People who ask for a quote",
      "The GrowthPilot quote form stores the name, the phone number or email address, the request and the photo for the business that owns the form. Only the owner of that workspace can read them. Requests that look like spam are erased after 30 days. Contact details of somebody who did not become a customer are erased after 12 months, or earlier when the owner erases them.",
    ],
    [
      "Customers of a business",
      "The owner of a workspace can keep names, addresses, jobs and who was asked for a review. Emails with news go only to people who agreed, and we store when and how they agreed. Each of these emails and each weekly report has a link that stops them. After a stop we keep the address or a fingerprint of it, so that it gets no more emails.",
    ],
    [
      "Google reviews",
      "We read the reviews and the numbers of a connected Google profile when the owner opens the page, and do not store them. We keep the answers that the owner sent.",
    ],
  ];
  if (!s.live)
    return {
      terms: [
        [
          "Local preview",
          "This is a local preview, so these terms describe how it works and are not a contract. The owner must publish reviewed terms before offering GrowthPilot to the public.",
        ],
        [
          "Your content",
          "You keep the rights to what you add. Add only text, photos and logos that you may use.",
        ],
        [
          "Your approvals",
          "A reviewer is responsible for checking the facts, prices and image rights in a post before approving it.",
        ],
        [
          "Results",
          "GrowthPilot reports visits and leads as it receives them and does not promise rankings, sales or reach.",
        ],
        ["Payment", "Billing is simulated and no money is taken."],
      ],
      privacy: [
        [
          "Test data",
          "The public demo contains fictional profiles. The private workspace stores test account details, password hashes, sessions and team actions in local PostgreSQL. Anyone with local inbox access can read test links. Use a fictional email and a unique test password.",
        ],
        [
          "Connections",
          "Connecting a Facebook Page also stores the Page name and ID, granted scopes, expiry and encrypted access tokens. Connecting Search Console stores the property, an encrypted read-only grant and daily search totals.",
        ],
        [
          "Website events",
          "If you connect your own form, we store the time, the consent choice and the matching link, never the answers. With consent, a hashed random visitor ID is kept for about eight days.",
        ],
        ...customers,
      ],
      disconnect,
      deletion,
    };
  return {
    terms: [
      [
        "Who we are",
        "GrowthPilot is offered by " +
          us +
          (s.address ? ", " + s.address : "") +
          ". " +
          contact,
      ],
      [
        "Your account",
        "Keep your password and recovery codes private. The owner of a workspace decides who can open it and is responsible for its members.",
      ],
      [
        "Your content",
        "You keep the rights to what you add and allow us to store and process it to run the service. Add only text, photos and logos that you may use.",
      ],
      [
        "Your approvals",
        "Nothing is published without an approval. The reviewer is responsible for checking the facts, prices and image rights in a post before approving it.",
      ],
      [
        "Your channels",
        "Connect only websites and Pages that you own or manage, and follow the rules of each channel.",
      ],
      [
        "Results",
        "We report visits and leads as we receive them. We do not promise rankings, sales or reach.",
      ],
      [
        "Plans and payment",
        `Each account gets one trial of ${trialDays} days with one workspace. ` +
          (s.checkout
            ? (s.partner === "Polar"
                ? "Paid plans are sold by Polar, our payment partner."
                : "If you choose a plan during the trial, the first payment is taken when the trial ends, unless you cancel before. Stripe, our payment partner, takes the payments.") +
              " Paid plans renew each month until you cancel under Manage subscription."
            : "Paid plans are billed by invoice for the period named on it.") +
          " When a plan ends the workspace becomes read-only and can still be exported.",
      ],
      [
        "Ending",
        "You can stop at any time and delete the workspace. We may pause an account that breaks the law or endangers other customers, and will tell you why.",
      ],
    ],
    privacy: [
      [
        "Who is responsible",
        us +
          (s.address ? ", " + s.address : "") +
          ", decides how your account data is used. " +
          contact,
      ],
      [
        "Account data",
        "We store your name, email, a hash of your password, sign-in sessions with IP address and browser, and the actions you take in a workspace. We use them to sign you in, protect accounts and show the workspace history to its owner.",
      ],
      [
        "Workspace data",
        "We store the pages scanned from your verified website, approved facts, plans, posts, images, comments and approvals. Only members of the workspace can open them.",
      ],
      [
        "Connections",
        "Logins and tokens for your website, social accounts and Google are encrypted. For each account we keep its ID and name, and for each post its ID and address. Search Console access is read-only, and only daily totals are kept.",
      ],
      [
        "Visitors of your website",
        "If you connect your own forms, we store the time, the consent choice and the matching post, never the answers. With consent, a hashed random visitor ID is kept for about eight days.",
      ],
      ...customers,
      [
        "People who ask for follow-up emails",
        "If a business offers follow-up emails on its form and a person ticks the box, we store the email address for that business. Nothing but a confirmation goes out before the person agrees in that email. An address that nobody confirms within a day is removed. Every email has a link to unsubscribe, and the business can remove an address at any time. If the business connects its own CRM, that system receives the address and the sales stage.",
      ],
      [
        "Who receives data",
        "Our hosting, file storage, email and backup providers process data for us. " +
          (s.checkout
            ? s.partner +
              " receives your email and workspace ID when you choose a plan and handles the payment. "
            : "") +
          "A post goes to a channel only after approval. We do not sell data or use it for advertising.",
      ],
      [
        "How long",
        "Data stays while the workspace exists. See Data deletion for what is erased and when.",
      ],
      [
        "Your rights",
        "You can export a workspace, correct your details and delete your account. " +
          contact,
      ],
    ],
    disconnect,
    deletion,
  };
}
