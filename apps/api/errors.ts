import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { report } from "../../packages/providers/errors";
export function fail(e: unknown, req: Request, res: Response) {
  const trace = report(e, req.method + " " + (req.route?.path ?? "unknown"));
  if (res.headersSent) return res.end();
  res.status(500).json({
    statusCode: 500,
    message:
      "Something went wrong on our side. Try again, or send support this code: " +
      trace.slice(0, 8),
    trace,
  });
}
// Expected refusals keep their message. Anything else is logged with a code.
@Catch()
export class Errors implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp(),
      res = http.getResponse<Response>();
    const status =
      e instanceof HttpException
        ? e.getStatus()
        : Number((e as { status?: unknown } | null)?.status);
    if (!(status >= 400 && status < 600))
      return fail(e, http.getRequest<Request>(), res);
    if (res.headersSent) return res.end();
    const body =
      e instanceof HttpException
        ? e.getResponse()
        : "This request could not be read.";
    res
      .status(status)
      .json(
        typeof body === "string" ? { statusCode: status, message: body } : body,
      );
  }
}
