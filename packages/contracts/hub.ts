import { z } from "zod";
export const fieldNames = {
  offer: "Offer",
  location: "Location",
  audience: "Audience",
  cta: "Call to action",
  contact: "Contact preference",
  tone: "Brand voice",
  forbidden: "Forbidden claim",
};
export const field = z.enum([
  "offer",
  "location",
  "audience",
  "cta",
  "contact",
  "tone",
  "forbidden",
]);
export type Field = z.infer<typeof field>;
export type Candidate = { field: Field; value: string };
export const fixtureUrl = "https://harbor-wash.test/";
export const proofPath = "/.well-known/growthpilot.txt";
export const proofHost = (host: string) => "_growthpilot." + host;
export const scanQueue = "website-scans";
export const siteInput = z.strictObject({
  url: z.string().trim().max(1024),
  locale: z.enum(["en-US", "en-GB"]),
});
export const scanInput = z.strictObject({
  siteId: z.uuid(),
  consent: z.literal(true),
  repair: z.boolean().optional(),
});
export const factValue = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine((s) => !/[\p{Cc}]/u.test(s));
export const editFact = z.strictObject({
  action: z.enum(["edit", "approve", "lock", "unlock", "reject", "restore"]),
  value: factValue.optional(),
});
export const manualInput = z.union([
  z.strictObject({
    field,
    value: factValue,
    source: z.string().trim().min(1).max(120),
  }),
  z.strictObject({
    filename: z.string().regex(/^[^/\\\p{Cc}]{1,100}\.txt$/iu),
    text: z
      .string()
      .trim()
      .min(1)
      .max(16000)
      .refine((v) => !v.includes("\0")),
  }),
]);
export type Hub = {
  fixture: boolean;
  sites: {
    id: string;
    url: string;
    locale: string;
    challenge?: string;
    seo: import("./seo").Report | null;
    seo_version: number;
    verified_at: string | null;
    reason: string | null;
  }[];
  facts: {
    id: string;
    field: Field;
    value: string;
    original: string;
    state: "approved" | "pending" | "rejected";
    locked: boolean;
    edited: boolean;
    revision: number;
    pages: { url: string; created_at: string };
  }[];
  runs: {
    id: string;
    status: string;
    reason: string | null;
    source: string;
    created_at: string;
    pages: { url: string; reason: string | null; depth: number }[];
  }[];
};
