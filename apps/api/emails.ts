import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpException,
  Post,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import { emailInput, emailReceipt } from "../../packages/contracts/email";
import { ownerAccess } from "../../packages/contracts/owner-security";
import { report } from "../../packages/providers/errors";
import {
  EmailError,
  sendEmail,
  staysLocal,
} from "../../packages/providers/mail";
import { JsonBody, Returns } from "./api-body";
import { listed, principal } from "./identity";
import { throttle } from "./limits";
import { mfaNeeded, parse } from "./workspaces";
@Controller("v1/emails")
export class Emails {
  @Post()
  @HttpCode(200)
  @JsonBody(emailInput)
  @Returns(emailReceipt)
  async send(@Req() req: Request, @Body() body: unknown) {
    const actor = await principal(req);
    const message = parse(emailInput, body);
    // Customers can sign up by themselves. Without a list, any of them could
    // send spam in our name.
    if (
      !listed(process.env.EMAIL_API_USERS, actor.email) &&
      !staysLocal(message.to)
    )
      throw new ForbiddenException("This account may not send emails.");
    if (!ownerAccess(actor)) throw mfaNeeded("Enable MFA first");
    await throttle("email:" + actor.id, 10);
    try {
      return await sendEmail(message);
    } catch (e) {
      const known = e instanceof EmailError;
      throw new HttpException(
        {
          code: "email_failed",
          retryable: known && e.retryable,
          message: known ? e.message : "The email could not be sent.",
          trace: report(e, "POST /v1/emails"),
        },
        500,
      );
    }
  }
}
