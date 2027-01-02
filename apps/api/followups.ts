import {
  followupView,
  changed,
  preferenceReceipt,
} from "../../packages/contracts/automation-responses";
import { Creates, PageReturn, Returns, JsonBody } from "./api-body";
import { ApiConsumes, ApiQuery } from "@nestjs/swagger";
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
  HttpCode,
  Post,
  Query,
  Redirect,
  Req,
  UseInterceptors,
} from "@nestjs/common";
import { NoFilesInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import {
  choice,
  command,
  contactPage,
  contactQuery,
  initial,
  oneClickForm,
  isRemoved,
  sender,
  stage,
  steps,
  type FlowView,
} from "../../packages/contracts/followups";
import type { Features } from "../../packages/contracts/features";
import {
  cancel,
  erase,
  history,
  preference,
} from "../../packages/db/followups";
import { features, rehearsal } from "../../packages/providers/features";
import { changeCrm } from "../../packages/db/crm";
import { origin, principal } from "./identity";
import { audit, member, parse, scoped } from "./workspaces";
import type { Prisma } from "@prisma/client";

export async function automationOwner<T>(
  req: Request,
  id: string,
  part: keyof Features,
  fn: (
    tx: Prisma.TransactionClient,
    actor: Awaited<ReturnType<typeof principal>>,
  ) => Promise<T>,
) {
  if (!features()[part]) throw new NotFoundException();
  const actor = await principal(req);
  return scoped(actor, id, async (tx) => {
    if ((await member(tx, actor, id)).role !== "owner")
      throw new ForbiddenException();
    return fn(tx, actor);
  });
}
const decide = (raw: unknown) =>
  preference(parse(choice, raw)).catch((err: unknown) => {
    if (err instanceof ConflictException) throw err;
    throw new NotFoundException("Invalid email link.");
  });
@Controller("v1")
export class Followups {
  @Post("email-choice")
  @Creates(preferenceReceipt)
  @JsonBody(choice)
  @Header("Cache-Control", "no-store")
  choose(@Body() raw: unknown) {
    return decide(raw);
  }
  // The unsubscribe button of a mail program sends one POST and opens no page.
  @Post("email-choice/:workspace/:id/:token")
  @HttpCode(200)
  @Returns(preferenceReceipt)
  @ApiConsumes("multipart/form-data", "application/x-www-form-urlencoded")
  @JsonBody(oneClickForm)
  @UseInterceptors(NoFilesInterceptor({ limits: { fields: 5, fieldSize: 99 } }))
  @Header("Cache-Control", "no-store")
  leave(
    @Param("workspace") workspace: string,
    @Param("id") id: string,
    @Param("token") token: string,
    @Body() raw: unknown,
  ) {
    parse(oneClickForm, raw);
    return decide({ workspace, id, token, action: "unsubscribe" });
  }
  // Some programs open the same address in a browser. Opening changes nothing.
  @Get("email-choice/:workspace/:id/:token")
  @PageReturn("The page with the unsubscribe button", "Email preferences URL")
  @Redirect()
  page(
    @Param("workspace") workspace: string,
    @Param("id") id: string,
    @Param("token") token: string,
  ) {
    const value = parse(choice, {
      workspace,
      id,
      token,
      action: "unsubscribe",
    });
    return {
      url: origin + "/email-preferences#" + new URLSearchParams(value),
      statusCode: 303,
    };
  }
  @Get("workspaces/:wid/followups")
  @Returns(followupView)
  @ApiQuery({ name: "before", required: false, type: String, format: "uuid" })
  @ApiQuery({ name: "find", required: false, type: String })
  @Header("Cache-Control", "private, no-store")
  read(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Query() raw: unknown,
  ): Promise<FlowView> {
    const { before, find } = parse(contactQuery, raw ?? {});
    return automationOwner(
      req,
      workspace_id,
      "followups",
      async (tx, actor) => {
        const f = await tx.followup_flows.findUnique({
          where: { workspace_id },
        });
        if (
          before &&
          !(await tx.followup_contacts.count({
            where: { workspace_id, id: before },
          }))
        )
          throw new NotFoundException();
        const found = await tx.followup_contacts.findMany({
          where: {
            workspace_id,
            ...(find && { email: { contains: find.toLowerCase() } }),
          },
          orderBy: [{ requested_at: "desc" }, { id: "desc" }],
          take: contactPage + 1,
          // The database compares the exact times, which JavaScript shortens.
          ...(before && { cursor: { id: before }, skip: 1 }),
        });
        const rows = found.slice(0, contactPage);
        return {
          live: !rehearsal(),
          sender:
            sender.safeParse({ replyTo: f?.reply_to, address: f?.address })
              .data ?? null,
          next: found.length > contactPage ? rows.at(-1)!.id : null,
          revision: f?.revision ?? 0,
          active: f?.actor === actor.id && f.active,
          steps: f ? steps.parse(f.steps) : initial,
          contacts: rows.map((r) => ({
            id: r.id,
            email: r.email,
            revision: r.revision,
            status: r.status,
            sent: r.sent,
            due: r.due.toISOString(),
            confirmed: !!r.confirmed_at,
            version: r.version,
            total: steps.parse(r.steps).length,
            stage: stage.nullable().parse(r.stage),
            history: r.history as FlowView["contacts"][number]["history"],
          })),
        };
      },
    );
  }
  @Post("workspaces/:wid/followups")
  @Creates(changed)
  @JsonBody(command)
  change(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return automationOwner(
      req,
      workspace_id,
      "followups",
      async (tx, actor) => {
        const input = parse(command, raw);
        const stale = new ConflictException(
          "Settings changed. Reload before saving.",
        );
        if (input.action === "save" || input.action === "pause") {
          const f = await tx.followup_flows.findUnique({
            where: { workspace_id },
          });
          if (input.revision !== (f?.revision ?? 0)) throw stale;
          const active = input.action === "save" ? input.active : !input.paused;
          if (input.action === "pause" && f?.actor !== actor.id) throw stale;
          const content =
            input.action === "save" ? input.steps : steps.parse(f?.steps);
          const from = input.action === "save" ? input.sender : undefined;
          const identity = from
            ? { reply_to: from.replyTo, address: from.address }
            : {};
          if (active && !rehearsal() && !from && !(f?.reply_to && f.address))
            throw new BadRequestException(
              "Add a reply address and your postal address first.",
            );
          await tx.followup_flows.upsert({
            where: { workspace_id },
            create: {
              workspace_id,
              actor: actor.id,
              active,
              steps: content,
              ...identity,
            },
            update: {
              ...identity,
              active,
              steps: content,
              updated_at: new Date(),
              actor: actor.id,
              revision: { increment: 1 },
            },
          });
          if (active)
            await tx.automation_queue.updateMany({
              where: { workspace_id, kind: "followup", lease_token: null },
              data: { next_at: new Date() },
            });
          await audit(
            tx,
            actor,
            workspace_id,
            "followup_" + (active ? "enabled" : "paused"),
          );
        } else {
          const row = await tx.followup_contacts.findFirst({
            where: { workspace_id, id: input.id },
          });
          if (!row) throw new NotFoundException();
          if (row.revision !== input.revision) throw stale;
          if (input.action === "erase") {
            if (isRemoved(row.email)) throw stale;
            await erase(tx, row);
            await audit(tx, actor, workspace_id, "followup_erased", row.id);
            return { ok: true };
          }
          if (row.withdrawn_at) throw stale;
          if (
            input.action === "stage" &&
            (!row.confirmed_at || row.actor !== actor.id)
          )
            throw new ForbiddenException();
          const stop = input.action === "stop" || input.stage !== "new";
          const status =
            stop && ["pending", "confirm", "queued"].includes(row.status)
              ? "stopped"
              : row.status;
          if (stop && row.status === "sending")
            throw new ConflictException(
              "An email is already in progress. Try again shortly.",
            );
          if (input.action === "stop" && status === row.status) throw stale;
          if (stop) await cancel(tx, row);
          const changed = await tx.followup_contacts.update({
            where: { id: row.id },
            data: {
              status,
              revision: { increment: 1 },
              ...(input.action === "stage" ? { stage: input.stage } : {}),
              history: history(
                row,
                input.action === "stage"
                  ? "CRM · " + input.stage
                  : "Stopped by owner",
              ),
            },
          });
          if (input.action === "stage") await changeCrm(tx, changed);
          await audit(
            tx,
            actor,
            workspace_id,
            input.action === "stage"
              ? "followup_crm_" + input.stage
              : "followup_stopped",
            row.id,
          );
        }
        return { ok: true };
      },
    );
  }
}
