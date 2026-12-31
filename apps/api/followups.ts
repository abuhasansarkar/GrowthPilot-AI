import {
  followupView,
  changed,
  preferenceReceipt,
} from "../../packages/contracts/automation-responses";
import { Creates, Returns, JsonBody } from "./api-body";
import {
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
} from "@nestjs/common";
import type { Request } from "express";
import {
  choice,
  command,
  initial,
  stage,
  steps,
  type FlowView,
} from "../../packages/contracts/followups";
import {
  enabled,
  cancel,
  history,
  preference,
} from "../../packages/db/followups";
import { changeCrm } from "../../packages/db/crm";
import { principal } from "./identity";
import { audit, member, parse, scoped } from "./workspaces";
import type { Prisma } from "@prisma/client";

export async function automationOwner<T>(
  req: Request,
  id: string,
  fn: (
    tx: Prisma.TransactionClient,
    actor: Awaited<ReturnType<typeof principal>>,
  ) => Promise<T>,
) {
  if (!enabled()) throw new NotFoundException();
  const actor = await principal(req);
  return scoped(actor, id, async (tx) => {
    if ((await member(tx, actor, id)).role !== "owner")
      throw new ForbiddenException();
    return fn(tx, actor);
  });
}
@Controller("v1")
export class Followups {
  @Post("email-choice")
  @Creates(preferenceReceipt)
  @JsonBody(choice)
  @Header("Cache-Control", "no-store")
  async choose(@Body() raw: unknown) {
    const value = parse(choice, raw);
    return preference(value).catch((err: unknown) => {
      if (err instanceof ConflictException) throw err;
      throw new NotFoundException("Invalid email link.");
    });
  }
  @Get("workspaces/:wid/followups")
  @Returns(followupView)
  @Header("Cache-Control", "private, no-store")
  read(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
  ): Promise<FlowView> {
    return automationOwner(req, workspace_id, async (tx, actor) => {
      const f = await tx.followup_flows.findUnique({ where: { workspace_id } });
      const rows = await tx.followup_contacts.findMany({
        where: { workspace_id },
        orderBy: { requested_at: "desc" },
        take: 100,
      });
      return {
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
    });
  }
  @Post("workspaces/:wid/followups")
  @Creates(changed)
  @JsonBody(command)
  change(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return automationOwner(req, workspace_id, async (tx, actor) => {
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
        await tx.followup_flows.upsert({
          where: { workspace_id },
          create: { workspace_id, actor: actor.id, active, steps: content },
          update: {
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
        if (row.revision !== input.revision || row.withdrawn_at) throw stale;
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
    });
  }
}
