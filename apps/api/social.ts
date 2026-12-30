import { JsonBody } from "./api-body";
import {
  Controller,
  Get,
  Post,
  Header,
  Body,
  Param,
  Req,
  Res,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { principal, origin, type Actor } from "./identity";
import { member, scoped, parse, audit } from "./workspaces";
import { redis } from "./limits";
import { settings } from "../../packages/providers";
import {
  version,
  FacebookError,
  scopes,
  fixtures,
  checkPage,
  revoke,
  exchange,
  type Account,
} from "../../packages/providers/facebook";
import type { PageIdentity } from "../../packages/contracts/social";
import type { Prisma } from "@prisma/client";
import { pageAllowed, pageOpen, pageSends } from "../../packages/db/delivery";
import { lock, tokenKeys, unlock } from "../../packages/providers/keys";
const callback = origin + "/v1/facebook/callback";
const demo = settings().DEMO_ENABLED;
function configured(w: string) {
  return !!(
    pageAllowed(w) &&
    /^\d+$/.test(process.env.META_APP_ID ?? "") &&
    process.env.META_APP_SECRET
  );
}
function key(simulated: boolean) {
  if (simulated && demo)
    return [
      createHash("sha256")
        .update("demo-facebook:" + process.env.SESSION_SECRET)
        .digest(),
    ];
  if (!simulated) return tokenKeys("META_TOKEN_KEY");
  throw new ForbiddenException();
}
const identity = (a: Account): PageIdentity => ({
  id: a.id,
  name: a.name,
  simulated: a.simulated,
});
type Tx = Prisma.TransactionClient;
async function owned<T>(actor: Actor, w: string, fn: (tx: Tx) => Promise<T>) {
  return scoped(actor, w, async (tx) => {
    if ((await member(tx, actor, w)).role !== "owner")
      throw new ForbiddenException();
    return fn(tx);
  });
}
function picker(w: string, a: Actor) {
  return "fb:pick:" + w + ":" + a.id + ":" + a.sessionId;
}
function error(e: unknown) {
  return e instanceof FacebookError
    ? e.message
    : "Connection failed. Reconnect Facebook.";
}
const startRequest = z.strictObject({
  simulated: z.boolean(),
  campaign: z.uuid().optional(),
  slot: z.int().min(0).max(27).optional(),
});
const changeRequest = z.strictObject({
  action: z.enum(["select", "health", "disconnect", "revoke"]),
  page: z.string().max(80),
  revision: z.int().nonnegative(),
});
@Controller("v1/facebook")
export class Social {
  @Post(":wid/start")
  @JsonBody(startRequest)
  async start(
    @Req() req: Request,
    @Param("wid") w: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(startRequest, raw);
    if (input.simulated ? !demo : !configured(w))
      throw new ForbiddenException();
    await owned(actor, w, (tx) => audit(tx, actor, w, "facebook_start"));
    const state = randomBytes(32).toString("hex");
    await redis.set(
      "fb:state:" + state,
      JSON.stringify({
        ...input,
        w,
        owner: actor.id,
        session: actor.sessionId,
      }),
      "EX",
      600,
    );
    const params = new URLSearchParams({
      state,
      redirect_uri: callback,
      response_type: "code",
      scope: scopes.join(","),
      client_id: process.env.META_APP_ID ?? "",
    });
    return {
      url: input.simulated
        ? callback + "?code=demo&state=" + state
        : "https://www.facebook.com/" + version + "/dialog/oauth?" + params,
    };
  }
  @Get("callback")
  @Header("Referrer-Policy", "no-referrer")
  @Header("Cache-Control", "no-store")
  async callback(@Req() req: Request, @Res() res: Response) {
    const actor = await principal(req);
    const state = parse(z.string().regex(/^[a-f0-9]{64}$/), req.query.state);
    const raw = await redis.getdel("fb:state:" + state);
    if (!raw) throw new BadRequestException("Expired or used OAuth state.");
    const { w, owner, session, campaign, slot, simulated } = JSON.parse(raw);
    if (owner !== actor.id || session !== actor.sessionId)
      throw new ForbiddenException();
    await owned(actor, w, (tx) => audit(tx, actor, w, "facebook_callback"));
    const k = picker(w, actor);
    await redis.del(k);
    try {
      if (req.query.error || typeof req.query.code !== "string")
        throw new FacebookError("Facebook consent denied");
      if (simulated ? !demo || req.query.code !== "demo" : !configured(w))
        throw new FacebookError("Invalid provider configuration");
      const accounts = simulated
        ? fixtures()
        : (await exchange(req.query.code, callback)).filter((a) =>
            pageOpen(a.id),
          );
      if (!accounts.length)
        throw new FacebookError(
          "Wrong account. Select a Page that this server may use.",
        );
      await redis.set(
        k,
        JSON.stringify({
          simulated,
          sealed: lock(accounts, k, key(simulated)),
        }),
        "EX",
        300,
      );
    } catch (e) {
      await redis.set(k, JSON.stringify({ notice: error(e) }), "EX", 300);
    }
    res.redirect(
      303,
      origin +
        "/workspace/reviews/" +
        w +
        (campaign ? "?campaign=" + campaign + "&slot=" + (slot ?? 0) : ""),
    );
  }
  @Get(":wid")
  @Header("Cache-Control", "private, no-store")
  async read(@Req() req: Request, @Param("wid") w: string) {
    const actor = await principal(req);
    const row = await owned(actor, w, (tx) =>
      tx.social_connections.findUnique({ where: { workspace_id: w } }),
    );
    const k = picker(w, actor);
    const pending = JSON.parse((await redis.get(k)) ?? "{}");
    const options = pending.sealed
      ? unlock<Account[]>(pending.sealed, k, key(pending.simulated)).map(
          identity,
        )
      : [];
    const active = row?.secret && row.actor === actor.id;
    return {
      revision: row?.revision ?? 0,
      configured: configured(w),
      enabled: configured(w) && pageSends(),
      demo,
      options,
      notice: pending.notice ?? "",
      health:
        active && row.expires_at && row.expires_at <= new Date()
          ? "Expired or revoked token"
          : row?.actor !== actor.id
            ? "Disconnected"
            : (row?.health ?? "Disconnected"),
      page: active
        ? { id: row.page_id, name: row.page_name, simulated: row.simulated }
        : null,
      expires: active ? row.expires_at : null,
      scopes: active ? row.scopes : [],
    };
  }
  @Post(":wid")
  @JsonBody(changeRequest)
  async change(
    @Req() req: Request,
    @Param("wid") w: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const { action, page, revision } = parse(changeRequest, raw);
    const k = picker(w, actor);
    const prior = await owned(actor, w, (tx) =>
      tx.social_connections.findUnique({ where: { workspace_id: w } }),
    );
    if (revision !== undefined && revision !== (prior?.revision ?? 0))
      throw new ConflictException("Refresh connection.");
    let next: Account | undefined;
    let health = "Healthy";
    if (action === "select") {
      const pending = JSON.parse((await redis.get(k)) ?? "{}");
      if (!pending.sealed)
        throw new ConflictException("Restart Facebook authorization.");
      next = unlock<Account[]>(pending.sealed, k, key(pending.simulated)).find(
        (a) => a.id === page,
      );
      if (!next) throw new BadRequestException("Wrong account");
    } else {
      if (!prior?.secret || prior.actor !== actor.id || prior.page_id !== page)
        throw new ConflictException("Reconnect this Page.");
      if (action === "disconnect") health = "Disconnected";
      else {
        try {
          const a = unlock<Account>(
            prior.secret,
            w + ":" + actor.id,
            key(prior.simulated),
          );
          if (action === "revoke") {
            await revoke(a);
            health = "Revoked";
          } else
            await checkPage(a, {
              id: page,
              name: prior.page_name,
              simulated: prior.simulated,
            });
        } catch (e) {
          if (action === "revoke") throw new BadRequestException(error(e));
          health = error(e);
        }
      }
    }
    const account = next;
    await owned(actor, w, async (tx) => {
      const current = await tx.social_connections.findUnique({
        where: { workspace_id: w },
      });
      if (current?.revision !== prior?.revision)
        throw new ConflictException("Refresh connection.");
      if (
        await tx.reviews.count({
          where: {
            workspace_id: w,
            delivery: { path: ["status"], equals: "sending" },
          },
        })
      )
        throw new ConflictException("Delivery in progress.");
      const shared = { health, updated_at: new Date() };
      if (account) {
        const data = {
          ...shared,
          actor: actor.id,
          page_id: account.id,
          page_name: account.name,
          simulated: account.simulated,
          secret: lock(account, w + ":" + actor.id, key(account.simulated)),
          scopes: account.grants,
          expires_at: new Date(account.expires),
        };
        await tx.social_connections.upsert({
          where: { workspace_id: w },
          create: { workspace_id: w, ...data },
          update: { ...data, revision: { increment: 1 } },
        });
      } else
        await tx.social_connections.update({
          where: { workspace_id: w },
          data: {
            ...shared,
            revision: { increment: 1 },
            ...(action === "health" ? {} : { secret: null }),
          },
        });
      await audit(tx, actor, w, "facebook_" + action, page);
    });
    await redis.del(k);
    return { health };
  }
}
