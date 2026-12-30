import type { Network } from "../../contracts/demo";
import type { Channel } from "./base";
import { google } from "./google";
import { instagram } from "./instagram";
import { linkedin } from "./linkedin";
import { pinterest } from "./pinterest";
import { threads } from "./threads";
export * from "./base";
export const channels: Record<Network, Channel> = {
  linkedin: linkedin(),
  instagram: instagram(),
  google: google(),
  threads: threads(),
  pinterest: pinterest(),
};
