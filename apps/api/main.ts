import { monitor } from "./monitor";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";
import { identityHandler } from "./identity";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app";
import { Errors, fail } from "./errors";
import { settings } from "../../packages/providers";
import security from "../../packages/contracts/headers.json";
async function start() {
  const { APP_ENV, API_URL } = settings();
  const local = APP_ENV === "local";
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    ...(local ? {} : { logger: ["error", "warn"] as const }),
  });
  app.use((_: Request, res: Response, next: NextFunction) => {
    for (const { key, value } of security) res.setHeader(key, value);
    if (!local) res.setHeader("Strict-Transport-Security", "max-age=31536000");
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
  app.useGlobalFilters(new Errors());
  app.enableShutdownHooks();
  // The route list helps developers. The public does not need it.
  if (local)
    SwaggerModule.setup(
      "docs",
      app,
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder().setTitle("GrowthPilot").setVersion("1").build(),
      ),
    );
  await app.listen(
    Number(new URL(API_URL).port),
    local ? "127.0.0.1" : "0.0.0.0",
  );
}
void start();
