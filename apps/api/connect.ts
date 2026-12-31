import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Header,
  Post,
  Req,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import * as shape from "../../packages/contracts/app";
import { appSettings } from "../../packages/providers/app";
import { Creates, JsonBody } from "./api-body";
import { origin, principal, type Actor } from "./identity";
import { redis } from "./limits";
import { parse } from "./workspaces";
// Facebook, Google and the other networks send a person back to this server.
// A browser is signed in there. A phone app is not: its browser window has no
// session, so the answer waits under a ticket until the app itself collects it.
type Result = shape.Connected & { path: string };
type Finish = (
  actor: Actor,
  saved: Record<string, unknown>,
  code: string | null,
) => Promise<Result>;
const flows = new Map<string, Finish>();
export function providerReturn(prefix: string, finish: Finish) {
  flows.set(prefix, finish);
  return async (req: Request, res: Response) => {
    const { state, code, error } = req.query;
    const key = prefix + parse(z.string().regex(/^[a-f0-9]{64}$/), state);
    const app = !!JSON.parse((await redis.get(key)) ?? "{}").app;
    const actor = app ? null : await principal(req);
    const raw = await redis.getdel(key);
    if (!raw) throw new BadRequestException("Expired or used OAuth state.");
    const saved = JSON.parse(raw),
      given = !error && typeof code === "string" ? code : null;
    if (actor) {
      mine(actor, saved);
      const { path } = await finish(actor, saved, given);
      return res.redirect(303, origin + path);
    }
    const ticket = randomBytes(32).toString("hex");
    await redis.set(
      "connect:" + ticket,
      JSON.stringify({ prefix, saved, code: given }),
      "EX",
      300,
    );
    res.redirect(303, appSettings().scheme + "://connect?ticket=" + ticket);
  };
}
// The person who finishes must be the one who started, on the same device.
function mine(actor: Actor, saved: { owner?: string; session?: string }) {
  if (saved.owner !== actor.id || saved.session !== actor.sessionId)
    throw new ForbiddenException();
}
@Controller("v1/connect")
export class Connect {
  @Post()
  @Creates(shape.connected)
  @JsonBody(shape.connectTicket)
  @Header("Cache-Control", "private, no-store")
  async collect(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<shape.Connected> {
    const actor = await principal(req),
      { ticket } = parse(shape.connectTicket, body);
    const raw = await redis.getdel("connect:" + ticket);
    if (!raw)
      throw new BadRequestException("This sign-in has expired. Start again.");
    const { prefix, saved, code } = JSON.parse(raw);
    mine(actor, saved);
    const { workspace, channel, notice } = await flows.get(prefix)!(
      actor,
      saved,
      code,
    );
    return { workspace, channel, notice };
  }
}
