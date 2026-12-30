import {
  Controller,
  Get,
  Post,
  Req,
  Param,
  Body,
  Header,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import { ApiCreatedResponse, ApiOkResponse } from "@nestjs/swagger";
import type { Request } from "express";
import { z } from "zod";
import { principal } from "./identity";
import { member, owned, parse, audit } from "./workspaces";
import { JsonBody, inputSchema } from "./api-body";
import { asOwner } from "../../packages/db/delivery";
import { writable } from "../../packages/db/billing";
import {
  assignedTasks,
  command,
  journeyBoard,
  journeyPreview,
  previewRows,
} from "../../packages/contracts/journeys";
import {
  overview,
  load,
  wake,
  releases,
  checkRun,
  team,
  pending,
} from "../../packages/db/journeys";
const complete = z.strictObject({ id: z.uuid(), revision: z.int().positive() });
const stale = () =>
  new ConflictException(
    "The workflow or task changed. Reload and review the latest version.",
  );
@Controller("v1/workspaces/:wid/journeys")
export class Journeys {
  @Get()
  @ApiOkResponse({ schema: inputSchema(journeyBoard) })
  @Header("Cache-Control", "private, no-store")
  get(@Req() req: Request, @Param("wid") id: string) {
    return owned(req, id, (tx) => overview(tx, id));
  }
  @Post()
  @ApiCreatedResponse({
    schema: inputSchema(z.union([journeyBoard, journeyPreview])),
  })
  @Header("Cache-Control", "private, no-store")
  @JsonBody(command)
  post(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return owned(req, workspace_id, async (tx, actor) => {
      const input = parse(command, raw);
      if (input.action === "preview" || input.action === "save") {
        if (
          !(await team(tx, workspace_id)).some(
            (m) => m.id === input.design.assignee,
          )
        )
          throw new ConflictException("Choose a current owner or editor.");
        if (input.action === "preview") {
          const { data, timezone, runs } = await load(tx, workspace_id);
          return previewRows(
            data,
            input.design,
            timezone,
            Date.now(),
            new Set(runs.filter((r) => r.flow === input.id).map((r) => r.sale)),
            releases(runs),
          );
        }
        const { id, revision, design } = input;
        if (revision === 0) {
          if ((await tx.journeys.count({ where: { workspace_id } })) >= 50)
            throw new ConflictException(
              "This pilot supports up to 50 workflows.",
            );
          if (
            !(
              await tx.journeys.createMany({
                data: [{ workspace_id, id, design, actor: actor.id }],
                skipDuplicates: true,
              })
            ).count
          )
            throw stale();
        } else {
          const f = await tx.journeys.findFirst({
            where: { workspace_id, id, revision, active: false },
          });
          if (!f) throw stale();
          if (
            await tx.journey_runs.count({ where: { workspace_id, flow: id } })
          )
            throw new ConflictException(
              "Duplicate this workflow to change an enrolled version.",
            );
          await tx.journeys.update({
            where: { id },
            data: { design, actor: actor.id, revision: { increment: 1 } },
          });
        }
      } else if (input.action === "enable" || input.action === "pause") {
        const { id, revision } = input;
        const active = input.action === "enable";
        const flow = await tx.journeys.findFirst({
          where: {
            workspace_id,
            id,
            revision,
            active: !active,
            actor: actor.id,
          },
        });
        if (!flow) throw stale();
        if (
          active &&
          !(await team(tx, workspace_id)).some(
            (m) => m.id === (flow.design as { assignee: string }).assignee,
          )
        )
          throw new ConflictException("The assignee is no longer available.");
        await tx.journeys.update({
          where: { id },
          data: { active, revision: { increment: 1 } },
        });
        await wake(tx, workspace_id);
      } else if (input.action === "retry") {
        await wake(tx, workspace_id);
      } else {
        const r = await tx.journey_runs.findFirst({
          where: {
            workspace_id,
            id: input.id,
            revision: input.revision,
            state: { in: pending },
          },
        });
        if (!r) throw stale();
        if (input.action !== "cancel") {
          await checkRun(tx, workspace_id, r, actor.id);
          if (
            input.action === "approve"
              ? r.state !== "review"
              : r.state !== "assigned" ||
                r.assignee !== (await member(tx, actor, workspace_id)).id
          )
            throw stale();
        }
        const state =
          input.action === "approve"
            ? "assigned"
            : input.action === "cancel"
              ? "cancelled"
              : "done";
        await tx.journey_runs.update({
          where: { id: r.id },
          data: {
            state,
            note:
              state === "assigned"
                ? "Owner approved"
                : state === "done"
                  ? "Completed internally"
                  : "Cancelled by owner",
            revision: { increment: 1 },
          },
        });
        await wake(tx, workspace_id);
      }
      await audit(tx, actor, workspace_id, "journey_" + input.action);
      return overview(tx, workspace_id);
    });
  }
  // Editors receive assigned instructions only. Never expose CRM data through the team inbox.
  @Get("mine")
  @ApiOkResponse({ schema: inputSchema(assignedTasks) })
  @Header("Cache-Control", "private, no-store")
  mine(@Req() req: Request, @Param("wid") id: string) {
    return this.assigned(req, id);
  }
  @Post("mine")
  @ApiCreatedResponse({ schema: inputSchema(assignedTasks) })
  @Header("Cache-Control", "private, no-store")
  @JsonBody(complete)
  finish(@Req() req: Request, @Param("wid") id: string, @Body() raw: unknown) {
    return this.assigned(req, id, parse(complete, raw));
  }
  private async assigned(
    req: Request,
    workspace_id: string,
    input?: z.infer<typeof complete>,
  ) {
    const actor = await principal(req);
    parse(z.uuid(), workspace_id);
    return asOwner(workspace_id, async (tx, owner) => {
      const m = await member(tx, actor, workspace_id);
      if (!owner.valid || !["owner", "editor"].includes(m.role))
        throw new ForbiddenException();
      const where = {
        workspace_id,
        state: "assigned",
        assignee: m.id,
        journey: { active: true, actor: owner.id },
      };
      if (input) {
        await writable(tx, workspace_id);
        const r = await tx.journey_runs.findFirst({
          where: { ...where, ...input },
        });
        if (!r) throw stale();
        await checkRun(tx, workspace_id, r, owner.id);
        await tx.journey_runs.update({
          where: { id: r.id },
          data: {
            state: "done",
            note: "Completed internally",
            revision: { increment: 1 },
          },
        });
        await audit(tx, actor, workspace_id, "journey_complete");
      }
      return tx.journey_runs.findMany({
        where,
        select: {
          id: true,
          task: true,
          revision: true,
          due: true,
          trigger: true,
        },
        orderBy: { due: "asc" },
      });
    });
  }
}
