import {
  Catch,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { MissingOwner } from "../../packages/db/delivery";
import { report } from "../../packages/providers/errors";
import { StorageError } from "../../packages/providers/storage";
// A program reads the code. A person reads the message, which may change.
const codes: Record<number, string> = {
  401: "sign_in_required",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  412: "precondition_failed",
  413: "too_large",
  429: "rate_limited",
  503: "unavailable",
};
const codeOf = (status: number) =>
  codes[status] ?? (status >= 500 ? "server_error" : "invalid_request");
// Sending the same request again later can work without any correction.
const retryable = (status: number) => [429, 502, 503, 504].includes(status);
export function fail(e: unknown, req: Request, res: Response) {
  const trace = report(e, req.method + " " + (req.route?.path ?? "unknown"));
  if (res.headersSent) return res.end();
  res.status(500).json({
    statusCode: 500,
    code: codeOf(500),
    retryable: false,
    message:
      "Something went wrong on our side. Try again, or send support this code: " +
      trace.slice(0, 8),
    trace,
  });
}
// Every database connection was taken. A page can simply be read again. A change can
// have several steps, so nobody is told to repeat it blindly.
const busy = (e: unknown) => {
  const { code, message } = (e ?? {}) as { code?: unknown; message?: unknown };
  return (
    code === "P2024" ||
    (code === "P2028" && /unable to start a transaction/i.test(String(message)))
  );
};
// Expected refusals keep their message. Anything else is logged with a code.
@Catch()
export class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    // An old tab or an old link can still name a workspace that was deleted.
    const full = busy(error);
    const e =
      error instanceof MissingOwner
        ? new NotFoundException("This workspace does not exist any more.")
        : full
          ? new ServiceUnavailableException(
              host.switchToHttp().getRequest<Request>().method === "GET"
                ? "GrowthPilot is very busy. Try again in a few seconds."
                : {
                    statusCode: 503,
                    code: "unavailable",
                    retryable: false,
                    message:
                      "GrowthPilot is very busy, so this may not be saved. Reload the page and check before you try again.",
                  },
            )
          : error;
    const http = host.switchToHttp(),
      res = http.getResponse<Response>();
    const status =
      e instanceof HttpException
        ? e.getStatus()
        : Number((e as { status?: unknown } | null)?.status);
    if (!(status >= 400 && status < 600))
      return fail(e, http.getRequest<Request>(), res);
    if (e instanceof StorageError)
      report(e, http.getRequest<Request>().method + " picture");
    if (full) report(error, "database connections");
    if (res.headersSent) return res.end();
    if (full) res.setHeader("Retry-After", "5");
    if (status === 429 && !res.hasHeader("Retry-After"))
      res.setHeader("Retry-After", "60");
    const body =
      e instanceof HttpException
        ? e.getResponse()
        : e instanceof StorageError
          ? e.message
          : status === 413
            ? "This is too large to save at once. Shorten it and try again."
            : "This request could not be read.";
    res.status(status).json({
      statusCode: status,
      code: codeOf(status),
      retryable: retryable(status),
      ...(typeof body === "string" ? { message: body } : body),
    });
  }
}
