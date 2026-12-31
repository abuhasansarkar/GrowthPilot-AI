import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  RequestMethod,
  StreamableFile,
} from "@nestjs/common";
import { appendFileSync } from "node:fs";
import type { Request, Response } from "express";
import { tap } from "rxjs";
import { contractOf } from "./api-body";
// Compares every real answer with its documented shape during local tests.
// It writes field names and rules only, never a value from the answer.
export const contractLog = () =>
  process.env.APP_ENV === "local" ? process.env.CONTRACT_LOG : undefined;
type Documented = Record<string, { schema?: object } | undefined>;
type Handler = (...input: never[]) => unknown;
type Owner = new (...input: never[]) => unknown;
// Null means that this answer is a file or a redirect without a JSON body.
export function compare(
  owner: Owner,
  handler: Handler,
  status: number | null,
  answer: unknown,
) {
  const documented: Documented =
    Reflect.getMetadata("swagger/apiResponse", handler) ?? {};
  const code =
    status ?? Object.keys(documented).find((s) => /^2\d\d$/.test(s)) ?? "";
  const contract = contractOf(documented[code]?.schema);
  // Without HTTP, a handler that documents a redirect only has no answer.
  const other = status === null && !code && Object.keys(documented).length;
  if (
    !contract &&
    (documented[code] || other || answer instanceof StreamableFile)
  )
    return null;
  const result = contract?.safeParse(
    JSON.parse(JSON.stringify(answer) ?? "null"),
  );
  const issues = result?.error?.issues.map(
    (i) =>
      i.path.map((p) => (typeof p === "number" ? "*" : p)).join(".") +
      ": " +
      i.code +
      ("keys" in i ? " " + i.keys.join(",") : ""),
  );
  const paths = [owner, handler].map((x) =>
    [Reflect.getMetadata("path", x) ?? ""].flat()[0].replace(/^\/|\/$/g, ""),
  );
  return {
    op:
      RequestMethod[Reflect.getMetadata("method", handler)] +
      " /" +
      paths.filter(Boolean).join("/"),
    statusCode: Number(code),
    ok: !!result?.success,
    issues: contract
      ? [...new Set(issues ?? [])].slice(0, 12)
      : ["no documented answer for this status"],
  };
}
@Injectable()
export class ContractCheck implements NestInterceptor {
  constructor(private readonly file: string) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp(),
      req = http.getRequest<Request>(),
      res = http.getResponse<Response>();
    return next.handle().pipe(
      tap((answer: unknown) => {
        const line = compare(
          context.getClass(),
          context.getHandler() as Handler,
          res.statusCode,
          answer,
        );
        if (!line) return;
        // One handler can serve several routes, such as the channels.
        line.op = req.method + " " + req.route.path;
        appendFileSync(this.file, JSON.stringify(line) + "\n");
      }),
    );
  }
}
