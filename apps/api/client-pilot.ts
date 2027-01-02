import { ApiCreatedResponse, ApiOkResponse } from "@nestjs/swagger";
import { z } from "zod";
import { JsonBody, inputSchema } from "./api-body";
import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Param,
  Header,
  ConflictException,
} from "@nestjs/common";
import type { Request } from "express";
import {
  advance,
  command,
  initial,
  pilot,
  type View,
} from "../../packages/contracts/client-pilot";
import { automationOwner } from "./followups";
import { audit, parse } from "./workspaces";
const result = {
  schema: inputSchema(
    z.strictObject({ revision: z.int().nonnegative(), pilot }),
  ),
};
@Controller("v1/workspaces/:wid/client-pilot")
export class ClientPilot {
  @Get()
  @ApiOkResponse(result)
  @Header("Cache-Control", "private, no-store")
  read(@Req() req: Request, @Param("wid") workspace_id: string): Promise<View> {
    return automationOwner(req, workspace_id, "pilot", async (tx) => {
      const row = await tx.client_pilots.findUnique({
        where: { workspace_id },
      });
      return {
        revision: row?.revision ?? 0,
        pilot: row ? pilot.parse(row.data) : initial(),
      };
    });
  }
  @Post()
  @ApiCreatedResponse(result)
  @JsonBody(command)
  @Header("Cache-Control", "private, no-store")
  change(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ): Promise<View> {
    return automationOwner(req, workspace_id, "pilot", async (tx, actor) => {
      const input = parse(command, raw);
      const row = await tx.client_pilots.findUnique({
        where: { workspace_id },
      });
      if (input.revision !== (row?.revision ?? 0))
        throw new ConflictException("The pilot changed. Reload before saving.");
      const prev = row ? pilot.parse(row.data) : initial();
      const next = advance(prev, input);
      if (!next)
        throw new ConflictException(
          "Check the preparation steps and pilot status.",
        );
      const saved = await tx.client_pilots.upsert({
        where: { workspace_id },
        create: { workspace_id, data: next },
        update: { data: next, revision: { increment: 1 } },
      });
      await audit(
        tx,
        actor,
        workspace_id,
        "pilot_" + (prev.state !== next.state ? next.state : input.action),
      );
      return { revision: saved.revision, pilot: next };
    });
  }
}
