import * as reply from "../../packages/contracts/publishing-responses";
import {
  JsonBody,
  Creates,
  Returns,
  FileReply,
  BrowserReturn,
} from "./api-body";
import { ApiHeader, ApiQuery } from "@nestjs/swagger";

import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpException,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  type RawBodyRequest,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  formSignup,
  realSignup,
  signup,
} from "../../packages/contracts/followups";
import { enroll } from "../../packages/db/followups";
import { principal, origin, type Actor } from "./identity";
import { providerReturn } from "./connect";
import { recall, redis, throttle } from "./limits";
import { audit, member, parse, scoped } from "./workspaces";
import {
  csv,
  channelsTracked,
  query,
  siteEvent,
  type Query as Range,
  type SearchState,
} from "../../packages/contracts/insights";
import { day } from "../../packages/contracts/planner";
import { asOwner } from "../../packages/db/delivery";
import {
  connectionView,
  EventError,
  ingest,
  queueInsights,
  report,
} from "../../packages/db/insights";
import { settings } from "../../packages/providers";
import {
  formEvent,
  formKey,
  sameKey,
  sign,
  signingKey,
  verify,
} from "../../packages/providers/events";
import { features, rehearsal } from "../../packages/providers/features";
import { lock, tokenKeys, unlock } from "../../packages/providers/keys";
import {
  challenge,
  covers,
  demoProperties,
  exchange,
  scope,
  searchAllowed,
  SearchError,
  searchToday,
} from "../../packages/providers/search";
type Tx = Prisma.TransactionClient;
const master = process.env.SESSION_SECRET!;
const demo = settings().DEMO_ENABLED;
async function owned<T>(actor: Actor, w: string, fn: (tx: Tx) => Promise<T>) {
  return scoped(actor, w, async (tx) => {
    if ((await member(tx, actor, w)).role !== "owner")
      throw new ForbiddenException();
    return fn(tx);
  });
}
async function read(actor: Actor, w: string, input: Range) {
  const role = await scoped(actor, w, async (tx) => {
    const m = await member(tx, actor, w);
    if (m.role === "reviewer") throw new ForbiddenException();
    return m.role;
  });
  // Only the owner can read the connection row. Others get its safe fields.
  const connection = await asOwner(w, (tx) => connectionView(tx, w));
  return scoped(actor, w, (tx) => report(tx, w, role, connection, input));
}
// Real people only join on a server without the demo.
const taking = () => !rehearsal() && features().followups;
// The signed event of a website, alone or together with a signup.
const signedSignup = z.strictObject({ event: siteEvent, signup: realSignup });
async function accept(w: string, raw: Buffer | undefined, header: unknown) {
  const denied = new UnauthorizedException("Invalid signature.");
  if (
    !z.uuid().safeParse(w).success ||
    !raw ||
    raw.length > 4096 ||
    typeof header !== "string"
  )
    throw denied;
  const version = await asOwner(w, (tx) =>
    tx.event_keys.findUnique({ where: { workspace_id: w } }),
  ).catch(() => {
    throw denied;
  });
  if (!version || !verify(signingKey(master, w, version.version), raw, header))
    throw denied;
  const used = await redis
    .eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
      1,
      "events:" + w,
    )
    .catch(() => null);
  if (typeof used !== "number")
    throw new ServiceUnavailableException("Send the same event again later.");
  if (used > 600)
    throw new HttpException("Send the same event again later.", 429);
  let body: unknown;
  try {
    body = JSON.parse(raw.toString());
  } catch {
    throw new BadRequestException("Invalid event.");
  }
  const joined =
    taking() && body && typeof body === "object" && "signup" in body
      ? parse(signedSignup, body)
      : null;
  if (joined && joined.event.type !== "form_success")
    throw new BadRequestException("Only a sent form can have a signup.");
  const event = joined?.event ?? parse(siteEvent, body);
  return async (simulated: boolean, opt?: { actor: string; email: string }) => {
    try {
      return await asOwner(w, async (tx, owner) => {
        if (opt && (!owner.valid || owner.id !== opt.actor))
          throw new ForbiddenException();
        const status = await ingest(tx, w, event, simulated);
        if (joined && owner.valid && status === "accepted")
          return {
            status,
            enrollment: await enroll(
              tx,
              w,
              owner.id,
              event.id,
              joined.signup.email,
            ),
          };
        if (
          simulated &&
          opt &&
          event.type === "form_success" &&
          status === "accepted"
        ) {
          const enrollment = await enroll(
            tx,
            w,
            opt.actor,
            event.id,
            opt.email,
          );
          return { status, enrollment };
        }
        return { status };
      });
    } catch (e) {
      if (!(e instanceof EventError)) throw e;
      throw e.conflict
        ? new ConflictException(e.message)
        : new BadRequestException(e.message);
    }
  };
}
const keyRequest = z.strictObject({ replace: z.boolean() });
const startRequest = z.strictObject({ simulated: z.boolean() });
const searchRevision = z.int().nonnegative();
const changeRequest = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("select"),
    revision: searchRevision,
    property: z.string().max(500),
  }),
  z.strictObject({
    action: z.literal("import"),
    revision: searchRevision,
    from: z.iso.date(),
    to: z.iso.date(),
  }),
  z.strictObject({ action: z.literal("disconnect"), revision: searchRevision }),
]);
@Controller("v1/events")
export class SiteEvents {
  @Post(":wid")
  @Returns(reply.event)
  @JsonBody(z.union([siteEvent, signedSignup]))
  @ApiHeader({ name: "x-growthpilot-signature", required: true })
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>, @Param("wid") w: string) {
    const save = await accept(
      w,
      req.rawBody,
      req.headers["x-growthpilot-signature"],
    );
    return save(false);
  }
}
// Form tools of website platforms send the whole form. Only the fact that it
// was sent is kept. Without consent it is never matched to a post. The address
// is read when the form has both fields for follow-up emails, and only then.
@Controller("v1/forms")
export class FormLink {
  // Any form tool may send its own fields. They are not stored, except an
  // address that came with its consent.
  @Post(":wid/:key")
  @Returns(reply.form)
  @JsonBody(z.looseObject({}))
  @HttpCode(200)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Param("wid") w: string,
    @Param("key") key: string,
    @Body() body: unknown,
  ) {
    const denied = new NotFoundException();
    if (!z.uuid().safeParse(w).success || key.length > 100) throw denied;
    await throttle("form:" + w, 300);
    const version = await asOwner(w, (tx) =>
      tx.event_keys.findUnique({ where: { workspace_id: w } }),
    ).catch(() => null);
    if (!version || !sameKey(formKey(master, w, version.version), key))
      throw denied;
    const joined = taking() ? formSignup(body) : null;
    const id = req.rawBody?.length
      ? formEvent(master, w, req.rawBody)
      : "form-" + randomUUID();
    const status = await asOwner(w, async (tx, owner) => {
      const saved = await ingest(
        tx,
        w,
        {
          id,
          at: new Date().toISOString(),
          consent: false,
          type: "form_success",
        },
        false,
      );
      // The answer never tells a stranger whether an address is known here.
      if (joined && owner.valid && saved === "accepted")
        await enroll(tx, w, owner.id, id, joined.email);
      return saved;
    }).catch((e: unknown) => {
      // The tool sent the same form again.
      if (e instanceof EventError && e.conflict) return "duplicate";
      throw e;
    });
    return { status };
  }
}
@Controller("v1/workspaces/:wid/insights")
export class Insights {
  @Get()
  @Returns(reply.insights)
  @ApiQuery({ name: "from", type: String, format: "date" })
  @ApiQuery({ name: "to", type: String, format: "date" })
  @ApiQuery({ name: "campaign", required: false, type: String, format: "uuid" })
  @ApiQuery({ name: "channel", required: false, enum: [...channelsTracked] })
  @Header("Cache-Control", "private, no-store")
  async read(
    @Req() req: Request,
    @Param("wid") w: string,
    @Query() raw: unknown,
  ) {
    return read(await principal(req), w, parse(query, raw));
  }
  @Get("export")
  @FileReply("text/csv", 200)
  @ApiQuery({ name: "from", type: String, format: "date" })
  @ApiQuery({ name: "to", type: String, format: "date" })
  @ApiQuery({ name: "campaign", required: false, type: String, format: "uuid" })
  @ApiQuery({ name: "channel", required: false, enum: [...channelsTracked] })
  @Header("Cache-Control", "private, no-store")
  @Header("Content-Type", "text/csv; charset=utf-8")
  async export(
    @Req() req: Request,
    @Param("wid") w: string,
    @Query() raw: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const actor = await principal(req),
      input = parse(query, raw);
    const data = await read(actor, w, input);
    await scoped(actor, w, (tx) => audit(tx, actor, w, "insights_export"));
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="insights-${input.from}-${input.to}.csv"`,
    );
    return csv(data);
  }
  // Owner only. The key signs events from the website server.
  @Post("key")
  @Creates(reply.signingKey)
  @JsonBody(keyRequest)
  @Header("Cache-Control", "no-store")
  async key(
    @Req() req: Request,
    @Param("wid") w: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const { replace } = parse(keyRequest, raw);
    const row = await owned(actor, w, async (tx) => {
      await audit(
        tx,
        actor,
        w,
        replace ? "event_key_replace" : "event_key_show",
      );
      return tx.event_keys.upsert({
        where: { workspace_id: w },
        create: { workspace_id: w },
        update: replace
          ? { version: { increment: 1 }, updated_at: new Date() }
          : {},
      });
    });
    return {
      key: signingKey(master, w, row.version),
      url: origin + "/v1/events/" + w,
      form: origin + "/v1/forms/" + w + "/" + formKey(master, w, row.version),
    };
  }
  // Plays the website server for the local demo, through the same signature check.
  @Post("demo")
  @Returns(reply.event)
  @JsonBody(z.union([siteEvent, z.strictObject({ event: siteEvent, signup })]))
  @HttpCode(200)
  async demo(
    @Req() req: Request,
    @Param("wid") w: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    if (!demo) throw new ForbiddenException();
    const wrapped =
      raw && typeof raw === "object" && "signup" in raw
        ? parse(z.strictObject({ event: siteEvent, signup }), raw)
        : null;
    const event = wrapped?.event ?? parse(siteEvent, raw);
    if (
      wrapped &&
      (process.env.APP_ENV !== "local" || event.type !== "form_success")
    )
      throw new BadRequestException("Choose a local quote form.");
    const row = await owned(actor, w, (tx) =>
      tx.event_keys.upsert({
        where: { workspace_id: w },
        create: { workspace_id: w },
        update: {},
      }),
    );
    const body = JSON.stringify(event);
    const save = await accept(
      w,
      Buffer.from(body),
      sign(signingKey(master, w, row.version), body),
    );
    return save(
      true,
      wrapped ? { actor: actor.id, email: wrapped.signup.email } : undefined,
    );
  }
}
const callback = origin + "/v1/google-search/callback";
const configured = (w: string) =>
  !demo &&
  searchAllowed(w) &&
  !!process.env.GOOGLE_CLIENT_ID &&
  !!process.env.GOOGLE_CLIENT_SECRET &&
  !!tokenKey().length;
const tokenKey = () => tokenKeys("GSC_TOKEN_KEY");
const picker = (w: string, a: Actor) =>
  "gsc:pick:" + w + ":" + a.id + ":" + a.sessionId;
type Pending = {
  simulated: boolean;
  options: string[];
  sealed: string | null;
  notice?: string;
};
const saved = z.object({
  w: z.uuid(),
  simulated: z.boolean(),
  verifier: z.string(),
});
const finished = providerReturn("gsc:state:", async (actor, raw, code) => {
  const { w, simulated, verifier } = saved.parse(raw);
  const sites = await owned(actor, w, async (tx) => {
    await audit(tx, actor, w, "search_callback");
    return tx.sites.findMany({
      where: { workspace_id: w, verified_at: { not: null } },
    });
  });
  const k = picker(w, actor);
  let pending: Pending = { simulated, options: [], sealed: null };
  try {
    if (!code)
      throw new SearchError("revoked", "Google access was not allowed.");
    if (simulated ? !demo || code !== "demo" : !configured(w))
      throw new SearchError("revoked", "Invalid provider configuration.");
    const grant = simulated
      ? { refresh: null, properties: demoProperties }
      : await exchange(code, callback, verifier);
    pending.options = grant.properties.filter((p) =>
      sites.some((s) => covers(p, s.url)),
    );
    if (!pending.options.length)
      throw new SearchError(
        "revoked",
        "No property matches a verified website in this workspace.",
      );
    if (grant.refresh) pending.sealed = lock(grant.refresh, k, tokenKey());
  } catch (e) {
    pending = {
      ...pending,
      options: [],
      notice:
        e instanceof SearchError ? e.message : "Connection failed. Try again.",
    };
  }
  await redis.set(k, JSON.stringify(pending), "EX", 300);
  return {
    workspace: w,
    channel: "Search Console",
    notice: pending.notice ?? "",
    path: "/workspace/insights/" + w + "#setup",
  };
});
@Controller("v1/google-search")
export class GoogleSearch {
  @Post(":wid/start")
  @Creates(reply.link)
  @JsonBody(startRequest)
  async start(
    @Req() req: Request,
    @Param("wid") w: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const { simulated } = parse(startRequest, raw);
    if (simulated ? !demo : !configured(w)) throw new ForbiddenException();
    await owned(actor, w, (tx) => audit(tx, actor, w, "search_start"));
    const state = randomBytes(32).toString("hex"),
      verifier = randomBytes(32).toString("base64url");
    await redis.set(
      "gsc:state:" + state,
      JSON.stringify({
        w,
        simulated,
        verifier,
        owner: actor.id,
        session: actor.sessionId,
        app: actor.app,
      }),
      "EX",
      600,
    );
    return {
      url: simulated
        ? callback + "?code=demo&state=" + state
        : "https://accounts.google.com/o/oauth2/v2/auth?" +
          new URLSearchParams({
            state,
            scope,
            redirect_uri: callback,
            response_type: "code",
            access_type: "offline",
            prompt: "consent",
            code_challenge: challenge(verifier),
            code_challenge_method: "S256",
            client_id: process.env.GOOGLE_CLIENT_ID!,
          }),
    };
  }
  @Get("callback")
  @BrowserReturn()
  @Header("Referrer-Policy", "no-referrer")
  @Header("Cache-Control", "no-store")
  callback(@Req() req: Request, @Res() res: Response) {
    return finished(req, res);
  }
  @Get(":wid")
  @Returns(reply.search)
  @Header("Cache-Control", "private, no-store")
  async read(
    @Req() req: Request,
    @Param("wid") w: string,
  ): Promise<SearchState> {
    const actor = await principal(req);
    const [connection, row] = await owned(actor, w, async (tx) => [
      await connectionView(tx, w),
      await tx.search_connections.findUnique({ where: { workspace_id: w } }),
    ]);
    const pending: Partial<Pending> = JSON.parse(
      (await recall(picker(w, actor))) ?? "{}",
    );
    return {
      configured: configured(w),
      demo,
      notice: pending.notice ?? "",
      options: pending.options ?? [],
      revision: row?.revision ?? 0,
      connection,
    };
  }
  @Post(":wid")
  @Creates(reply.changed)
  @JsonBody(changeRequest)
  async change(
    @Req() req: Request,
    @Param("wid") w: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);

    const input = parse(changeRequest, raw);
    const k = picker(w, actor);
    const pending: Pending | null = JSON.parse((await redis.get(k)) ?? "null");
    const last = day(searchToday(), -1);
    await owned(actor, w, async (tx) => {
      const row = await tx.search_connections.findUnique({
        where: { workspace_id: w },
      });
      if ((row?.revision ?? 0) !== input.revision)
        throw new ConflictException("Connection changed. Refresh.");
      const updated_at = new Date();
      if (input.action === "select") {
        if (!pending?.options.includes(input.property))
          throw new ConflictException("Connect Search Console again.");
        const data = {
          actor: actor.id,
          simulated: pending.simulated,
          property: input.property,
          secret: pending.sealed
            ? lock(
                unlock<string>(pending.sealed, k, tokenKey()),
                "gsc:" + w + ":" + actor.id,
                tokenKey(),
              )
            : null,
          status: "connected",
          reason: null,
          cursor: new Date(day(last, -55)),
          until: new Date(last),
          last_sync_at: null,
          last_date: null,
          updated_at,
        };
        await tx.search_connections.upsert({
          where: { workspace_id: w },
          create: { workspace_id: w, ...data },
          update: { ...data, revision: { increment: 1 } },
        });
        await queueInsights(tx, w);
      } else {
        if (row?.status !== "connected")
          throw new ConflictException("Connect Search Console first.");
        if (input.action === "import") {
          const { from, to } = input;
          if (to < from || to > last || day(from, 89) < to)
            throw new BadRequestException(
              "Choose up to 90 days, ending before today.",
            );
          if (row.cursor)
            throw new ConflictException("An import is already running.");
          await tx.search_connections.update({
            where: { workspace_id: w },
            data: {
              cursor: new Date(from),
              until: new Date(to),
              revision: { increment: 1 },
              updated_at,
            },
          });
          await queueInsights(tx, w);
        } else
          await tx.search_connections.update({
            where: { workspace_id: w },
            data: {
              status: "disconnected",
              secret: null,
              cursor: null,
              until: null,
              revision: { increment: 1 },
              updated_at,
            },
          });
      }
      await audit(tx, actor, w, "search_" + input.action);
    });
    if (input.action === "select") await redis.del(k);
    return { ok: true };
  }
}
