import { googleAction, googleProblem } from "./google";
import { imageProblem, instagramAction } from "./instagram";
import { linkedInAction, linkedInProblem } from "./linkedin";
import { pinterestAction, pinterestProblem } from "./pinterest";
import { threadsAction, threadsProblem } from "./threads";
export const networks = {
  linkedin: {
    channel: "LinkedIn",
    action: linkedInAction,
    problem: linkedInProblem,
  },
  instagram: {
    channel: "Instagram",
    action: instagramAction,
    problem: imageProblem,
  },
  google: {
    channel: "Google Business",
    action: googleAction,
    problem: googleProblem,
  },
  threads: {
    channel: "Threads",
    action: threadsAction,
    problem: threadsProblem,
  },
  pinterest: {
    channel: "Pinterest",
    action: pinterestAction,
    problem: pinterestProblem,
  },
} as const;
export type Network = keyof typeof networks;
export const networkIds = Object.keys(networks) as Network[];
export const networkFor = (channel?: string) =>
  networkIds.find((n) => networks[n].channel === channel);
type Bound = Partial<Record<Network, string>>;
export const boundNetwork = (snapshot?: Bound) =>
  networkIds.find((n) => snapshot?.[n]);
export function demoName(snapshot: Bound) {
  const n = boundNetwork(snapshot);
  return n && networks[n].channel + " demo @" + snapshot[n];
}
