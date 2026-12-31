import { ApiHeader } from "@nestjs/swagger";
import {
  crmView,
  changed,
  crmReceipt,
} from "../../packages/contracts/automation-responses";
import { Creates, Returns, JsonBody } from "./api-body";
import {
  Body,
  Controller,
  Post,
  Get,
  Req,
  Param,
  Header,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  type RawBodyRequest,
} from "@nestjs/common";
import type { Request } from "express";
import { isDeepStrictEqual } from "node:util";
import {
  crmCommand,
  envelope,
  type CrmView,
} from "../../packages/contracts/crm";
import { asOwner } from "../../packages/db/delivery";
import { enabled } from "../../packages/db/followups";
import { payload, changeCrm, enqueueCrm } from "../../packages/db/crm";
import { authentic, target } from "../../packages/providers/crm";
import { audit, parse } from "./workspaces";
import { automationOwner } from "./followups";
@Controller("v1")
export class Crm {
  @Post("crm-receiver")
  @Creates(crmReceipt)
  @ApiHeader({ name: "idempotency-key", required: true })
  @JsonBody(envelope)
  @ApiHeader({ name: "x-gp-time", required: true })
  @ApiHeader({ name: "x-gp-signature", required: true })
  receive(@Req() req: RawBodyRequest<Request>, @Body() raw: unknown) {
    if (!enabled() || !req.rawBody) throw new NotFoundException();
    const body = req.rawBody,
      input = parse(envelope, raw);
    const { workspace: workspace_id, eventId: id } = input;
    return asOwner(workspace_id, async (tx, owner) => {
      const link = await tx.crm_links.findUnique({ where: { workspace_id } });
      if (
        !link ||
        !owner.valid ||
        link.actor !== owner.id ||
        !authentic(
          body,
          req.get("x-gp-time") ?? "",
          req.get("x-gp-signature") ?? "",
          link.secret,
        ) ||
        req.get("idempotency-key") !== id
      )
        throw new ForbiddenException();
      const event = await tx.crm_events.findFirst({
        where: { workspace_id, id },
        include: { contact: true },
      });
      if (
        !event ||
        !isDeepStrictEqual(payload(link, event, event.contact), input)
      )
        throw new ConflictException();
      if (!event.received_at) {
        if (event.status !== "sending") throw new ConflictException();
        await tx.crm_events.update({
          where: { id },
          data: { received_at: new Date() },
        });
      }
      return { accepted: id };
    });
  }
  @Get("workspaces/:wid/crm")
  @Returns(crmView)
  @Header("Cache-Control", "private, no-store")
  read(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
  ): Promise<CrmView> {
    return automationOwner(req, workspace_id, async (tx, actor) => {
      const link = await tx.crm_links.findUnique({ where: { workspace_id } });
      if (link && link.actor !== actor.id) throw new ForbiddenException();
      const destination = target(workspace_id, link?.secret ?? "0".repeat(32));
      const contacts = await tx.followup_contacts.findMany({
        where: {
          workspace_id,
          actor: actor.id,
          confirmed_at: { not: null },
          withdrawn_at: null,
          stage: { not: null },
        },
        orderBy: { requested_at: "desc" },
        take: 100,
      });
      const events = await tx.crm_events.findMany({
        where: { workspace_id },
        orderBy: { created_at: "desc" },
        take: 40,
      });
      const synced = new Set(
        (
          await tx.crm_events.findMany({
            where: {
              workspace_id,
              contact_id: { in: contacts.map((c) => c.id) },
              status: { not: "cancelled" },
            },
            select: { contact_id: true },
          })
        ).map((e) => e.contact_id),
      );
      return {
        active: link?.active ?? false,
        revision: link?.revision ?? 0,
        destination: destination.name,
        contacts: contacts
          .filter((c) => !synced.has(c.id))
          .map((c) => ({
            id: c.id,
            revision: c.revision,
            stage: c.stage!,
            email: c.email,
          })),
        events: events.map((e) => ({
          id: e.id,
          version: e.version,
          type: e.kind,
          created: e.created_at.toISOString(),
          status: e.status,
          attempts: e.attempts,
          detail: e.detail,
          stage: e.stage,
          received: e.received_at?.toISOString() ?? null,
          next: e.next_at?.toISOString() ?? null,
        })),
      };
    });
  }
  @Post("workspaces/:wid/crm")
  @Creates(changed)
  @JsonBody(crmCommand)
  change(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const input = parse(crmCommand, raw);
    return automationOwner(req, workspace_id, async (tx, actor) => {
      let link = await tx.crm_links.findUnique({ where: { workspace_id } });
      const conflict = new ConflictException(
        "Refresh the connection and try again.",
      );
      if (link && link.actor !== actor.id) throw new ForbiddenException();
      if (input.revision !== (link?.revision ?? 0)) throw conflict;
      const destination = target(
        workspace_id,
        link?.secret ?? "0".repeat(32),
      ).id;
      if (link && link.destination !== destination)
        throw new ConflictException(
          "Receiver changed. Review the previous destination first.",
        );
      if (!link) {
        if (input.action !== "configure" && input.action !== "test")
          throw conflict;
        link = await tx.crm_links.create({
          data: {
            workspace_id,
            actor: actor.id,
            destination,
            active: input.action === "configure" && input.active,
          },
        });
      } else if (input.action === "configure") {
        link = await tx.crm_links.update({
          where: { workspace_id },
          data: { active: input.active, revision: { increment: 1 } },
        });
        if (input.active)
          await tx.automation_queue.updateMany({
            where: { workspace_id, kind: "crm", lease_token: null },
            data: { next_at: new Date() },
          });
      }
      if (input.action === "test") {
        if (
          await tx.crm_events.count({
            where: {
              workspace_id,
              kind: "test",
              created_at: { gt: new Date(Date.now() - 10000) },
            },
          })
        )
          throw new ConflictException("Wait ten seconds before another test.");
        await enqueueCrm(
          tx,
          await tx.crm_events.create({
            data: { workspace_id, kind: "test", version: link.revision },
          }),
        );
      }
      if (input.action === "sync") {
        const row = await tx.followup_contacts.findFirst({
          where: { id: input.id, workspace_id, actor: actor.id },
        });
        if (
          !link.active ||
          !row?.confirmed_at ||
          row.withdrawn_at ||
          !row.stage
        )
          throw conflict;
        await changeCrm(tx, row, true);
      }
      if (input.action === "retry") {
        const e = await tx.crm_events.findFirst({
          where: { id: input.id, workspace_id, status: "failed" },
        });
        if (!e || (!link.active && e.kind === "contact.upsert")) throw conflict;
        await tx.crm_events.update({
          where: { id: e.id },
          data: { status: "queued", attempts: 0, detail: null },
        });
        await enqueueCrm(tx, e);
      }
      await audit(
        tx,
        actor,
        workspace_id,
        "crm_" + input.action,
        "id" in input ? input.id : undefined,
      );
      return { ok: true };
    });
  }
}
