import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Query,
  Post,
  Req,
} from "@nestjs/common";
import { z } from "zod";
import { ApiQuery, ApiCreatedResponse, ApiOkResponse } from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { principal, type Actor } from "./identity";
import { audit, limited, member, parse, scoped } from "./workspaces";
import { inputSchema, JsonBody } from "./api-body";
import { team } from "../../packages/db/journeys";
import { localDay } from "../../packages/db/strategy";
import { assign, taskView, tell } from "../../packages/db/tasks";
import { day } from "../../packages/contracts/planner";
import {
  taskPage,
  taskStatus,
  taskReceipt,
  type TaskPage,
  taskBoard,
  taskCommand,
  type TaskBoard,
} from "../../packages/contracts/office";
type Tx = Prisma.TransactionClient;
const stale = () =>
  new ConflictException("This task changed. Reload the list and try again.");
// An owner sees every task. An editor sees the tasks on that seat only.
async function seat(
  tx: Tx,
  actor: Actor,
  workspace_id: string,
  includeTeam = true,
) {
  const m = await member(tx, actor, workspace_id);
  if (m.role !== "owner" && m.role !== "editor") throw new ForbiddenException();
  const { timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { timezone: true },
  });
  const owner = m.role === "owner";
  return {
    m,
    owner,
    today: localDay(Date.now(), timezone),
    people: !includeTeam
      ? []
      : (await team(tx, workspace_id)).filter((p) => owner || p.id === m.id),
    mine: { workspace_id, ...(owner ? {} : { assignee: m.id }) },
  };
}
async function board(
  tx: Tx,
  s: Awaited<ReturnType<typeof seat>>,
): Promise<TaskBoard> {
  const open = await tx.office_tasks.findMany({
    where: { ...s.mine, done_at: null },
    orderBy: [{ due: "asc" }, { created_at: "asc" }],
    take: 200,
  });
  const done = await tx.office_tasks.findMany({
    where: { ...s.mine, done_at: { not: null } },
    orderBy: { done_at: "desc" },
    take: 20,
  });
  return {
    today: s.today,
    owner: s.owner,
    me: s.m.id,
    team: s.people,
    open: open.map(taskView),
    done: done.map(taskView),
  };
}
const pageQuery = z.strictObject({
  limit: limited,
  cursor: z.string().length(47).optional(),
});
type Seat = Awaited<ReturnType<typeof seat>>;
async function mark(tx: Tx, s: Seat, input: z.infer<typeof taskStatus>) {
  const { id, revision, action } = input;
  const updated = await tx.office_tasks.updateMany({
    where: {
      ...s.mine,
      id,
      revision,
      done_at: action === "reopen" ? { not: null } : null,
    },
    data: {
      revision: { increment: 1 },
      done_at: action === "finish" ? new Date() : null,
    },
  });
  if (!updated.count) throw stale();
}
@Controller("v1/workspaces/:wid/tasks")
export class Tasks {
  @Get("open")
  @Header("Cache-Control", "private, no-store")
  @ApiQuery({
    name: "limit",
    required: false,
    schema: { type: "integer", minimum: 1, maximum: 50, default: 20 },
  })
  @ApiQuery({
    name: "cursor",
    required: false,
    type: String,
    description: "Use nextCursor from the preceding page.",
  })
  @ApiOkResponse({ schema: inputSchema(taskPage) })
  async open(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Query() raw: unknown,
  ): Promise<TaskPage> {
    const actor = await principal(req);
    const { limit, cursor } = parse(pageQuery, raw);
    const size = Number(limit ?? 20);
    const after = cursor
      ? parse(z.tuple([z.iso.date(), z.uuid()]), cursor.split("."))
      : null;
    return scoped(actor, workspace_id, async (tx) => {
      const s = await seat(tx, actor, workspace_id, false);
      const rows = await tx.office_tasks.findMany({
        where: {
          ...s.mine,
          done_at: null,
          ...(after
            ? {
                OR: [
                  { due: { gt: after[0] } },
                  { due: after[0], id: { gt: after[1] } },
                ],
              }
            : {}),
        },
        orderBy: [{ due: "asc" }, { id: "asc" }],
        take: size + 1,
        select: {
          id: true,
          revision: true,
          title: true,
          due: true,
          assignee: true,
        },
      });
      const last = rows[size - 1];
      return {
        today: s.today,
        items: rows.slice(0, size),
        nextCursor:
          rows.length > size && last ? last.due + "." + last.id : null,
      };
    });
  }
  @Post("status")
  @Header("Cache-Control", "private, no-store")
  @JsonBody(taskStatus)
  @ApiCreatedResponse({ schema: inputSchema(taskReceipt) })
  async status(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    return scoped(actor, workspace_id, async (tx) => {
      const s = await seat(tx, actor, workspace_id, false);
      const input = parse(taskStatus, raw);
      await mark(tx, s, input);
      await audit(tx, actor, workspace_id, "task_" + input.action);
      const updated = await tx.office_tasks.findFirstOrThrow({
        where: { ...s.mine, id: input.id },
        select: { id: true, revision: true, done_at: true },
      });
      return {
        id: updated.id,
        revision: updated.revision,
        done: updated.done_at?.toISOString() ?? null,
      };
    });
  }
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOkResponse({ schema: inputSchema(taskBoard) })
  async get(@Req() req: Request, @Param("wid") id: string) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) =>
      board(tx, await seat(tx, actor, id)),
    );
  }
  @Post()
  @Header("Cache-Control", "private, no-store")
  @JsonBody(taskCommand)
  @ApiCreatedResponse({ schema: inputSchema(taskBoard) })
  async post(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    return scoped(actor, workspace_id, async (tx) => {
      const s = await seat(tx, actor, workspace_id);
      const input = parse(taskCommand, raw);
      const { id } = input;
      if (input.action === "create" || input.action === "move") {
        if (!s.owner) throw new ForbiddenException();
        if (!s.people.some((p) => p.id === input.assignee))
          throw new BadRequestException("Choose a current owner or editor.");
        if (input.due < s.today || input.due > day(s.today, 365))
          throw new BadRequestException("Choose a date from today onward.");
      }
      if (input.action === "create") {
        if (
          (await tx.office_tasks.count({
            where: { workspace_id, done_at: null },
          })) >= 200
        )
          throw new ConflictException(
            "Finish some of the 200 open tasks first.",
          );
        const { title, note, assignee, due } = input;
        if (
          !(await assign(tx, workspace_id, { id, title, note, assignee, due }))
        )
          throw stale();
      } else if (input.action === "move") {
        const { count } = await tx.office_tasks.updateMany({
          where: { ...s.mine, id, revision: input.revision, done_at: null },
          data: {
            revision: { increment: 1 },
            due: input.due,
            assignee: input.assignee,
          },
        });
        if (!count) throw stale();
        const task = await tx.office_tasks.findUniqueOrThrow({
          where: { id },
        });
        await tell(
          tx,
          workspace_id,
          task.assignee,
          "Task due " + task.due + ": " + task.title,
        );
      } else {
        await mark(tx, s, input);
      }
      await audit(tx, actor, workspace_id, "task_" + input.action);
      return board(tx, s);
    });
  }
}
