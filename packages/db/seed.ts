import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { ids } from "../contracts";
import { settings } from "../providers";
const env = settings();
const url = new URL(process.env.MIGRATION_DATABASE_URL ?? "");
if (
  !env.DEMO_ENABLED ||
  url.protocol !== "postgresql:" ||
  url.host !== "127.0.0.1:55432" ||
  url.pathname !== "/growthpilot" ||
  url.username !== "gp_admin" ||
  url.search
)
  throw Error("Local demo database required");
const admin = new PrismaClient({ datasourceUrl: url.href });
admin.workspace
  .createMany({
    skipDuplicates: true,
    data: [
      {
        id: ids.harbor,
        name: "Harbor Wash",
        city: "Tampa",
        service: "Driveway cleaning",
        cta: "/quote",
        timezone: "America/New_York",
        locale: "en-US",
      },
      {
        id: ids.north,
        name: "North Studio",
        timezone: "Europe/London",
        locale: "en-GB",
      },
    ],
  })
  .then(({ count }) => console.log("Workspaces created", count))
  .finally(() => admin.$disconnect());
