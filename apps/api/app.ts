import "reflect-metadata";
import { Social } from "./social";
import { Calendar } from "./calendar";
import { Agency } from "./agency";
import { GoogleSearch, Insights, SiteEvents } from "./insights";
import { Reviews } from "./reviews";
import { Billing } from "./billing";
import { StudioApi } from "./studio";
import { Planner } from "./planner";
import { BrandHub } from "./hub";
import { Workspaces } from "./workspaces";
import { pool } from "./identity";
import {
  Controller,
  Get,
  Module,
  Param,
  NotFoundException,
  Res,
} from "@nestjs/common";
import { ApiOkResponse, ApiServiceUnavailableResponse } from "@nestjs/swagger";
import { redis } from "./limits";
import { db, readWorkspace } from "../../packages/db";
import { ids, workspace, probe } from "../../packages/contracts";
import { settings, demoDestinations } from "../../packages/providers";
import { z } from "zod";
const env = settings();
const schema = (shape: z.ZodType) => {
  const result = z.toJSONSchema(shape, { target: "openapi-3.0" });
  delete result.$schema;
  return result as import("@nestjs/swagger").SchemaObject;
};
@Controller()
class Api {
  @Get("health")
  health() {
    return { status: "alive" };
  }
  @Get("ready")
  @ApiOkResponse({ schema: schema(probe) })
  @ApiServiceUnavailableResponse({ schema: schema(probe) })
  async ready(
    @Res({ passthrough: true }) response: { status: (code: number) => void },
  ) {
    const [database, heartbeat] = await Promise.all([
      Promise.race([
        db.$queryRaw`SELECT workspace_entitlement(),sequence FROM subscriptions LIMIT 0`
          .then(() => true)
          .catch(() => false),
        new Promise<boolean>((resolve) =>
          setTimeout(() => resolve(false), 1200),
        ),
      ]),
      redis.get("foundation:heartbeat").catch(() => undefined),
    ]);
    const redisUp = heartbeat !== undefined,
      worker = heartbeat === "ok";
    const healthy = database && redisUp && worker;
    if (!healthy) response.status(503);
    return probe.parse({
      status: healthy ? "healthy" : "degraded",
      database,
      redis: redisUp,
      worker,
    });
  }
  @Get("v1/demo/:slug")
  @ApiOkResponse({ schema: schema(workspace) })
  async demo(@Param("slug") slug: string) {
    if (!env.DEMO_ENABLED || !Object.hasOwn(ids, slug))
      throw new NotFoundException();
    const result = await readWorkspace(ids[slug as keyof typeof ids]);
    if (!result) throw new NotFoundException();
    return workspace.parse(result);
  }
  @Get("v1/destinations")
  destinations() {
    if (!env.DEMO_ENABLED) throw new NotFoundException();
    return demoDestinations(env);
  }
  async onModuleDestroy() {
    redis.disconnect();
    await pool.end();
    await db.$disconnect();
  }
}
@Module({
  controllers: [
    Api,
    Workspaces,
    BrandHub,
    Planner,
    StudioApi,
    Reviews,
    Social,
    Calendar,
    Agency,
    Insights,
    Billing,
    SiteEvents,
    GoogleSearch,
  ],
})
export class AppModule {}
