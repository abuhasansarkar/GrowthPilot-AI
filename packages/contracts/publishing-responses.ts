import { z } from "zod";
import { briefSchema, planSchema, type Snapshot } from "./planner";
import { item, pack } from "./studio";
import { destination, recordId, type Review, type Catalog } from "./review";
import { channelIdentity, type ChannelStates } from "./channels";
import { type CalendarData, statuses } from "./calendar";
import type { InsightsData, SearchState } from "./insights";
import type { Report } from "./seo";
import type { Result } from "./engine";
import type { View } from "./billing";
import type { Receipt } from "./social";
import { changed } from "./automation-responses";
const obj = z.strictObject,
  str = z.string(),
  num = z.number(),
  bool = z.boolean(),
  stamp = z.iso.datetime();
export const saved = obj({ id: str }),
  link = obj({ url: str }),
  result = obj({ result: str });
export { changed };
const finding = obj({
  id: str,
  page: str,
  rule: str,
  evidence: str,
  impact: str,
  action: str,
  related: str,
  ignored: bool,
  unknown: bool,
});
const seo = obj({
  version: str,
  competitors: z.array(str),
  at: str,
  issues: z.array(finding),
  history: z.array(finding.extend({ resolved: str })),
  topics: z.array(obj({ query: str, source: str })),
  checks: z.array(obj({ url: str, result: str })),
}) satisfies z.ZodType<Report>;
export const brand = obj({
  fixture: bool,
  sites: z.array(
    obj({
      id: str,
      url: str,
      challenge: str.optional(),
      locale: str,
      verified_at: stamp.nullable(),
      reason: str.nullable(),
      seo: seo.nullable(),
      seo_version: num,
    }),
  ),
  facts: z.array(
    obj({
      value: str,
      id: str,
      state: str,
      pages: obj({ url: str, created_at: stamp }),
      revision: num,
      field: str,
      original: str,
      locked: bool,
      edited: bool,
    }),
  ),
  runs: z.array(
    obj({
      id: str,
      pages: z.array(obj({ url: str, reason: str.nullable(), depth: num })),
      source: str,
      created_at: stamp,
      status: str,
      reason: str.nullable(),
    }),
  ),
});
export const verified = obj({ verified: bool }),
  scan = obj({
    runId: str,
    statusUrl: str.describe(
      "Relative URL of the workspace brand and scan history",
    ),
  }),
  revised = obj({ revision: z.int() });
const snapshot = obj({
  brief: briefSchema,
  plan: planSchema.nullable(),
  cancelled: bool,
  trace: obj({
    fingerprint: str,
    version: str,
    ms: num,
    tokens: num,
    cost: num,
  }),
}) satisfies z.ZodType<Snapshot>;
export const campaigns = obj({
  labels: z.record(str, obj({ folder: str, tags: str })),
  marketingAI: bool,
  live: bool,
  campaigns: z.array(obj({ id: str, revision: num, snapshot: snapshot })),
  sources: z.array(
    obj({ id: str, value: str, revision: num, url: str, audit: z.array(str) }),
  ),
  ctas: z.array(str),
  audience: str,
});
export const assistance = obj({
  result: z.union([
    obj({ kind: z.literal("strategy"), goals: z.array(str), rationale: str }),
    obj({
      kind: z.literal("copy"),
      title: str,
      description: str,
      excerpt: str,
      outline: z.array(str),
      paragraphs: z.array(str),
    }),
  ]),
  memory: obj({
    service: str,
    audience: str,
    brandAudience: str.optional(),
    position: str.optional(),
    location: str.optional(),
    rules: num,
  }),
  source: str,
  voice: str,
  measurement: str,
  experiment: obj({
    focus: z.enum(["educate", "enquiries", "compare"]),
    reason: str,
  }),
  quality: obj({ summary: str, warnings: z.array(str) }),
  mode: z.enum(["local", "model"]),
  cached: bool,
}) satisfies z.ZodType<Result>;
export const interpretation = obj({
  fields: obj({
    goal: str,
    start: str,
    time: str,
    cta: str,
    WordPress: z.int(),
    Facebook: z.int(),
    Instagram: z.int(),
    LinkedIn: z.int(),
    "Google Business": z.int(),
    Threads: z.int(),
    Pinterest: z.int(),
  }),
  tokens: num,
  cost: num,
  cached: z.literal(true).optional(),
});
export const version = obj({
  revision: num,
  created_at: stamp,
  snapshot: pack,
  campaign_revision: num,
});
export const studio = obj({
  campaign: snapshot,
  marketingAI: bool,
  revision: num,
  name: str,
  versions: z.array(version),
});
const page = obj({ id: str, name: str, simulated: bool });
export const facebook = obj({
  revision: num,
  configured: bool,
  enabled: bool,
  demo: bool,
  options: z.array(page),
  notice: str,
  health: str,
  page: page.nullable(),
  expires: stamp.nullable(),
  scopes: z.array(str),
});
export const health = obj({ health: str }),
  channelHealth = health.extend({ warning: str });
const account = obj({ id: str, name: str });
const channel = obj({
  ready: bool,
  enabled: bool,
  health: str,
  account: account.nullable(),
  options: z.array(account),
  expires: str.nullable(),
  notice: str,
  revision: num,
});
export const channels = obj({
  google: channel,
  linkedin: channel,
  instagram: channel,
  threads: channel,
  pinterest: channel,
}) satisfies z.ZodType<ChannelStates>;
export const receipt = obj({
  page: page,
  remoteId: str,
  checkedAt: str.optional(),
  permalink: str.nullable(),
  at: str,
  kind: z.enum(["link", "photo"]),
  simulated: bool,
  state: z.enum(["live", "processing", "rejected"]).optional(),
}) satisfies z.ZodType<Receipt>;
export const verifiedPost = receipt.required({ state: true, checkedAt: true });
export const deliveryResult = z.union([
  receipt,
  obj({ reason: str.optional() }),
]);
const resource = obj({ id: recordId, name: str });
export const catalog = obj({
  platform: z
    .enum(["wordpress", "shopify", "webflow", "ghost", "wix"])
    .optional(),
  site: str,
  author: resource,
  authors: z.array(resource).optional(),
  categories: z.array(resource),
  tags: z.array(resource),
  publish: bool,
  upload: bool,
}) satisfies z.ZodType<Catalog>;
const demoReceipt = obj({
  media: str,
  digest: str,
  at: str,
  simulated: z.literal(true),
}).optional();
const delivery = obj({
  status: z.enum([
    "sending",
    "paused",
    "conflict",
    "uncertain",
    "draft",
    "published",
  ]),
  remote: obj({
    id: recordId,
    link: str,
    revision: str,
    revisionId: num.optional(),
    media: z
      .union([z.int().min(0), str])
      .describe("Zero or empty when the page has no image."),
    fingerprint: str,
    hidden: bool.optional(),
  }).optional(),
  linkedin: demoReceipt,
  google: demoReceipt,
  threads: demoReceipt,
  pinterest: demoReceipt,
  instagram: demoReceipt,
  receipt: receipt.optional(),
  reason: str.optional(),
});
const reviewSnapshot = obj({
  item,
  target: destination.nullable(),
  tracking: obj({
    utm_source: str,
    utm_medium: str,
    utm_campaign: str,
    utm_content: str,
  }).optional(),
  linkedin: str.optional(),
  google: str.optional(),
  threads: str.optional(),
  pinterest: str.optional(),
  instagram: str.optional(),
  facebook: page.optional(),
  channel: channelIdentity.optional(),
  article: obj({ slot: num, title: str }).optional(),
  time: str,
  timezone: str,
  author: str,
});
const history = z.array(
  obj({
    id: str,
    actor: str,
    at: str,
    action: str,
    parent: str.nullable(),
    text: str,
  }),
);
const review = obj({
  slot: num,
  id: str,
  state: str,
  workspace_id: str,
  revision: num,
  updated_at: stamp,
  version: num,
  campaign_id: str,
  reviewer: str,
  hash: str,
  snapshot: reviewSnapshot,
  history: history,
  delivery: delivery.nullable(),
}) satisfies z.ZodType<Review>;
const profile = obj({
  handle: str.nullable(),
  revision: num,
  connected: bool,
  used: num,
});
export const reviews = obj({
  rows: z.array(review.extend({ schedule: obj({ status: str }).nullable() })),
  wordpress: obj({
    ready: bool,
    live: bool,
    sites: z.array(str),
    connection: obj({
      platform: z.enum(["wordpress", "shopify", "webflow", "ghost", "wix"]),
      site: str,
      health: str,
      catalog: catalog.nullable(),
    }).nullable(),
  }).optional(),
  channels: channels.optional(),
  demo: bool,
  staging: str,
  stagingPublish: bool,
  google: profile.optional(),
  linkedin: profile.optional(),
  instagram: profile.optional(),
  threads: profile.optional(),
  pinterest: profile.optional(),
  role: str,
  membership: str,
  reviewers: z.array(obj({ id: str, email: str })),
});
export const message = obj({ message: str }),
  inspection = obj({ status: z.enum(["draft", "published"]) });
export const calendar = obj({
  role: str,
  name: str,
  timezone: str,
  paused: bool,
  pauseReason: str.nullable(),
  overdue: num,
  demo: bool,
  items: z.array(
    obj({
      id: str,
      review: str,
      revision: num,
      status: z.enum(statuses),
      local: str,
      timezone: str,
      due: str,
      reason: str.nullable(),
      receipt: receipt.nullable(),
      attempts: num.optional(),
      nextAttempt: str.nullable().optional(),
      articlePost: obj({ id: z.union([str, num]), link: str })
        .nullable()
        .optional(),
      channel: str,
      title: str,
      destination: str,
      simulated: bool,
      article: str.nullable(),
      mine: bool,
      history: z.array(obj({ at: str, action: str, text: str })),
    }),
  ),
  ready: z.array(
    obj({
      id: str,
      version: num,
      channel: str,
      title: str,
      destination: str,
      planned: str,
      simulated: bool,
      article: str.nullable(),
      timezone: str,
      days: z.array(num).optional(),
    }),
  ),
}) satisfies z.ZodType<CalendarData>;

const connection = obj({
  status: z.enum(["connected", "revoked", "disconnected"]),
  simulated: bool,
  property: str,
  reason: str.nullable(),
  importing: bool,
  lastSync: str.nullable(),
  through: str.nullable(),
}).nullable();
export const search = obj({
  configured: bool,
  demo: bool,
  notice: str,
  options: z.array(str),
  revision: num,
  connection: connection,
}) satisfies z.ZodType<SearchState>;
const metrics = obj({
    clicks: num,
    impressions: num,
    ctr: num.nullable(),
    position: num.nullable(),
  }),
  ranked = metrics.extend({ key: str }),
  totals = obj({
    visits: num,
    unknownVisits: num,
    leads: num,
    attributed: num,
    assisted: num,
    unattributed: z.array(obj({ reason: str, count: num })),
  }),
  range = obj({ from: str, to: str });
export const insights = obj({
  name: str,
  role: str,
  timezone: str,
  demo: bool,
  range: range,
  before: range,
  campaigns: z.array(obj({ id: str, label: str })),
  search: obj({
    connection: connection,
    stale: bool,
    note: str,
    range: range.nullable(),
    before: range.nullable(),
    current: metrics.nullable(),
    previous: metrics.nullable(),
    pages: z.array(ranked),
    queries: z.array(ranked),
    byImpressions: z.array(ranked).optional(),
  }),
  site: obj({
    since: str.nullable(),
    lastEvent: str.nullable(),
    simulated: num,
    current: totals,
    previous: totals,
  }),
  links: z.array(
    obj({
      id: str,
      title: str,
      channel: str,
      campaign: str,
      url: str,
      published: str.nullable(),
      visits: num,
      leads: num,
      assisted: num,
      week: obj({ visits: num, leads: num, complete: bool }).nullable(),
    }),
  ),
  daily: z.array(
    obj({
      date: str,
      clicks: num.nullable(),
      impressions: num.nullable(),
      visits: num,
      leads: num,
    }),
  ),
  summaries: z.array(
    obj({
      from: str,
      to: str,
      visits: num.nullable(),
      leads: num.nullable(),
      attributed: num.nullable(),
      clicks: num.nullable(),
      impressions: num.nullable(),
      through: str.nullable(),
    }),
  ),
  next: obj({ text: str, href: str }),
}) satisfies z.ZodType<InsightsData>;
export const signingKey = obj({
  key: str.describe("Owner only. Never log or embed in an app."),
  url: str,
  form: str,
});
export const event = obj({ status: str, enrollment: str.optional() }),
  form = obj({ status: str });
const view = obj({
  state: obj({
    plan: z.enum(["trial", "solo", "agency"]),
    start: num,
    end: num,
    offset: num,
    next: z.enum(["trial", "solo", "agency"]).nullable(),
    status: z.enum(["cancelled", "trial", "active", "grace", "refunded"]),
    sequence: num,
    cycle: str,
  }),
  used: num,
  checkout: obj({
    id: str,
    plan: z.enum(["solo", "agency"]),
    amount: num,
    expires: num,
    sequence: num,
  }).nullable(),
  readonly: bool,
  subscribed: bool,
  linked: bool,
  invoices: z.array(
    obj({ number: str, amount: num, at: num, description: str }),
  ),
  deletion: str.nullable(),
  erases: str.nullable(),
  events: z.array(obj({ id: str, action: str, outcome: str, sequence: num })),
  cost: num,
}) satisfies z.ZodType<View>;
export const billing = view.extend({
  sandbox: bool,
  online: bool,
  // The payment service by name, and whether it runs with test cards only.
  partner: str,
  test: bool,
  automationExport: bool,
  contact: str,
});
export const billingUpdate = z.union([
  obj({
    workspace: str,
    status: view.shape.state.shape.status,
    usage: num,
    cost: num,
    events: view.shape.events,
  }),
  result,
]);
export const archive = obj({
  billing: view,
  workspace: obj({
    id: str,
    createdAt: stamp,
    updatedAt: stamp,
    name: str,
    revision: num,
    service: str.nullable(),
    cta: str.nullable(),
    locale: str,
    timezone: str,
    city: str.nullable(),
    organization_id: str.nullable(),
  }).nullable(),
  campaigns: z.array(
    obj({
      id: str,
      workspace_id: str,
      revision: num,
      updated_at: stamp,
      snapshot: snapshot,
      previous: snapshot.nullable(),
    }),
  ),
  drafts: z.array(
    obj({
      workspace_id: str,
      revision: num,
      campaign_id: str,
      author: str,
      created_at: stamp,
      hash: str,
      snapshot: pack,
      campaign_revision: num,
    }),
  ),
  reviews: z.array(review),
  facts: z.array(
    obj({
      value: str,
      id: str,
      state: str,
      workspace_id: str,
      page_id: str,
      revision: num,
      updated_at: stamp,
      created_at: stamp,
      field: str,
      original: str,
      locked: bool,
      edited: bool,
    }),
  ),
  ideas: z.array(
    obj({
      id: str,
      title: str,
      workspace_id: str,
      revision: num,
      updated_at: stamp,
      source: str.nullable(),
      author: str,
      created_at: stamp,
      tags: z.array(str),
      note: str,
      stage: str,
    }),
  ),
});
