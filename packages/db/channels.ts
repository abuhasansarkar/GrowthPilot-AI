import type { Prisma } from "@prisma/client";
import { db } from ".";
import { settings } from "../providers";
import { tokenKeys, lock, unlock } from "../providers/keys";
import { mediaLink } from "../providers/media";
import { photo } from "../providers/photo";
import {
  ChannelError,
  channels,
  type Grant,
  type Posting,
} from "../providers/channels";
import {
  channelFlags,
  channelProblem,
  type ChannelIdentity,
  type ChannelState,
  type ChannelStates,
} from "../contracts/channels";
import { networkIds, networks, type Network } from "../contracts/demo";
import type { Review } from "../contracts/review";
import { asOwner, currentApproval, graphic, permalink } from "./delivery";
import { Held } from "./held";
type Tx = Prisma.TransactionClient;
const context = (w: string, network: string) => "channel:" + network + ":" + w;
const keys = () => tokenKeys("TOKEN_KEY");
// A network reviews the app before customers may use it. Until then one
// workspace of the owner can connect, so that the review can be recorded.
export function channelReady(network: Network, w: string) {
  const env = process.env;
  return (
    !settings().DEMO_ENABLED &&
    keys().length > 0 &&
    channels[network].keys.every((k) => env[k]) &&
    (env[channelFlags[network]] === "true" || env.CHANNEL_TEST_WORKSPACE === w)
  );
}
export const channelSends = (network: Network, w: string) =>
  settings().LIVE_PUBLISH_ENABLED && channelReady(network, w);
const where = (workspace_id: string, network: Network) => ({
  workspace_id_network: { workspace_id, network },
});
export const reconnectText = (n: Network) => "Reconnect " + networks[n].channel;
export async function channelStates(
  tx: Tx,
  workspace_id: string,
  actor: string,
): Promise<ChannelStates> {
  const rows = await tx.channel_connections.findMany({
    where: { workspace_id },
  });
  const state = (n: Network): ChannelState => {
    const row = rows.find((r) => r.network === n && r.actor === actor);
    const open = !!row?.secret;
    const over = !!row?.expires_at && row.expires_at <= new Date();
    return {
      ready: channelReady(n, workspace_id),
      enabled: channelSends(n, workspace_id),
      health: !row ? "Disconnected" : open && over ? "Expired" : row.health,
      account:
        open && row.account_id && row.account_name
          ? { id: row.account_id, name: row.account_name }
          : null,
      options: open ? (row.options as { id: string; name: string }[]) : [],
      expires: open ? (row.expires_at?.toISOString() ?? null) : null,
      notice: "",
      revision: rows.find((r) => r.network === n)?.revision ?? 0,
    };
  };
  return Object.fromEntries(
    networkIds.map((n) => [n, state(n)]),
  ) as ChannelStates;
}
// The accounts that new drafts of a network are bound to.
export async function channelAccounts(
  tx: Tx,
  workspace_id: string,
  owner: string,
) {
  const states = await channelStates(tx, workspace_id, owner);
  const bound: Partial<Record<Network, ChannelIdentity>> = {};
  for (const n of networkIds) {
    const s = states[n];
    if (s.ready && s.account && s.health === "Healthy")
      bound[n] = { network: n, ...s.account };
  }
  return bound;
}
export async function saveGrant(
  tx: Tx,
  workspace_id: string,
  network: Network,
  actor: string,
  grant: Grant,
) {
  const prior = await tx.channel_connections.findUnique({
    where: where(workspace_id, network),
  });
  const { accounts } = grant;
  // The same account stays selected. A single account needs no choice.
  const pick =
    accounts.find((a) => a.id === prior?.account_id) ??
    (accounts.length === 1 ? accounts[0] : undefined);
  const data = {
    actor,
    account_id: pick?.id ?? null,
    account_name: pick?.name ?? null,
    options: accounts.map(({ id, name }) => ({ id, name })),
    secret: lock(grant, context(workspace_id, network), keys()),
    health: "Healthy",
    expires_at: grant.expires ? new Date(grant.expires) : null,
    renew_at: grant.renew ? new Date(grant.renew) : null,
    updated_at: new Date(),
  };
  await tx.channel_connections.upsert({
    where: where(workspace_id, network),
    create: { workspace_id, network, ...data },
    update: { ...data, revision: { increment: 1 } },
  });
}
export async function readGrant(
  tx: Tx,
  workspace_id: string,
  network: Network,
  actor: string,
) {
  const row = await tx.channel_connections.findUnique({
    where: where(workspace_id, network),
  });
  if (!row?.secret || row.actor !== actor) return null;
  const grant = unlock<Grant>(
    row.secret,
    context(workspace_id, network),
    keys(),
  );
  return {
    row,
    grant,
    account: grant.accounts.find((a) => a.id === row.account_id),
  };
}
export async function openChannel(
  tx: Tx,
  workspace_id: string,
  actor: string,
  expected: ChannelIdentity,
  send = true,
) {
  const { network } = expected,
    name = networks[network].channel;
  if (!channelReady(network, workspace_id))
    throw new Held(name + " is not available on this server.");
  if (send && !channelSends(network, workspace_id))
    throw new Held("Publishing is turned off on this server.");
  const found = await readGrant(tx, workspace_id, network, actor);
  if (!found?.account) throw new Held(reconnectText(network) + " in Channels.");
  if (found.account.id !== expected.id)
    throw new Held(
      "Wrong account. Reconnect the approved " +
        name +
        " account or request a new approval.",
    );
  if (
    found.row.health !== "Healthy" ||
    (found.row.expires_at && found.row.expires_at <= new Date())
  )
    throw new Held(
      "Expired or revoked access. " + reconnectText(network) + " in Channels.",
    );
  return { grant: found.grant, account: found.account };
}
export async function dropChannel(
  tx: Tx,
  workspace_id: string,
  network: Network,
  health: string,
) {
  await tx.channel_connections.updateMany({
    where: { workspace_id, network },
    data: {
      health,
      ...(health === "Disconnected"
        ? { secret: null, options: [], renew_at: null, expires_at: null }
        : {}),
      revision: { increment: 1 },
      updated_at: new Date(),
    },
  });
}
// Everything a delivery needs. Nothing while the linked article is not public.
export async function prepareChannel(
  tx: Tx,
  workspace_id: string,
  actor: string,
  r: Review,
): Promise<{ channel: ChannelIdentity; posting: Posting } | undefined> {
  const { channel, item } = r.snapshot;
  if (!channel || item.channel !== networks[channel.network].channel)
    throw new Held("Missing channel approval.");
  await currentApproval(tx, workspace_id, r);
  const problem = channelProblem(item);
  if (problem) throw new Held(problem);
  const access = await openChannel(tx, workspace_id, actor, channel);
  const cta = await permalink(tx, workspace_id, r);
  if (!cta) return;
  const image = await photo(item, await graphic(tx, workspace_id, r));
  return {
    channel,
    posting: {
      ...access,
      item: { ...item, cta },
      ...(item.graphic
        ? { picture: { ...image, url: mediaLink(workspace_id, r) } }
        : {}),
    },
  };
}
// Runs every hour. A network that refuses a new token asks the owner to sign in again.
export async function renewChannels(using = channels) {
  const due = await db.$queryRaw<
    { workspace: string; network: Network }[]
  >`SELECT workspace,network FROM channel_renewals()`;
  let renewed = 0;
  for (const { workspace, network } of due) {
    const found = await asOwner(workspace, async (tx, owner) =>
      owner.valid ? readGrant(tx, workspace, network, owner.id) : null,
    ).catch(() => null);
    const renew = using[network].renew;
    if (!found || !renew) continue;
    const save = (data: Prisma.channel_connectionsUpdateManyMutationInput) =>
      asOwner(workspace, (tx) =>
        tx.channel_connections.updateMany({
          // Somebody may have connected again in the meantime.
          where: {
            workspace_id: workspace,
            network,
            revision: found.row.revision,
          },
          data: { ...data, updated_at: new Date() },
        }),
      );
    try {
      const grant = await renew.call(using[network], found.grant);
      await save({
        secret: lock(grant, context(workspace, network), keys()),
        expires_at: grant.expires ? new Date(grant.expires) : null,
        renew_at: grant.renew ? new Date(grant.renew) : null,
        revision: { increment: 1 },
      });
      renewed++;
    } catch (e) {
      const refused =
        e instanceof ChannelError &&
        /^(Expired|Denied|Provider)/.test(e.message);
      await save(
        refused
          ? { health: reconnectText(network), revision: { increment: 1 } }
          : { renew_at: new Date(Date.now() + 6 * 3600000) },
      );
    }
  }
  return renewed;
}
