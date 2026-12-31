import { z } from "zod";
// Every platform that can receive an article. The plan channel for all of them
// is stored as "WordPress", which was the first one.
export const platformIds = [
  "wordpress",
  "shopify",
  "webflow",
  "ghost",
  "wix",
] as const;
export type Platform = (typeof platformIds)[number];
export type LoginField = { name: string; label: string; secret?: boolean };
type About = {
  name: string;
  // What the platform calls the place where an article goes. Null when it has none.
  place: string | null;
  tag: string | null;
  // The platform needs a place and has no default of its own.
  required: boolean;
  fields: LoginField[];
  help: string;
};
export const platforms: Record<Platform, About> = {
  wordpress: {
    name: "WordPress",
    place: "Category",
    tag: "Tag",
    required: false,
    fields: [
      { name: "user", label: "WordPress username" },
      { name: "password", label: "Application Password", secret: true },
    ],
    help: "Create a user with the Author role in WordPress, then add an Application Password in its profile. An administrator login is refused.",
  },
  shopify: {
    name: "Shopify",
    place: "Blog",
    tag: null,
    required: true,
    fields: [
      { name: "shop", label: "Store address, for example name.myshopify.com" },
      { name: "client", label: "Client ID" },
      { name: "secret", label: "Client secret", secret: true },
    ],
    help: "In the Shopify Dev Dashboard create an app in the same organization as the store, allow read_content and write_content, and install it on the store. Its settings show both values.",
  },
  webflow: {
    name: "Webflow",
    place: "Collection",
    tag: null,
    required: true,
    fields: [{ name: "token", label: "Site token", secret: true }],
    help: "In Webflow open Site settings, Apps and integrations, API access. Create a token that can read sites and read and write the CMS. The blog must be a CMS collection with a rich text field.",
  },
  ghost: {
    name: "Ghost",
    place: null,
    tag: "Tag",
    required: false,
    fields: [
      { name: "url", label: "API URL, for example https://name.ghost.io" },
      { name: "key", label: "Admin API key", secret: true },
    ],
    help: "In Ghost Admin open Settings, Integrations and add a custom integration. Copy its API URL and Admin API key. Ghost(Pro) needs the Publisher plan or higher.",
  },
  wix: {
    name: "Wix",
    place: "Category",
    tag: null,
    required: false,
    fields: [
      { name: "account", label: "Account ID" },
      { name: "key", label: "API key", secret: true },
    ],
    help: "In the Wix API Keys Manager create a key for this site that can manage Wix Blog and the Media Manager and read members and sites. The same page shows the account ID.",
  },
};
export const platformName = (p?: Platform) => platforms[p ?? "wordpress"].name;
// People see the kind of place. The connected platform is named where it matters.
export const channelName = (channel: string) =>
  channel === "WordPress" ? "Website" : channel;
const text = (max: number) => z.string().trim().min(1).max(max);
export const logins = {
  wordpress: z.strictObject({ user: text(100), password: text(200) }),
  shopify: z.strictObject({
    shop: text(120)
      .toLowerCase()
      .transform((s) => s.replace(/^https:\/\//, "").replace(/\/.*$/, ""))
      .pipe(
        z
          .string()
          .regex(
            /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/,
            "Use the myshopify.com address of the store.",
          ),
      ),
    client: text(200),
    secret: text(300),
  }),
  webflow: z.strictObject({ token: text(400) }),
  ghost: z.strictObject({
    url: text(300)
      .transform((s) => (URL.canParse(s) ? new URL(s).origin : s))
      .pipe(
        z
          .string()
          .regex(/^https:\/\/[^/]+$/, "Use the complete HTTPS API URL."),
      ),
    key: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{10,40}:([a-f0-9]{2}){16,64}$/i, {
        message: "Copy the complete Admin API key, with the colon.",
      }),
  }),
  wix: z.strictObject({ account: text(80), key: text(4000) }),
};
export type Logins = { [P in Platform]: z.infer<(typeof logins)[P]> };
export const websiteInput = z.strictObject({
  platform: z.enum(platformIds),
  site: z.url().max(512),
  login: z.record(z.string().max(20), z.string().max(4000)),
});
