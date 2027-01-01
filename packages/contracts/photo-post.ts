import { z } from "zod";
import { channels } from "./planner";
// One or two photos of a finished job become a post for each chosen channel.
export const photoChannels = channels.filter((c) => c !== "WordPress");
export type PhotoChannel = (typeof photoChannels)[number];
export const photoPost = z.strictObject({
  source: z.uuid(),
  cta: z.string().min(1).max(100),
  channels: z
    .array(z.enum(photoChannels))
    .min(1)
    .max(photoChannels.length)
    .refine((v) => new Set(v).size === v.length),
  // The first post. Each further channel follows a day later.
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  title: z.string().trim().min(1).max(100),
  text: z.string().trim().min(1).max(2000),
  alt: z.string().trim().min(1).max(300),
  // The photos belong to the business and show nobody without permission.
  rights: z.literal(true),
});
export type PhotoPost = z.infer<typeof photoPost>;
export const options = z.strictObject({
  sources: z.array(z.strictObject({ id: z.uuid(), value: z.string() })),
  ctas: z.array(z.string()),
  service: z.string(),
  today: z.iso.date(),
});
export type Options = z.infer<typeof options>;
export const made = z.strictObject({ id: z.uuid(), revision: z.int() });
