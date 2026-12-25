import {
  Get,
  Post,
  Controller,
  Req,
  Param,
  Body,
  Header,
  ForbiddenException,
  RawBodyRequest,
} from "@nestjs/common";
import type { Request } from "express";
import { randomBytes } from "node:crypto";
import { principal } from "./identity";
import { scoped, member, parse, audit } from "./workspaces";
import { change, view, accept } from "../../packages/db/billing";
import { operation } from "../../packages/contracts/billing";
import { settings } from "../../packages/providers";
import { authentic } from "../../packages/providers/billing";
import { asOwner } from "../../packages/db/delivery";
import { z } from "zod";
const key =
  process.env.SANDBOX_WEBHOOK_SECRET || randomBytes(32).toString("hex");
function sandbox() {
  if (!settings().DEMO_ENABLED)
    throw new ForbiddenException("Local billing sandbox only");
}
@Controller("v1")
export class Billing {
  @Get("workspaces/:wid/billing")
  @Header("Cache-Control", "private, no-store")
  async read(@Req() req: Request, @Param("wid") id: string) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      return { ...(await view(tx, id)), sandbox: settings().DEMO_ENABLED };
    });
  }
  @Post("workspaces/:wid/billing")
  async update(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() body: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(operation, body);
    if (!["delete", "support"].includes(input.action)) sandbox();
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      const result = await change(tx, id, input, key);
      await audit(tx, actor, id, "billing_" + input.action);
      return result;
    });
  }
  @Get("workspaces/:wid/billing/export")
  @Header("Cache-Control", "private, no-store")
  @Header("Content-Disposition", 'attachment; filename="workspace.json"')
  async export(@Req() req: Request, @Param("wid") id: string) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      await audit(tx, actor, id, "billing_export");
      const where = { workspace_id: id };
      return {
        billing: await view(tx, id),
        workspace: await tx.workspace.findUnique({ where: { id } }),
        campaigns: await tx.campaigns.findMany({ where }),
        drafts: await tx.studio_versions.findMany({ where }),
        reviews: await tx.reviews.findMany({ where }),
        facts: await tx.brand_facts.findMany({ where }),
      };
    });
  }
  @Post("billing/sandbox/webhook")
  async webhook(@Req() req: RawBodyRequest<Request>) {
    sandbox();
    const raw = req.rawBody,
      sig = req.get("x-signature") ?? "";
    if (!raw || !authentic(raw, sig, key)) throw new ForbiddenException();
    const id = parse(z.uuid(), req.body.workspace);
    return asOwner(id, async (tx, owner) => {
      if (!owner.valid) throw new ForbiddenException();
      return { result: await accept(tx, id, raw, sig, key) };
    });
  }
}
