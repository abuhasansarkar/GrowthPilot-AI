import * as reply from "../../packages/contracts/publishing-responses";
import {
  JsonBody,
  inputSchema,
  Returns,
  Creates,
  ArchiveReply,
} from "./api-body";
import { ApiHeader, ApiOkResponse } from "@nestjs/swagger";
import { automationArchive } from "../../packages/contracts/automation-archive";
import { growthArchive } from "../../packages/contracts/growth-archive";
import { readGrowth } from "../../packages/db/growth-archive";

import {
  Get,
  Post,
  Controller,
  Req,
  Param,
  Body,
  Header,
  ForbiddenException,
  ConflictException,
  HttpCode,
  NotFoundException,
  RawBodyRequest,
} from "@nestjs/common";
import type { Request } from "express";
import { randomBytes } from "node:crypto";
import { enabled } from "../../packages/db/followups";
import { automationOwner } from "./followups";
import { origin, principal } from "./identity";
import { scoped, member, owned, parse, audit } from "./workspaces";
import { change, view, accept } from "../../packages/db/billing";
import { applyPolar, billingRow, subscribed } from "../../packages/db/billing";
import { operation, purchase } from "../../packages/contracts/billing";
import {
  BillingError,
  checkout,
  checkoutReady,
  eventId,
  portal,
  read as readPolar,
  signed,
  stopRenewal,
} from "../../packages/providers/polar";
import { MissingOwner } from "../../packages/db/delivery";
import { report } from "../../packages/providers/errors";
import { throttle } from "./limits";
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
const online = () => !settings().DEMO_ENABLED && checkoutReady();
async function pay<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (e instanceof BillingError) throw new ConflictException(e.message);
    throw e;
  }
}
const billingEnvelope = z.object({
  workspace: z.uuid(),
  id: z.string(),
  state: z.record(z.string(), z.unknown()),
  invoice: z.record(z.string(), z.unknown()).nullable(),
  action: z.string(),
});
@Controller("v1")
export class Billing {
  @Get("workspaces/:wid/billing")
  @Returns(reply.billing)
  @Header("Cache-Control", "private, no-store")
  async read(@Req() req: Request, @Param("wid") id: string) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      return {
        ...(await view(tx, id)),
        sandbox: settings().DEMO_ENABLED,
        online: online(),
        automationExport: enabled(),
        contact: process.env.SUPPORT_EMAIL ?? "",
      };
    });
  }
  @Post("workspaces/:wid/billing")
  @Creates(reply.billingUpdate)
  @JsonBody(operation)
  async update(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() body: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(operation, body);
    if (!["delete", "keep", "support"].includes(input.action)) sandbox();
    // A deleted workspace must not keep charging its owner.
    if (input.action === "delete" && online()) {
      const link = await owned(req, id, async (tx) =>
        subscribed(await billingRow(tx, id)),
      );
      if (link) await pay(() => stopRenewal(link.subscription));
    }
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      const result = await change(tx, id, input, key, actor.id);
      await audit(tx, actor, id, "billing_" + input.action);
      return result;
    });
  }
  // Opens the payment page. The plan changes only after a signed message.
  @Post("workspaces/:wid/billing/checkout")
  @Creates(reply.link)
  @JsonBody(purchase)
  async buy(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() body: unknown,
  ) {
    const { plan } = parse(purchase, body);
    if (!online()) throw new NotFoundException();
    const email = await owned(req, id, async (tx, actor) => {
      if (subscribed(await billingRow(tx, id)))
        throw new ConflictException(
          "This workspace already has a subscription. Change it under Manage subscription.",
        );
      await audit(tx, actor, id, "billing_checkout");
      return actor.email;
    });
    await throttle("billing:" + id, 10);
    const back = origin + "/workspace/billing/" + id + "?paid=1";
    return { url: await pay(() => checkout(id, email, plan, back)) };
  }
  @Post("workspaces/:wid/billing/portal")
  @Creates(reply.link)
  async manage(@Req() req: Request, @Param("wid") id: string) {
    if (!online()) throw new NotFoundException();
    await owned(req, id, async (tx) => {
      const row = await billingRow(tx, id);
      if (!(row.provider_state as { polar?: object }).polar)
        throw new ConflictException("This workspace has no subscription yet.");
    });
    await throttle("billing:" + id, 10);
    const back = origin + "/workspace/billing/" + id;
    return { url: await pay(() => portal(id, back)) };
  }
  @Post("billing/webhook")
  @Returns(reply.result)
  @JsonBody(
    z.looseObject({
      type: z.string(),
      timestamp: z.string(),
      data: z.looseObject({}),
    }),
  )
  @ApiHeader({ name: "webhook-id", required: true })
  @ApiHeader({ name: "webhook-timestamp", required: true })
  @ApiHeader({ name: "webhook-signature", required: true })
  @HttpCode(200)
  async polar(@Req() req: RawBodyRequest<Request>) {
    if (!online()) throw new NotFoundException();
    const id = req.get("webhook-id") ?? "";
    if (
      !req.rawBody ||
      !signed(
        req.rawBody,
        {
          id,
          at: req.get("webhook-timestamp") ?? "",
          signature: req.get("webhook-signature") ?? "",
        },
        process.env.POLAR_WEBHOOK_SECRET!,
      )
    )
      throw new ForbiddenException();
    const event = readPolar(req.rawBody);
    if (!event) return { result: "ignored" };
    try {
      return {
        result: await asOwner(event.workspace, (tx) =>
          applyPolar(tx, event.workspace, event, eventId(id)),
        ),
      };
    } catch (e) {
      // The workspace is gone. Somebody has to look, but a repeat cannot help.
      if (!(e instanceof MissingOwner)) throw e;
      report(Error("Payment for a missing workspace"), "billing");
      return { result: "ignored" };
    }
  }
  @Get("workspaces/:wid/billing/automation-export")
  @ApiOkResponse({ schema: inputSchema(automationArchive) })
  @Header("Cache-Control", "private, no-store")
  @Header("Content-Disposition", 'attachment; filename="automation.json"')
  archive(@Req() req: Request, @Param("wid") workspace_id: string) {
    return automationOwner(req, workspace_id, async (tx, actor) => {
      const where = { workspace_id };
      await audit(tx, actor, workspace_id, "automation_export");
      return {
        version: 1,
        workspace_id,
        generated: new Date(),
        rules: await tx.rules.findMany({
          where,
          select: {
            id: true,
            campaign_id: true,
            weekday: true,
            time: true,
            timezone: true,
            monthly_cap: true,
            review_limit: true,
            wait_for_changes: true,
            respect_pause: true,
            state: true,
            next_run: true,
          },
        }),
        followup: await tx.followup_flows.findUnique({
          where,
          select: { active: true, steps: true, updated_at: true },
        }),
        contacts: await tx.followup_contacts.findMany({
          where: { ...where, confirmed_at: { not: null }, withdrawn_at: null },
          select: {
            id: true,
            email: true,
            status: true,
            confirmed_at: true,
            stage: true,
            sent: true,
          },
        }),
        crm: await tx.crm_events.findMany({
          where,
          select: {
            kind: true,
            status: true,
            created_at: true,
            received_at: true,
            attempts: true,
          },
          orderBy: { created_at: "asc" },
        }),
        schedule: await tx.report_plans.findUnique({
          where,
          select: { weekday: true, clock: true, timezone: true, next_at: true },
        }),
        reports: await tx.weekly_reports.findMany({
          where,
          orderBy: { ends_at: "asc" },
          select: {
            id: true,
            starts_at: true,
            ends_at: true,
            timezone: true,
            summary: true,
          },
        }),
        inbox: {
          settings: await tx.inbox_settings.findUnique({
            where,
            select: { replies: true, suggestions: true },
          }),
          threads: await tx.inbox_threads.findMany({
            where,
            orderBy: { updated_at: "desc" },
            select: {
              id: true,
              channel: true,
              sender: true,
              state: true,
              tone: true,
              topic: true,
              draft: true,
              updated_at: true,
              messages: {
                where,
                orderBy: { created_at: "asc" },
                select: { body: true, simulated_reply: true, created_at: true },
              },
            },
          }),
        },
      };
    });
  }
  @Get("workspaces/:wid/billing/export")
  @ArchiveReply(reply.archive)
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
        ideas: await tx.ideas.findMany({ where }),
      };
    });
  }
  @Get("workspaces/:wid/billing/growth-export")
  @ApiOkResponse({ schema: inputSchema(growthArchive) })
  @Header("Cache-Control", "private, no-store")
  @Header("Content-Disposition", 'attachment; filename="sales-strategy.json"')
  growth(@Req() req: Request, @Param("wid") id: string) {
    return owned(req, id, async (tx, actor) => {
      await audit(tx, actor, id, "growth_export");
      return readGrowth(tx, id);
    });
  }
  @Post("billing/sandbox/webhook")
  @Creates(reply.result)
  @JsonBody(billingEnvelope)
  @ApiHeader({ name: "x-signature", required: true })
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
