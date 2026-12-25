import { monitor } from "./monitor";
import { NestFactory } from "@nestjs/core";
import { identityHandler } from "./identity";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app";
import { settings } from "../../packages/providers";
async function start() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.use(monitor);
  app.getHttpAdapter().getInstance().all("/api/auth/*path", identityHandler);
  app.enableShutdownHooks();
  const spec = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle("GrowthPilot").setVersion("1").build(),
  );
  SwaggerModule.setup("docs", app, spec);
  await app.listen(Number(new URL(settings().API_URL).port), "127.0.0.1");
}
void start();
