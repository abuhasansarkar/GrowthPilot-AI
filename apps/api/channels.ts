import * as reply from "../../packages/contracts/publishing-responses";
import {
  JsonBody,
  Creates,
  BrowserReturn,
  Returns,
  FileReply,
} from "./api-body";

import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  channelChange,
  channelStart,
  type ChannelStates,
} from "../../packages/contracts/channels";
import {
  networkIds,
  networks,
  type Network,
} from "../../packages/contracts/demo";
import type { Review } from "../../packages/contracts/review";
import {
  channelReady,
  channelStates,
  dropChannel,
  readGrant,
  saveGrant,
} from "../../packages/db/channels";
import { artwork, asOwner, Held } from "../../packages/db/delivery";
import { draw } from "../../packages/db/pictures";
import { ChannelError, channels } from "../../packages/providers/channels";
import { mediaTicket } from "../../packages/providers/media";
import { photo } from "../../packages/providers/photo";
import { origin, principal, type Actor } from "./identity";
import { providerReturn } from "./connect";
import { recall, redis, throttle } from "./limits";
import { audit, member, parse, scoped } from "./workspaces";
type Tx = Prisma.TransactionClient;
const callback = origin + "/v1/channels/callback";
const network = z.enum(networkIds as [Network, ...Network[]]);
async function owned<T>(actor: Actor, w: string, fn: (tx: Tx) => Promise<T>) {
  return scoped(actor, w, async (tx) => {
    if ((await member(tx, actor, w)).role !== "owner")
      throw new ForbiddenException();
    return fn(tx);
  });
}
const note = (w: string, a: Actor) =>
  "channel:note:" + w + ":" + a.id + ":" + a.sessionId;
// Says once more why the last sign-in on this device did not work.
export async function withNotice(w: string, a: Actor, states: ChannelStates) {
  const last = JSON.parse((await recall(note(w, a))) ?? "{}");
  const n = network.safeParse(last.network).data;
  if (n) states[n].notice = String(last.notice);
  return states;
}
const saved = z.object({
  network,
  w: z.uuid(),
  owner: z.string(),
  session: z.string(),
  campaign: z.string().optional(),
  slot: z.number().optional(),
});
const finished = providerReturn("channel:state:", async (actor, raw, code) => {
  const s = saved.parse(raw),
    { w, network: n } = s;
  await owned(actor, w, (tx) => audit(tx, actor, w, "channel_callback", n));
  let notice = "";
  try {
    if (!code)
      throw new ChannelError(networks[n].channel + " access was not allowed.");
    if (!channelReady(n, w))
      throw new ChannelError("Invalid provider configuration.");
    const grant = await channels[n].exchange(code, callback);
    await owned(actor, w, async (tx) => {
      await saveGrant(tx, w, n, actor.id, grant);
      await audit(tx, actor, w, "channel_connect", n);
    });
  } catch (e) {
    notice =
      e instanceof ChannelError
        ? e.message
        : "Connection failed. Connect " + networks[n].channel + " again.";
  }
  if (notice)
    await redis.set(
      note(w, actor),
      JSON.stringify({ network: n, notice }),
      "EX",
      300,
    );
  const query = new URLSearchParams({
    ...(s.campaign ? { campaign: s.campaign, slot: String(s.slot ?? 0) } : {}),
    view: "channels",
  });
  return {
    workspace: w,
    channel: networks[n].channel,
    notice,
    path: "/workspace/reviews/" + w + "?" + query,
  };
});
@Controller("v1/channels")
export class Channels {
  @Post(":wid/:network/start")
  @Creates(reply.link)
  @JsonBody(channelStart)
  async start(
    @Req() req: Request,
    @Param("wid") w: string,
    @Param("network") name: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      input = parse(channelStart, raw),
      n = parse(network, name);
    await owned(actor, w, (tx) => audit(tx, actor, w, "channel_start", n));
    if (!channelReady(n, w))
      throw new ForbiddenException(
        networks[n].channel + " is not available on this server.",
      );
    const state = randomBytes(32).toString("hex");
    await redis.set(
      "channel:state:" + state,
      JSON.stringify({
        ...input,
        network: n,
        w,
        owner: actor.id,
        session: actor.sessionId,
        app: actor.app,
      }),
      "EX",
      600,
    );
    return { url: channels[n].authorize(state, callback) };
  }
  @Get("callback")
  @BrowserReturn()
  @Header("Referrer-Policy", "no-referrer")
  @Header("Cache-Control", "no-store")
  callback(@Req() req: Request, @Res() res: Response) {
    return finished(req, res);
  }
  @Get(":wid")
  @Returns(reply.channels)
  @Header("Cache-Control", "private, no-store")
  async read(
    @Req() req: Request,
    @Param("wid") w: string,
  ): Promise<ChannelStates> {
    const actor = await principal(req);
    return withNotice(
      w,
      actor,
      await owned(actor, w, (tx) => channelStates(tx, w, actor.id)),
    );
  }
  @Post(":wid/:network")
  @Creates(reply.channelHealth)
  @JsonBody(channelChange)
  async change(
    @Req() req: Request,
    @Param("wid") w: string,
    @Param("network") name: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      { action, account, revision } = parse(channelChange, raw),
      n = parse(network, name);
    // Access can always be taken back, also after the plan has ended.
    if (action === "disconnect") actor.checkWrite = false;
    const found = await owned(actor, w, (tx) => readGrant(tx, w, n, actor.id));
    const fresh = (now?: number) => {
      if (now !== revision) throw new ConflictException("Refresh connection.");
    };
    if (!found) throw new ConflictException("Connect this channel first.");
    fresh(found.row.revision);
    let health = "Healthy",
      warning = "";
    if (action === "check") {
      if (!found.account) throw new ConflictException("Choose an account.");
      try {
        await channels[n].check(found.grant, found.account);
      } catch (e) {
        if (!(e instanceof ChannelError) || /^(Unknown|Rate)/.test(e.message))
          throw new ConflictException(
            networks[n].channel + " did not answer. Try again shortly.",
          );
        health = "Reconnect " + networks[n].channel;
        warning = e.message;
      }
    }
    // The local copy goes in any case. A failed revocation is reported.
    if (action === "disconnect" && channels[n].revoke)
      await channels[n].revoke(found.grant).catch(() => {
        warning =
          "Disconnected here. Also remove this app in your " +
          networks[n].channel +
          " settings.";
      });
    await owned(actor, w, async (tx) => {
      const row = await tx.channel_connections.findUnique({
        where: { workspace_id_network: { workspace_id: w, network: n } },
      });
      fresh(row?.revision);
      if (action !== "check") {
        const busy = await tx.reviews.count({
          where: {
            workspace_id: w,
            delivery: { path: ["status"], equals: "sending" },
          },
        });
        if (busy) throw new ConflictException("Delivery in progress.");
      }
      if (action === "disconnect") await dropChannel(tx, w, n, "Disconnected");
      else if (action === "check") await dropChannel(tx, w, n, health);
      else {
        const next = found.grant.accounts.find((a) => a.id === account);
        if (!next) throw new BadRequestException("Wrong account");
        await tx.channel_connections.update({
          where: { workspace_id_network: { workspace_id: w, network: n } },
          data: {
            account_id: next.id,
            account_name: next.name,
            revision: { increment: 1 },
            updated_at: new Date(),
          },
        });
      }
      await audit(tx, actor, w, "channel_" + action, n);
    });
    await redis.del(note(w, actor));
    return { health, warning };
  }
}
// Networks that load images themselves get the approved picture here.
@Controller("v1/media")
export class Media {
  @Get(":token/image.jpg")
  @FileReply("image/jpeg", 200)
  @Header("Cache-Control", "private, max-age=300")
  @Header("X-Robots-Tag", "noindex")
  async image(@Param("token") token: string) {
    const ticket = token.length < 1000 ? mediaTicket(token) : null;
    if (!ticket) throw new NotFoundException();
    await throttle("media:" + ticket.review, 60);
    const found = await asOwner(ticket.workspace, async (tx) => {
      const r = (await tx.reviews.findFirst({
        where: {
          workspace_id: ticket.workspace,
          id: ticket.review,
          hash: ticket.hash,
          state: "approved",
        },
      })) as unknown as Review | null;
      const art = r && (await artwork(tx, ticket.workspace, r));
      return art ? { art, item: r.snapshot.item } : null;
    }).catch((e: unknown) => {
      if (e instanceof Held) return null;
      throw e;
    });
    if (!found) throw new NotFoundException();
    const { jpeg } = await photo(found.item, await draw(found.art));
    return new StreamableFile(jpeg, { type: "image/jpeg" });
  }
}
