import {
  inboxView,
  inboxReceipt,
} from "../../packages/contracts/automation-responses";
import { Creates, Returns, JsonBody } from "./api-body";
import {
  Controller,
  Header,
  Get,
  Post,
  Req,
  Param,
  Body,
} from "@nestjs/common";
import type { Request } from "express";
import { inboxAction } from "../../packages/contracts/inbox";
import { desk, actInbox } from "../../packages/db/inbox";
import { principal } from "./identity";
import { member, parse, scoped } from "./workspaces";
@Controller("v1/workspaces/:wid/inbox")
export class InboxApi {
  @Get()
  @Returns(inboxView)
  @Header("Cache-Control", "private, no-store")
  async read(@Req() req: Request, @Param("wid") wid: string) {
    const actor = await principal(req);
    return scoped(actor, wid, async (tx) =>
      desk(tx, await member(tx, actor, wid)),
    );
  }
  @Post()
  @Creates(inboxReceipt)
  @JsonBody(inboxAction)
  async change(
    @Req() req: Request,
    @Param("wid") wid: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    return scoped(actor, wid, async (tx) =>
      actInbox(tx, await member(tx, actor, wid), parse(inboxAction, raw)),
    );
  }
}
