import { ApiHeader } from "@nestjs/swagger";
import { inboxReceipt } from "../../packages/contracts/automation-responses";
import { Creates, JsonBody } from "./api-body";
import {
  Controller,
  Post,
  Req,
  Param,
  Body,
  ForbiddenException,
  NotFoundException,
  type RawBodyRequest,
} from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { sample } from "../../packages/contracts/inbox";
import { authentic } from "../../packages/providers/crm";
import { features } from "../../packages/providers/features";
import { asOwner } from "../../packages/db/delivery";
import { writable } from "../../packages/db/billing";
import { actInbox } from "../../packages/db/inbox";
const inbound = z.strictObject({ workspace: z.uuid(), message: sample });
@Controller("v1/workspaces/:wid/inbox")
export class InboxHook {
  @Post("webhook")
  @Creates(inboxReceipt)
  @JsonBody(inbound)
  @ApiHeader({ name: "x-gp-time", required: true })
  @ApiHeader({ name: "x-gp-signature", required: true })
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Param("wid") wid: string,
    @Body() body: unknown,
  ) {
    const key = process.env.INBOX_TEST_KEY;
    if (
      !features().inbox ||
      process.env.INBOX_TEST_ENABLED !== "true" ||
      process.env.INBOX_TEST_WORKSPACE !== wid ||
      !key ||
      key.trim().length < 32
    )
      throw new NotFoundException();
    if (
      !req.rawBody ||
      !authentic(
        req.rawBody,
        req.get("x-gp-time") ?? "",
        req.get("x-gp-signature") ?? "",
        key,
      )
    )
      throw new ForbiddenException();
    const value = inbound.safeParse(body);
    if (!value.success || value.data.workspace !== wid)
      throw new ForbiddenException();
    return asOwner(wid, async (tx, owner) => {
      if (!owner.valid) throw new ForbiddenException();
      await writable(tx, wid);
      return actInbox(
        tx,
        {
          workspace_id: wid,
          user_id: owner.id,
          id: owner.member,
          role: "owner",
        },
        value.data.message,
        true,
      );
    });
  }
}
