import { metrics } from "./reports";
import { replies } from "./inbox";
import { z } from "zod";
const text = z.string(),
  num = z.int(),
  date = z.iso.datetime(),
  flag = z.boolean(),
  obj = z.strictObject;
const contact = obj({
  id: z.uuid(),
  email: text,
  status: text,
  confirmed_at: date,
  stage: text.nullable(),
  sent: num,
});
const message = obj({ body: text, simulated_reply: flag, created_at: date });
const thread = obj({
  id: z.uuid(),
  channel: text,
  sender: text,
  state: text,
  tone: text,
  topic: text,
  draft: text,
  updated_at: date,
  messages: z.array(message),
});
export const automationArchive = obj({
  version: z.literal(1),
  workspace_id: z.uuid(),
  generated: date,
  rules: z.array(
    obj({
      id: z.uuid(),
      campaign_id: z.uuid(),
      weekday: num,
      time: text,
      timezone: text,
      monthly_cap: num,
      review_limit: num.nullable(),
      wait_for_changes: flag,
      respect_pause: flag,
      state: text,
      next_run: date,
    }),
  ),
  followup: obj({
    active: flag,
    steps: z.array(obj({ subject: text, body: text, minutes: num })),
    updated_at: date,
  }).nullable(),
  contacts: z.array(contact),
  crm: z.array(
    obj({
      kind: text,
      status: text,
      created_at: date,
      received_at: date.nullable(),
      attempts: num,
    }),
  ),
  schedule: obj({
    weekday: num,
    clock: text,
    timezone: text,
    next_at: date.nullable(),
  }).nullable(),
  reports: z.array(
    obj({
      id: z.uuid(),
      starts_at: date,
      ends_at: date,
      timezone: text,
      summary: metrics,
    }),
  ),
  inbox: obj({
    settings: obj({
      replies,
      suggestions: flag,
    }).nullable(),
    threads: z.array(thread),
  }),
});
