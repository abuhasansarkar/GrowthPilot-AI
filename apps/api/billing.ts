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
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Request } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { features } from "../../packages/providers/features";
import { automationOwner } from "./followups";
import { origin, principal } from "./identity";
import { scoped, member, owned, parse, audit } from "./workspaces";
import { change, view, accept } from "../../packages/db/billing";
import {
  applyPaid,
  billingRow,
  linked,
  subscribed,
} from "../../packages/db/billing";
import {
  dayMs,
  expired,
  operation,
  partners,
  purchase,
  serviceOf,
  type State,
} from "../../packages/contracts/billing";
import * as polar from "../../packages/providers/polar";
import * as stripe from "../../packages/providers/stripe";
import { follow, saveCustomer } from "../../packages/db/stripe";
import { MissingOwner } from "../../packages/db/delivery";
import { BillingError, report } from "../../packages/providers/errors";
import { throttle } from "./limits";
import { settings } from "../../packages/providers";
import { authentic } from "../../packages/providers/billing";
import { asOwner } from "../../packages/db/delivery";
import { z } from "zod";
const key =
  process.env.SANDBOX_WEBHOOK_SECRET || randomBytes(32).toString("hex");
// With a test key of Stripe the real payment pages replace the simulator, also on a
// developer's computer.
const online = () =>
  serviceOf(process.env) === "stripe"
    ? stripe.stripeReady()
    : !settings().DEMO_ENABLED && polar.checkoutReady();
const simulated = () => settings().DEMO_ENABLED && !online();
function sandbox() {
  if (!simulated()) throw new ForbiddenException("Local billing sandbox only");
}
async function pay<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (e instanceof BillingError) throw new ConflictException(e.message);
    throw e;
  }
}
// A message that could not be handled now is sent again later.
async function handled(run: () => Promise<string>) {
  try {
    return { result: await run() };
  } catch (e) {
    if (e instanceof BillingError) {
      report(e, "billing");
      throw new ServiceUnavailableException();
    }
    // The workspace is gone. Somebody has to look, but a repeat cannot help.
    if (!(e instanceof MissingOwner)) throw e;
    report(Error("Payment for a missing workspace"), "billing");
    return { result: "ignored" };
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
        sandbox: simulated(),
        online: online(),
        partner: online() ? partners[serviceOf(process.env)] : "",
        test: online() && stripe.keyMode() === "test",
        automationExport: features().reports,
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
    if (input.action === "delete") {
      const link = await owned(req, id, async (tx) => {
        const row = await billingRow(tx, id);
        // Stripe is asked in every case. After a refund it may still renew.
        return linked(row)?.service === "stripe"
          ? linked(row)
          : subscribed(row);
      });
      if (link)
        await pay(() =>
          (link.service === "stripe" ? stripe : polar).stopRenewal(
            link.subscription,
          ),
        );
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
    const { plan, today } = parse(purchase, body);
    if (!online()) throw new NotFoundException();
    const taken = () =>
      new ConflictException(
        "This workspace already has a subscription. Change it under Manage subscription.",
      );
    const { email, row } = await owned(req, id, async (tx, actor) => {
      const row = await billingRow(tx, id);
      if (subscribed(row)) throw taken();
      await audit(tx, actor, id, "billing_checkout");
      return { email: actor.email, row };
    });
    await throttle("billing:" + id, 10);
    const back = origin + "/workspace/billing/" + id;
    if (serviceOf(process.env) === "polar")
      return {
        url: await pay(() => polar.checkout(id, email, plan, back + "?paid=1")),
      };
    const state = row.entitlement as State,
      now = Date.now();
    // What is left of the trial stays free. It is given once for each workspace.
    const free =
      today || state.status !== "trial" || linked(row) || expired(state, now)
        ? 0
        : Math.ceil((state.end - now - state.offset) / dayMs);
    return {
      url: await pay(async () => {
        const make = async (old: string | null) =>
          saveCustomer(id, await stripe.createCustomer(id, email, old), old);
        let customer = row.stripe_customer ?? (await make(null));
        try {
          await stripe.closePages(customer);
        } catch (e) {
          if (!(e instanceof BillingError) || ![400, 404].includes(e.status))
            throw e;
          if (e.code === "resource_missing")
            // The customer was deleted at Stripe or belongs to the test system.
            customer = await make(customer);
          else
            throw new BillingError(
              "A payment for this workspace is being confirmed. Reload this page in a minute.",
            );
        }
        const [active] = await stripe.running(customer);
        if (active) {
          await follow(id, randomUUID(), "found", async () => ({
            workspace: id,
            subscription: await stripe.load(active.id),
          }));
          throw taken();
        }
        return stripe.checkout(id, customer, plan, free, back, now);
      }),
    };
  }
  // The owner does not wait for the end of the trial.
  @Post("workspaces/:wid/billing/start")
  @Creates(reply.result)
  async begin(@Req() req: Request, @Param("wid") id: string) {
    if (!online()) throw new NotFoundException();
    const link = await owned(req, id, async (tx, actor) => {
      const row = await billingRow(tx, id),
        { status, next } = row.entitlement as State;
      if (status !== "trial" || !next || linked(row)?.service !== "stripe")
        throw new ConflictException(
          "There is no trial to end. Reload Billing.",
        );
      await audit(tx, actor, id, "billing_start");
      return linked(row)!;
    });
    await throttle("billing:" + id, 10);
    return pay(async () => {
      await stripe.startNow(link.subscription);
      return {
        result: await follow(id, randomUUID(), "start", async () => ({
          workspace: id,
          subscription: await stripe.load(link.subscription),
        })),
      };
    });
  }
  @Post("workspaces/:wid/billing/portal")
  @Creates(reply.link)
  async manage(@Req() req: Request, @Param("wid") id: string) {
    if (!online()) throw new NotFoundException();
    const { service, customer } = await owned(req, id, async (tx) => {
      const row = await billingRow(tx, id),
        link = linked(row);
      if (!link)
        throw new ConflictException("This workspace has no subscription yet.");
      return { service: link.service, customer: row.stripe_customer };
    });
    await throttle("billing:" + id, 10);
    const back = origin + "/workspace/billing/" + id;
    return {
      url: await pay(() =>
        service === "stripe"
          ? stripe.portal(customer!, back)
          : polar.portal(id, back),
      ),
    };
  }
  @Post("billing/stripe")
  @Returns(reply.result)
  @JsonBody(
    z.looseObject({
      id: z.string(),
      type: z.string(),
      created: z.int(),
      livemode: z.boolean(),
      data: z.looseObject({ object: z.looseObject({ id: z.string() }) }),
    }),
  )
  @ApiHeader({ name: "stripe-signature", required: true })
  @HttpCode(200)
  async stripe(@Req() req: RawBodyRequest<Request>) {
    if (!online() || serviceOf(process.env) !== "stripe")
      throw new NotFoundException();
    if (
      !req.rawBody ||
      !stripe.signed(
        req.rawBody,
        req.get("stripe-signature") ?? "",
        process.env.STRIPE_WEBHOOK_SECRET!.trim(),
      )
    )
      throw new ForbiddenException();
    const message = stripe.read(req.rawBody);
    if (!message) return { result: "ignored" };
    return handled(async () => {
      const found = await stripe.facts(message);
      return found
        ? follow(
            found.workspace,
            polar.eventId(message.id, "stripe"),
            message.type,
            () => stripe.facts(message),
          )
        : "ignored";
    });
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
    if (!online() || serviceOf(process.env) !== "polar")
      throw new NotFoundException();
    const id = req.get("webhook-id") ?? "";
    if (
      !req.rawBody ||
      !polar.signed(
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
    const event = polar.read(req.rawBody);
    if (!event) return { result: "ignored" };
    const key = polar.eventId(id);
    return handled(() =>
      asOwner(event.workspace, (tx) =>
        applyPaid(tx, event.workspace, key, (old, link) =>
          polar.settle(old, event, key, link),
        ),
      ),
    );
  }
  @Get("workspaces/:wid/billing/automation-export")
  @ApiOkResponse({ schema: inputSchema(automationArchive) })
  @Header("Cache-Control", "private, no-store")
  @Header("Content-Disposition", 'attachment; filename="automation.json"')
  archive(@Req() req: Request, @Param("wid") workspace_id: string) {
    return automationOwner(req, workspace_id, "reports", async (tx, actor) => {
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
        reviews: await tx.reviews.findMany({
          where,
          omit: { reminded_at: true, escalated_at: true },
        }),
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
