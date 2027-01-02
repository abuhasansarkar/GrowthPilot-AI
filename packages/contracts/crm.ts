import { z } from "zod";
import { stage } from "./followups";
const base = {
  schema: z.literal(1),
  workspace: z.uuid(),
  eventId: z.uuid(),
  occurredAt: z.iso.datetime(),
  version: z.int().positive(),
};
export const envelope = z.discriminatedUnion("type", [
  z.strictObject({ ...base, type: z.literal("test") }),
  z.strictObject({
    ...base,
    type: z.literal("contact.upsert"),
    contactId: z.uuid(),
    stage,
    // Checked when a contact signs up. The demo takes fictional ones only.
    email: z.email().max(254),
  }),
  z.strictObject({
    ...base,
    type: z.literal("contact.withdraw"),
    contactId: z.uuid(),
  }),
]);
export type Envelope = z.infer<typeof envelope>;
const revision = z.int().nonnegative();
export const crmCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("configure"),
    revision,
    active: z.boolean(),
  }),
  z.strictObject({ action: z.literal("test"), revision }),
  z.strictObject({ action: z.literal("retry"), id: z.uuid(), revision }),
  z.strictObject({ action: z.literal("sync"), id: z.uuid(), revision }),
  z.strictObject({
    action: z.literal("connect"),
    url: z.string().trim().max(1024),
    revision,
  }),
]);
// Only after a request of the owner. A replaced key stops working at once.
export const crmKeyRequest = z.strictObject({
  replace: z.boolean(),
  revision,
});
export type CrmAction = z.infer<typeof crmCommand>;
export type CrmView = {
  // A receiver on the internet. False for the built-in local one.
  live: boolean;
  url: string | null;
  // The current receiver accepted a test, so updates can be switched on.
  tested: boolean;
  active: boolean;
  revision: number;
  destination: string;
  contacts: { id: string; email: string; stage: string; revision: number }[];
  events: {
    id: string;
    type: string;
    version: number;
    stage: string | null;
    attempts: number;
    status: string;
    created: string;
    detail: string | null;
    next: string | null;
    received: string | null;
  }[];
};
