import { z } from "zod";
import { lengthOf, type Item } from "./studio";
export const profiles = ["studio_demo", "harbor_demo"] as const;
export const demoLimit = 3;
export const demoAction = (accounts: readonly [string, ...string[]]) =>
  z.discriminatedUnion("action", [
    z.strictObject({
      action: z.literal("connect"),
      handle: z.enum(accounts),
      revision: z.int().nonnegative(),
    }),
    z.strictObject({
      action: z.literal("revoke"),
      revision: z.int().positive(),
    }),
    z.strictObject({
      action: z.literal("publish"),
      id: z.uuid(),
      version: z.int().positive(),
      revision: z.int().positive(),
    }),
    z.strictObject({ action: z.literal("verify"), id: z.uuid() }),
  ]);
export const instagramAction = demoAction(profiles);
export type InstagramState = {
  handle: string | null;
  revision: number;
  connected: boolean;
  used: number;
};
export type InstagramReceipt = {
  media: string;
  digest: string;
  at: string;
  simulated: true;
};
export function imageProblem(item: Item) {
  if (item.channel !== "Instagram" || item.graphic?.layout !== "square")
    return "Attach a square graphic in Studio for Instagram simulation.";
  if (!item.graphic.alt.trim()) return "Add image alt text.";
  if (lengthOf(item) > 2200)
    return "Shorten the caption and tracked URL to 2,200 characters.";
}
