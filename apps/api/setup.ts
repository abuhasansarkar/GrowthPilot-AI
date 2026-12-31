import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";
import security from "../../packages/contracts/headers.json";
import { ContractCheck, contractLog } from "./contract-check";
import { Errors, fail } from "./errors";
import { Once } from "./idempotency";
import { identityHandler } from "./identity";
import { monitor } from "./monitor";
// Everything around the routes. Tests start the API with the same rules.
export function configure(app: NestExpressApplication) {
  const local = process.env.APP_ENV === "local";
  app.use((_: Request, res: Response, next: NextFunction) => {
    for (const { key, value } of security) res.setHeader(key, value);
    if (!local) res.setHeader("Strict-Transport-Security", "max-age=31536000");
    res.setHeader("Cache-Control", "private, no-store");
    next();
  });
  app.use(monitor);
  app
    .getHttpAdapter()
    .getInstance()
    .disable("x-powered-by")
    .all("/api/auth/*path", (req: Request, res: Response) =>
      identityHandler(req, res).catch((e: unknown) => fail(e, req, res)),
    );
  // A full content pack in a script such as Bangla needs about 300 KB. The
  // identity routes above read their own body, so this has to come after them.
  app.useBodyParser("json", { limit: "1mb" });
  app.useGlobalFilters(new Errors());
  const log = contractLog();
  app.useGlobalInterceptors(
    new Once(),
    ...(log ? [new ContractCheck(log)] : []),
  );
}
