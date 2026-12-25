import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execSync } from "node:child_process";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
if (!existsSync(".env")) {
  const key = () => randomBytes(32).toString("hex");
  const admin = key(),
    app = key(),
    redis = key();
  writeFileSync(
    ".env",
    `APP_ENV=local
DEMO_ENABLED=true
LIVE_PUBLISH_ENABLED=false
APP_URL=http://127.0.0.1:3000
API_URL=http://127.0.0.1:4000
POSTGRES_PASSWORD=${admin}
APP_PASSWORD=${app}
REDIS_PASSWORD=${redis}
MIGRATION_DATABASE_URL=postgresql://gp_admin:${admin}@127.0.0.1:55432/growthpilot
DATABASE_URL=postgresql://gp_runtime:${app}@127.0.0.1:55432/growthpilot
REDIS_URL=redis://:${redis}@127.0.0.1:56379
SESSION_SECRET=${key()}
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
`,
    { flag: "wx", mode: 0o600 },
  );
}
const config = { ...parse(readFileSync(".env")), ...process.env };
if (
  config.APP_ENV !== "local" ||
  config.DEMO_ENABLED !== "true" ||
  config.LIVE_PUBLISH_ENABLED !== "false" ||
  config.MIGRATION_DATABASE_URL !==
    `postgresql://gp_admin:${config.POSTGRES_PASSWORD}@127.0.0.1:55432/growthpilot` ||
  config.DATABASE_URL !==
    `postgresql://gp_runtime:${config.APP_PASSWORD}@127.0.0.1:55432/growthpilot` ||
  config.REDIS_URL !== `redis://:${config.REDIS_PASSWORD}@127.0.0.1:56379`
)
  throw Error("Setup requires local Compose configuration");
for (const cmd of [
  "docker compose up -d --wait",
  "pnpm generate",
  "pnpm migrate",
  "pnpm seed:demo",
])
  execSync(cmd, { stdio: "inherit" });
