import {
  Controller,
  Get,
  Post,
  Req,
  Param,
  Query,
  Body,
  Header,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import { ApiCreatedResponse, ApiOkResponse, ApiQuery } from "@nestjs/swagger";
import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { principal } from "./identity";
import { scoped, member, parse, audit } from "./workspaces";
import { inputSchema, JsonBody } from "./api-body";
import {
  report,
  previous,
  scope,
  write,
  segments,
  type Segment,
  type Report,
} from "../../packages/contracts/outcomes";

async function read(
  tx: Prisma.TransactionClient,
  workspace_id: string,
  month: string,
  segment: Segment,
): Promise<Report> {
  const rows = await tx.monthly_outcomes.findMany({
    where: { workspace_id, segment, month: { in: [month, previous(month)] } },
  });
  function at(m: string) {
    const row = rows.find((r) => r.month === m);
    return row
      ? {
          month: row.month,
          segment: row.segment,
          figures: row.figures,
          revision: row.revision,
          updated: row.updated_at.toISOString(),
        }
      : null;
  }
  return report.parse({ current: at(month), previous: at(previous(month)) });
}

@Controller("v1/workspaces/:wid/outcomes")
export class Outcomes {
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOkResponse({ schema: inputSchema(report) })
  @ApiQuery({ name: "month", example: "2026-02" })
  @ApiQuery({ name: "segment", enum: [...segments] })
  async get(
    @Req() req: Request,
    @Param("wid") id: string,
    @Query() query: unknown,
  ) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      const { month, segment } = parse(scope, query);
      return read(tx, id, month, segment);
    });
  }
  @Post()
  @Header("Cache-Control", "private, no-store")
  @JsonBody(write)
  @ApiCreatedResponse({ schema: inputSchema(report) })
  async save(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    return scoped(actor, workspace_id, async (tx) => {
      if ((await member(tx, actor, workspace_id)).role !== "owner")
        throw new ForbiddenException();
      const { month, segment, revision, figures } = parse(write, raw);
      const key = { workspace_id, month, segment };
      const { count } =
        revision === 0
          ? await tx.monthly_outcomes.createMany({
              data: [{ ...key, figures }],
              skipDuplicates: true,
            })
          : await tx.monthly_outcomes.updateMany({
              where: { ...key, revision },
              data: { figures, revision: { increment: 1 } },
            });
      if (!count)
        throw new ConflictException(
          "A newer version exists. Reload and reconcile your figures.",
        );
      await audit(tx, actor, workspace_id, "outcomes_saved");
      return read(tx, workspace_id, month, segment);
    });
  }
}
