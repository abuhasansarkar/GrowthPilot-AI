import {
  Body,
  Controller,
  Header,
  HttpCode,
  NotFoundException,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiQuery } from "@nestjs/swagger";
import type { Request } from "express";
import { stopLink, stopped } from "../../packages/contracts/mail-stop";
import { asOwner, MissingOwner } from "../../packages/db/delivery";
import { stopNews } from "../../packages/db/customer-mail";
import { stopReports } from "../../packages/db/report-mail";
import { JsonBody, Returns } from "./api-body";
import { visitor } from "./identity";
import { throttle } from "./limits";
// Public. The random value in the link is the only credential. The page sends JSON, and
// the button of a mail program sends the same values in the address (RFC 8058).
@Controller("v1/stop-emails")
export class StopEmails {
  @Post()
  @Returns(stopped)
  @JsonBody(stopLink)
  @ApiQuery({ name: "kind", type: String, required: false })
  @ApiQuery({ name: "workspace", type: String, required: false })
  @ApiQuery({ name: "id", type: String, required: false })
  @ApiQuery({ name: "token", type: String, required: false })
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async stop(
    @Req() req: Request,
    @Body() raw: unknown,
    @Query() query: object,
  ) {
    await throttle("stop-emails:" + visitor(req), 60);
    const gone = new NotFoundException(
      "This link is not complete. Open it again from the email, or answer the email.",
    );
    const link = stopLink.safeParse("token" in query ? query : raw);
    if (!link.success) throw gone;
    const { kind, workspace, id, token } = link.data;
    const found = await asOwner(workspace, (tx) =>
      (kind === "news" ? stopNews : stopReports)(tx, workspace, id, token),
    ).catch((e: unknown) => {
      // The workspace is gone, and its list with it.
      if (e instanceof MissingOwner) return true;
      throw e;
    });
    if (!found) throw gone;
    return { status: "stopped" as const };
  }
}
