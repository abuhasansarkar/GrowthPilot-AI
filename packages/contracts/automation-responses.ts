import { z } from "zod";
import { sender, steps, stage, type FlowView } from "./followups";
import type { CrmView } from "./crm";
import { features } from "./features";
import { replies, channels, type Desk } from "./inbox";
const id = z.uuid(),
  stamp = z.iso.datetime(),
  text = z.string(),
  count = z.int().nonnegative(),
  revision = z.int().positive(),
  obj = z.strictObject;
export const changed = obj({ ok: z.literal(true) });
export const preferenceReceipt = obj({
  status: z.enum(["confirmed", "unsubscribed"]),
});
export const followupView = obj({
  live: z.boolean(),
  sender: sender.nullable(),
  next: id.nullable(),
  active: z.boolean(),
  revision: count,
  steps,
  contacts: z.array(
    obj({
      id,
      revision,
      email: z.email(),
      status: text,
      sent: count,
      total: count,
      due: stamp,
      confirmed: z.boolean(),
      stage: stage.nullable(),
      version: count,
      history: z.array(obj({ at: stamp, event: text })),
    }),
  ),
}) satisfies z.ZodType<FlowView>;
export const crmReceipt = obj({ accepted: id });
export const crmKey = obj({
  key: text.describe("Signs each delivery. Show it only to the owner."),
});
export const crmView = obj({
  live: z.boolean(),
  url: text.nullable(),
  tested: z.boolean(),
  active: z.boolean(),
  revision: count,
  destination: text,
  contacts: z.array(obj({ id, email: z.email(), stage: text, revision })),
  events: z.array(
    obj({
      id,
      type: text,
      version: count,
      stage: text.nullable(),
      attempts: count,
      status: text,
      created: stamp,
      detail: text.nullable(),
      next: stamp.nullable(),
      received: stamp.nullable(),
    }),
  ),
}) satisfies z.ZodType<CrmView>;
export const inboxReceipt = obj({ id, duplicate: z.boolean() });
export const inboxView = obj({
  owner: z.boolean(),
  me: id,
  seats: z.array(obj({ id, name: text })),
  config: obj({
    revision: count,
    autoAssign: id.nullable(),
    suggestions: z.boolean(),
    replies,
  }),
  threads: z.array(
    obj({
      id,
      revision,
      sender: text,
      channel: z.enum(channels),
      conversation: id,
      assigned: id.nullable(),
      state: text,
      topic: text,
      tone: text,
      draft: text,
      updated: stamp,
      suggestion: text.nullable(),
      messages: z.array(obj({ id, body: text, reply: z.boolean(), at: stamp })),
    }),
  ),
}) satisfies z.ZodType<Desk>;
import {
  conditions,
  type ConditionCheck,
  type RulePreview,
  type PortalData,
  type AutomationData,
} from "./agency";
import { statuses } from "./calendar";
import { waitingRules } from "./waiting";
const status = z.enum(statuses),
  reason = text.nullable(),
  check = obj({
    reasons: z.array(text),
    pending: count.nullable(),
    changes: count.nullable(),
    paused: z.boolean().nullable(),
  }) satisfies z.ZodType<ConditionCheck>;
const preview = obj({
  check,
  next: stamp,
  timezone: text,
  reviewed: count,
  limited: count,
  continues: z.boolean(),
  drafts: z.array(obj({ date: text, channel: text })),
}) satisfies z.ZodType<RulePreview>;
export const automationResult = z.union([changed, check, preview]);
export const automationView = obj({
  features: features.optional(),
  name: text,
  timezone: text,
  reviewers: z.array(obj({ id, email: text, role: text })),
  defaultReviewer: id.nullable(),
  waiting: waitingRules,
  campaigns: z.array(obj({ id, label: text })),
  candidates: z.array(
    obj({
      id,
      hash: text,
      state: text,
      channel: text,
      title: text,
      destination: text,
      planned: text,
      timezone: text,
    }),
  ),
  batches: z.array(
    obj({
      id,
      name: text,
      state: text,
      revision,
      items: z.array(
        obj({
          id,
          title: text,
          channel: text,
          planned: text,
          state: text,
          status: status.nullable(),
          reason,
        }),
      ),
    }),
  ),
  rules: z.array(
    obj({
      id,
      state: text,
      reason,
      revision,
      campaign: text,
      reviewer: text,
      weekday: count,
      time: text,
      timezone: text,
      cap: count,
      conditions,
      used: count,
      next: stamp,
      runs: z.array(obj({ at: stamp, created: count, reason })),
    }),
  ),
}) satisfies z.ZodType<AutomationData>;
export const portalView = obj({
  name: text,
  role: text,
  items: z.array(
    obj({
      id,
      version: count,
      revision,
      state: text,
      channel: text,
      title: text,
      html: text,
      caption: text,
      link: text,
      alt: text.nullable(),
      destination: text,
      simulated: z.boolean(),
      planned: text,
      timezone: text,
      previous: obj({ revision, title: text, text: z.array(text) }).nullable(),
      text: z.array(text),
      comments: z.array(
        obj({
          id,
          parent: id.nullable(),
          by: text,
          at: stamp,
          text,
          open: z.boolean(),
        }),
      ),
      history: z.array(obj({ at: stamp, by: text, action: text })),
      delivery: text.nullable(),
      schedule: obj({
        id,
        revision,
        status,
        local: text,
        due: stamp,
      }).nullable(),
    }),
  ),
}) satisfies z.ZodType<PortalData>;
