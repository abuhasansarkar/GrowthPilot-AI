import { z } from "zod";
export const ids = {
  harbor: "e26243dd-60a6-46c8-aa9f-b44f5ec72346",
  north: "cdcd5a99-b6a0-4b57-ac5c-becdd64ff837",
};
export const workspace = z.strictObject({
  name: z.string(),
  timezone: z.string(),
  locale: z.string(),
  service: z.string().nullable(),
  city: z.string().nullable(),
  cta: z.string().nullable(),
});
export const probe = z.strictObject({
  status: z.enum(["healthy", "degraded"]),
  database: z.boolean(),
  redis: z.boolean(),
  worker: z.boolean(),
});
export type Probe = z.infer<typeof probe>;
export type Workspace = z.infer<typeof workspace>;
export const queueName = "foundation";
