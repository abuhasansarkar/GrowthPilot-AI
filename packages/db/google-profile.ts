import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { settings } from "../providers";
import { ChannelError } from "../providers/channels";
import {
  demoProfile,
  realProfile,
  type Profile,
} from "../providers/business-profile";
import type { GoogleDesk, GoogleReview } from "../contracts/google-profile";
import { channelReady, channelSends, readGrant } from "./channels";
type Tx = Prisma.TransactionClient;
export type Opened = {
  state: GoogleDesk["state"];
  demo: boolean;
  revision: number;
  account: string | null;
  issue: string | null;
  canReply: boolean;
  profile: Profile | null;
};
// The profile of this owner. A demo server never talks to Google.
export async function openProfile(
  tx: Tx,
  workspace_id: string,
  actor: string,
): Promise<Opened> {
  const demo = settings().DEMO_ENABLED;
  const closed: Opened = {
    state: "connect",
    demo,
    revision: 0,
    account: null,
    issue: null,
    canReply: false,
    profile: null,
  };
  if (demo) {
    const row = await tx.google_demo_accounts.findUnique({
      where: { workspace_id },
    });
    if (!row?.connected || row.actor !== actor)
      return { ...closed, revision: row?.revision ?? 0 };
    const said = await tx.google_replies.findMany({
      where: { workspace_id, simulated: true, sent_at: { not: null } },
      orderBy: { created_at: "desc" },
      take: 50,
    });
    return {
      ...closed,
      state: "ready",
      revision: row.revision,
      account: "@" + row.handle,
      canReply: true,
      profile: demoProfile(
        row.handle,
        said.map((s) => ({ review: s.review, text: s.body, at: s.sent_at! })),
      ),
    };
  }
  if (!channelReady("google", workspace_id)) return { ...closed, state: "off" };
  const found = await readGrant(tx, workspace_id, "google", actor);
  if (!found?.account) return closed;
  const account = found.account.name;
  if (found.row.health !== "Healthy")
    return {
      ...closed,
      state: "issue",
      account,
      issue: "Connect your Google profile again.",
    };
  return {
    ...closed,
    state: "ready",
    account,
    canReply: channelSends("google", workspace_id),
    profile: realProfile(found.grant, found.account),
  };
}
// What the owner can do about a refusal. Provider texts stay in the log.
export function googleIssue(e: unknown) {
  if (!(e instanceof ChannelError))
    return "Google sent an answer that GrowthPilot cannot read. Try again later.";
  if (e.message.startsWith("Expired"))
    return "Connect your Google profile again.";
  if (e.message.startsWith("Denied"))
    return "Google did not allow this. Check that you still manage this profile, then connect it again.";
  if (e.message.startsWith("Rate"))
    return "Google is busy. Try again in a few minutes.";
  return "Google did not answer. Try again in a few minutes.";
}
export const open = (r: GoogleReview) =>
  !r.reply || r.reply.state === "rejected";
// The same review gives the same notice. An edited review gives a new one.
export function noticeId(r: Pick<GoogleReview, "id" | "at">) {
  const h = createHash("sha256")
    .update(r.id + "|" + r.at)
    .digest("hex");
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    "8" + h.slice(13, 16),
    "a" + h.slice(17, 20),
    h.slice(20, 32),
  ].join("-");
}
