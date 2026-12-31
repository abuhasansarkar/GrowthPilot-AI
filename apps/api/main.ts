import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { SwaggerModule } from "@nestjs/swagger";
import { settings } from "../../packages/providers";
import { AppModule } from "./app";
import { apiDocument } from "./openapi";
import { configure } from "./setup";
async function start() {
  const { APP_ENV, API_URL } = settings();
  const local = APP_ENV === "local";
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    ...(local ? {} : { logger: ["error", "warn"] as const }),
  });
  configure(app);
  app.enableShutdownHooks();
  // The route list helps developers. The public does not need it.
  if (local) SwaggerModule.setup("docs", app, apiDocument(app));
  await app.listen(
    Number(new URL(API_URL).port),
    local ? "127.0.0.1" : "0.0.0.0",
  );
}
void start();
