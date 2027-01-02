import { z } from "zod";
export const role = z.enum(["editor", "reviewer", "viewer"]);
export const brand = z.strictObject({
  name: z.string().trim().min(1).max(80),
  timezone: z
    .string()
    .max(80)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }),
  locale: z.enum(["en-US", "en-GB"]),
  city: z.string().trim().max(80),
  service: z.string().trim().max(140),
  cta: z
    .string()
    .regex(/^$|^\/[a-z0-9/_-]+$/i)
    .max(100),
});
export const change = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("invite"),
    email: z
      .email()
      .max(254)
      .transform((x) => x.toLowerCase()),
    role,
  }),
  z.strictObject({ action: z.literal("cancel"), id: z.uuid() }),
  z.strictObject({
    action: z.literal("accept"),
    token: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.strictObject({ action: z.literal("role"), id: z.uuid(), role }),
  z.strictObject({ action: z.literal("remove"), id: z.uuid() }),
  z.strictObject({
    action: z.literal("transfer"),
    id: z.uuid(),
    password: z.string().min(1).max(128),
  }),
  z.strictObject({ action: z.literal("leave") }),
]);
export const profile = brand.extend({ revision: z.int().positive() });
export type Brand = z.infer<typeof brand>;
export type Change = z.infer<typeof change>;
export type Summary = {
  id: string;
  name: string;
  role: "owner" | z.infer<typeof role>;
};
export type Member = {
  id: string;
  email: string;
  role: Summary["role"];
  mfa: boolean;
};
export type Invitation = {
  id: string;
  email: string;
  role: Summary["role"];
  expiresAt: string;
};
export type Detail = Summary &
  Brand & { revision: number; members: Member[]; invitations: Invitation[] };
// The page that somebody asked for before the sign-in. Only our own pages.
export const pageAfter = (value: unknown) =>
  typeof value === "string" && /^\/workspace(?:\/[\w-]+)+$/.test(value)
    ? value
    : "";
export const signInAt = (page: unknown) => {
  const next = pageAfter(page);
  return "/account" + (next && "?next=" + next);
};
