import "reflect-metadata";
import { Strategy } from "./strategy";
import { Tasks } from "./tasks";
import { AdPreviews, EconomicsApi } from "./economics";
import { ClientReports, ReportsHub } from "./client-reports";
import { Journeys } from "./journeys";
import { Sales } from "./sales";
import { Outcomes } from "./outcomes";
import { Social } from "./social";
import { Channels, Media } from "./channels";
import { Calendar } from "./calendar";
import { InboxHook } from "./inbox-hook";
import { InboxApi } from "./inbox";
import { ClientPilot } from "./client-pilot";
import { WeeklyReports } from "./weekly-reports";
import { Crm } from "./crm";
import { Followups } from "./followups";
import { Agency } from "./agency";
import { FormLink, GoogleSearch, Insights, SiteEvents } from "./insights";
import { Reviews } from "./reviews";
import { Billing } from "./billing";
import { StudioApi } from "./studio";
import { Planner } from "./planner";
import { BrandHub } from "./hub";
import { Accounts, Workspaces } from "./workspaces";
import { Tools } from "./tools";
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
  @ApiOkResponse({
    schema: schema(z.strictObject({ status: z.literal("alive") })),
  })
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
  @ApiOkResponse({
    schema: schema(
      z.array(
        z.strictObject({
          name: z.string(),
          connected: z.literal(false),
          mode: z.literal("preview only"),
        }),
      ),
    ),
  })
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
    Accounts,
    Workspaces,
    Tools,
    BrandHub,
    Planner,
    StudioApi,
    Reviews,
    Social,
    Channels,
    Media,
    Calendar,
    Agency,
    Followups,
    Crm,
    WeeklyReports,
    ClientPilot,
    Outcomes,
    Sales,
    Journeys,
    Strategy,
    Tasks,
    EconomicsApi,
    AdPreviews,
    ClientReports,
    ReportsHub,
    InboxApi,
    InboxHook,
    Insights,
    Billing,
    SiteEvents,
    FormLink,
    GoogleSearch,
  ],
})
export class AppModule {}
