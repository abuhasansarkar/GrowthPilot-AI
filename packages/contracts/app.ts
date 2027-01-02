import { z } from "zod";
import { portalView } from "./automation-responses";
import { features } from "./features";
import { overview } from "./responses";
// What the phone app sends and receives. The web app uses the list of sessions.
const text = z.string(),
  date = z.iso.datetime(),
  obj = z.strictObject;
export const appPlatform = z.enum(["ios", "android"]);
export const appVersion = text.regex(/^\d{1,4}(\.\d{1,4}){0,2}$/);
export const device = obj({
  name: text.trim().min(1).max(60),
  platform: appPlatform,
  version: appVersion,
});
export const signIn = obj({
  email: z.email().max(254),
  password: text.min(1).max(128),
  device,
});
export const secondStep = obj({
  challenge: text.min(20).max(400),
  code: text.trim().min(6).max(20),
  method: z.enum(["totp", "backup"]).default("totp"),
  device,
});
export const me = obj({
  id: text,
  email: text,
  mfa: z.boolean(),
  mfaReminder: z.boolean(),
  google: z.boolean(),
});
// Either a token, or a challenge that needs the authenticator code first.
export const signedIn = obj({
  token: text
    .nullable()
    .describe(
      "Send it as Authorization: Bearer. Keep it in the secure store of the phone.",
    ),
  challenge: text.nullable().describe("Valid for ten minutes."),
  expiresAt: date,
  user: me.nullable(),
});
export type SignedIn = z.infer<typeof signedIn>;
export const session = obj({
  user: me,
  expiresAt: date.describe("Moves on by itself while the session is used."),
  device: device.nullable(),
  push: z.boolean(),
});
export type Session = z.infer<typeof session>;
export const sessions = z.array(
  obj({
    id: text,
    current: z.boolean(),
    app: z.boolean(),
    name: text,
    startedAt: date,
    usedAt: date,
  }),
);
export type Sessions = z.infer<typeof sessions>;
// Small answers for a phone. States stay plain text here, because an installed
// app has to accept a state that the server learns later.
const count = z.int().nonnegative(),
  id = z.uuid();
const scheduled = obj({
  id,
  review: id,
  title: text,
  channel: text,
  status: text,
  local: text.describe("Date and time in the zone of the post."),
  timezone: text,
  due: date,
});
export const schedule = obj({ items: z.array(scheduled) });
export type Schedule = z.infer<typeof schedule>;
export const home = obj({
  name: text,
  role: text,
  timezone: text,
  readOnly: z.boolean().describe("The plan has ended. Only reading works."),
  waiting: count.describe("Posts that wait for the decision of this person."),
  unread: count,
  tasks: obj({ today: count, overdue: count }).nullable(),
  leads: count.nullable().describe("Form entries of the last seven days."),
  next: z.array(scheduled).describe("The next three posts."),
  last: overview.shape.last,
  issues: overview.shape.issues,
});
export type Home = z.infer<typeof home>;
export const approvals = obj({
  items: z.array(
    obj({
      id,
      version: count.describe("Send it back with the decision."),
      state: text,
      title: text,
      channel: text,
      excerpt: text,
      image: z.boolean(),
      comments: count.describe("Open comment threads."),
      planned: text,
      timezone: text,
      updatedAt: date,
    }),
  ),
  nextCursor: text.nullable(),
});
export type Approvals = z.infer<typeof approvals>;
export const decisions = [
  "approve",
  "changes_requested",
  "reject",
  "revoke",
  "comment",
  "resolve",
] as const;
export const approval = portalView.shape.items.element.extend({
  image: text.nullable().describe("Path of the picture. Add ?width=."),
  actions: z
    .array(z.enum(decisions))
    .describe("What this person can send to POST /reviews now."),
});
export type Approval = z.infer<typeof approval>;
// Sent at every start of the app, so the server knows its version.
export const deviceUpdate = device.extend({
  push: text
    .regex(/^Expo(nent)?PushToken\[[\w-]{10,100}\]$/)
    .nullable()
    .describe("Expo push token, or null when notifications are off."),
});
export const appInfo = obj({
  minimum: obj({ ios: text, android: text }).describe(
    "Ask for an update below this version. Zero means any version works.",
  ),
  stores: obj({ ios: text.nullable(), android: text.nullable() }),
  scheme: text,
  push: z.boolean(),
  google: z.boolean(),
  signUp: z.enum(["open", "invite"]),
  features: features
    .optional()
    .describe("Missing on an older server, which offers every part."),
  links: obj({
    website: text,
    privacy: text,
    terms: text,
    support: text,
    status: text,
  }),
});
export type AppInfo = z.infer<typeof appInfo>;
export const connectTicket = obj({ ticket: text.regex(/^[a-f0-9]{64}$/) });
export const connected = obj({
  workspace: id,
  channel: text,
  notice: text.describe("Why it did not work. Empty after success."),
});
export type Connected = z.infer<typeof connected>;
export const appleLinks = obj({
  applinks: obj({
    details: z.array(
      obj({
        appIDs: z.array(text),
        components: z.array(z.record(text, text)),
      }),
    ),
  }),
  webcredentials: obj({ apps: z.array(text) }),
});
export const androidLinks = z.array(
  obj({
    relation: z.array(text),
    target: obj({
      namespace: text,
      package_name: text,
      sha256_cert_fingerprints: z.array(text),
    }),
  }),
);
// A person without a password here signs in on the website. The app proves with
// its secret verifier that it started this sign-in (as PKCE does for OAuth).
export const browserStart = obj({ challenge: text.regex(/^[\w-]{43}$/) });
export const browserLink = obj({
  url: text.describe("Opens the app. Valid for two minutes and only once."),
});
export const browserFinish = obj({
  code: text.regex(/^[a-f0-9]{64}$/),
  verifier: text.regex(/^[\w-]{43,128}$/),
  device,
});
