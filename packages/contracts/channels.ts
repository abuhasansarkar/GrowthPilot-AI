import { z } from "zod";
import { networkFor, networkIds, networks, type Network } from "./demo";
import type { Item } from "./studio";
import type { PageIdentity } from "./social";
const network = z.enum(networkIds as [Network, ...Network[]]);
// Set to true once the network has approved the app for customers.
export const channelFlags: Record<Network, string> = {
  linkedin: "LINKEDIN_LIVE",
  instagram: "INSTAGRAM_LIVE",
  google: "GOOGLE_BUSINESS_LIVE",
  threads: "THREADS_LIVE",
  pinterest: "PINTEREST_LIVE",
};
// The account that the reviewer approves together with the text.
export const channelIdentity = z.strictObject({
  network,
  id: z.string().min(1).max(300),
  name: z.string().min(1).max(200),
});
export type ChannelIdentity = z.infer<typeof channelIdentity>;
export const channelStart = z.strictObject({
  campaign: z.uuid().optional(),
  slot: z.int().min(0).max(27).optional(),
});
export const channelChange = z.strictObject({
  action: z.enum(["select", "check", "disconnect"]),
  account: z.string().max(300).optional(),
  revision: z.int().positive(),
});
export const channelSend = z.strictObject({
  id: z.uuid(),
  version: z.int().positive(),
});
export type ChannelState = {
  // The server has the app of this network.
  ready: boolean;
  // The server may post with it.
  enabled: boolean;
  health: string;
  account: { id: string; name: string } | null;
  options: { id: string; name: string }[];
  expires: string | null;
  notice: string;
  revision: number;
};
export type ChannelStates = Record<Network, ChannelState>;
type Guide = { title: string; unit: string; needs: string; posts: string };
export const channelGuides: Record<Network, Guide> = {
  instagram: {
    title: "Instagram professional",
    unit: "account",
    needs:
      "An Instagram Business or Creator account that is linked to a Facebook Page you manage.",
    posts: "One square image with a caption and alt text.",
  },
  linkedin: {
    title: "LinkedIn Page",
    unit: "Page",
    needs: "A LinkedIn Page where you are a super admin.",
    posts: "Text with one image, or text with a link card.",
  },
  google: {
    title: "Google Business Profile",
    unit: "location",
    needs: "A verified Business Profile that you own or manage.",
    posts:
      "A standard update with a Learn more button and one optional image. Google checks each post before it appears.",
  },
  threads: {
    title: "Threads",
    unit: "profile",
    needs: "A public Threads profile.",
    posts: "Text with the link, and one optional image.",
  },
  pinterest: {
    title: "Pinterest",
    unit: "board",
    needs: "A Pinterest business account with a public board.",
    posts: "One tall image with a title, a description and its own link.",
  },
};
export const channelProblem = (item: Item) => {
  const n = networkFor(item.channel);
  return n ? networks[n].problem(item) : "Unsupported channel.";
};
// A receipt has the same shape for every network.
export const asPage = (c: ChannelIdentity): PageIdentity => ({
  id: c.id,
  name: c.name,
  simulated: false,
});
// Google decides after the request whether a post appears.
export const postStates = {
  live: "Live",
  processing: "The network is still checking this post.",
  rejected: "The network rejected this post.",
} as const;
export type PostState = keyof typeof postStates;
// Warn while there is still time to sign in again.
export const endsSoon = (expires: string | Date | null, now = Date.now()) =>
  !!expires && new Date(expires).getTime() - now < 7 * 86400000;
