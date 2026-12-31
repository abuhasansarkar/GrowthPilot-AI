import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  HttpException,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import { createHash, randomBytes } from "node:crypto";
import type { z } from "zod";
import * as shape from "../../packages/contracts/app";
import { done } from "../../packages/contracts/responses";
import { transaction } from "../../packages/db";
import { appSettings } from "../../packages/providers/app";
import { pushReady } from "../../packages/providers/push";
import { Creates, JsonBody, Returns } from "./api-body";
import {
  auth,
  cookieNames,
  createToken,
  origin,
  pool,
  principal,
  profileOf,
  sessionOf,
  visitor,
} from "./identity";
import { redis, throttle } from "./limits";
import { parse } from "./workspaces";
type Device = z.infer<typeof shape.device>;
// Uses the sign-in of the website with its limits, but answers with a token.
async function enter(req: Request, path: string, body: object, cookie = "") {
  const res = await auth.handler(
    new Request(origin + "/api/auth/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        "x-local-peer": visitor(req) ?? "",
        "User-Agent": "GrowthPilot app",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify(body),
    }) as unknown as globalThis.Request,
  );
  const answer = (await res.json().catch(() => null)) as {
    message?: string;
    code?: string;
    twoFactorRedirect?: boolean;
  } | null;
  const wait = res.headers.get("x-retry-after");
  if (wait) req.res!.setHeader("Retry-After", wait);
  if (!res.ok)
    throw new HttpException(
      {
        message: answer?.message ?? "Sign-in failed. Try again.",
        ...(answer?.code ? { code: answer.code.toLowerCase() } : {}),
      },
      res.status,
    );
  const jar = new Map(
    res.headers.getSetCookie().map((c) => {
      const pair = c.split(";")[0]!,
        at = pair.indexOf("=");
      return [pair.slice(0, at), pair.slice(at + 1)] as const;
    }),
  );
  return { answer, jar };
}
async function open(token: string | undefined, device: Device) {
  const found = token && (await sessionOf(token));
  if (!found) throw new HttpException("Sign-in failed. Try again.", 401);
  await transaction(found.user.id, "", (tx) =>
    tx.app_devices.create({
      data: { session_id: found.sessionId, user_id: found.user.id, ...device },
    }),
  );
  return {
    token,
    challenge: null,
    expiresAt: found.expiresAt.toISOString(),
    user: profileOf(found),
  };
}
@Controller("v1/sessions")
export class Sessions {
  @Post()
  @JsonBody(shape.signIn)
  @Creates(shape.signedIn)
  @Header("Cache-Control", "private, no-store")
  async start(@Req() req: Request, @Body() raw: unknown) {
    const { email, password, device } = parse(shape.signIn, raw);
    const { answer, jar } = await enter(req, "sign-in/email", {
      email,
      password,
    });
    const names = await cookieNames();
    if (!answer?.twoFactorRedirect) return open(jar.get(names.session), device);
    return {
      token: null,
      challenge: jar.get(names.challenge) ?? null,
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      user: null,
    };
  }
  @Post("verify")
  @JsonBody(shape.secondStep)
  @Creates(shape.signedIn)
  @Header("Cache-Control", "private, no-store")
  async verify(@Req() req: Request, @Body() raw: unknown) {
    const { challenge, code, method, device } = parse(shape.secondStep, raw);
    const names = await cookieNames();
    // The challenge is one cookie value, so it cannot bring a second cookie.
    if (/[;,\s]/.test(challenge))
      throw new HttpException("Sign-in failed. Try again.", 401);
    const { jar } = await enter(
      req,
      "two-factor/verify-" + (method === "backup" ? "backup-code" : "totp"),
      { code },
      names.challenge + "=" + challenge,
    );
    return open(jar.get(names.session), device);
  }
  // The website calls this after the person agreed to continue in the app.
  @Post("handoff")
  @JsonBody(shape.browserStart)
  @Creates(shape.browserLink)
  @Header("Cache-Control", "private, no-store")
  async handoff(@Req() req: Request, @Body() raw: unknown) {
    const actor = await principal(req),
      { challenge } = parse(shape.browserStart, raw);
    if (actor.app) throw new ForbiddenException();
    await throttle("handoff:" + actor.id, 10);
    const code = randomBytes(32).toString("hex");
    await redis.set(
      "handoff:" + code,
      JSON.stringify({
        challenge,
        id: actor.id,
        mfa: !!actor.twoFactorEnabled,
        from: actor.sessionId,
      }),
      "EX",
      120,
    );
    return { url: appSettings().scheme + "://signin?code=" + code };
  }
  @Post("browser")
  @JsonBody(shape.browserFinish)
  @Creates(shape.signedIn)
  @Header("Cache-Control", "private, no-store")
  async browser(@Req() req: Request, @Body() raw: unknown) {
    const { code, verifier, device } = parse(shape.browserFinish, raw);
    await throttle("handoff:" + visitor(req), 20);
    const kept = await redis.getdel("handoff:" + code);
    const { challenge, from, ...user } = JSON.parse(kept ?? "{}");
    // A sign-out or a password reset on the website also ends this link.
    if (
      !challenge ||
      createHash("sha256").update(verifier).digest("base64url") !== challenge ||
      !(await pool.query('SELECT 1 FROM "session" WHERE id=$1', [from]))
        .rowCount
    )
      throw new HttpException("This sign-in has expired. Start again.", 401);
    return open(await createToken(user), device);
  }
  @Get("current")
  @Returns(shape.session)
  @Header("Cache-Control", "private, no-store")
  async current(@Req() req: Request): Promise<shape.Session> {
    const actor = await principal(req);
    const row = await transaction(actor.id, "", (tx) =>
      tx.app_devices.findUnique({ where: { session_id: actor.sessionId } }),
    );
    return {
      user: profileOf({ user: actor, google: actor.google }),
      expiresAt: actor.expiresAt.toISOString(),
      device: row
        ? {
            name: row.name,
            platform: row.platform as Device["platform"],
            version: row.version,
          }
        : null,
      push: !!row?.push_token,
    };
  }
  @Put("current/device")
  @JsonBody(shape.deviceUpdate)
  @Returns(shape.session)
  @Header("Cache-Control", "private, no-store")
  async device(@Req() req: Request, @Body() raw: unknown) {
    const actor = await principal(req),
      { push, ...device } = parse(shape.deviceUpdate, raw);
    await transaction(actor.id, "", async (tx) => {
      const { count } = await tx.app_devices.updateMany({
        where: { session_id: actor.sessionId },
        data: {
          ...device,
          updated_at: new Date(),
          // An address nobody uses is not stored.
          ...(push && pushReady()
            ? {}
            : { push_token: null, push_ticket: null }),
        },
      });
      if (!count) throw new ForbiddenException("Sign in with the app first.");
      if (push && pushReady())
        await tx.$executeRaw`SELECT claim_push(${actor.sessionId},${push})`;
    });
    return this.current(req);
  }
  @Get()
  @Returns(shape.sessions)
  @Header("Cache-Control", "private, no-store")
  async list(@Req() req: Request): Promise<shape.Sessions> {
    const actor = await principal(req);
    const { rows } = await pool.query<{
      id: string;
      userAgent: string | null;
      createdAt: Date;
      updatedAt: Date;
    }>(
      'SELECT id,"userAgent","createdAt","updatedAt" FROM "session" WHERE "userId"=$1 AND "expiresAt">now() ORDER BY "updatedAt" DESC LIMIT 50',
      [actor.id],
    );
    const phones = await transaction(actor.id, "", (tx) =>
      tx.app_devices.findMany({ where: { user_id: actor.id } }),
    );
    return rows.map((s) => {
      const phone = phones.find((p) => p.session_id === s.id);
      return {
        id: s.id,
        current: s.id === actor.sessionId,
        app: !!phone,
        name: phone?.name ?? browser(s.userAgent ?? ""),
        startedAt: s.createdAt.toISOString(),
        usedAt: s.updatedAt.toISOString(),
      };
    });
  }
  // "current" signs this device out.
  @Delete(":id")
  @Returns(done)
  async end(@Req() req: Request, @Param("id") id: string) {
    const actor = await principal(req);
    const { rowCount } = await pool.query(
      'DELETE FROM "session" WHERE id=$1 AND "userId"=$2',
      [id === "current" ? actor.sessionId : id, actor.id],
    );
    if (!rowCount) throw new NotFoundException("This device is signed out.");
    return { ok: true };
  }
}
// Enough to recognise a device. The full text says more than a person needs.
export function browser(agent: string) {
  const name =
    /(Edg|OPR|Firefox|Chrome|Safari)\//.exec(agent)?.[1] ?? "Browser";
  const system =
    /(iPhone|iPad|Android|Windows|Mac OS X|Linux)/.exec(agent)?.[1] ?? "";
  return (
    ({ Edg: "Edge", OPR: "Opera" }[name] ?? name) +
    (system ? " on " + system.replace("Mac OS X", "macOS") : "")
  );
}
