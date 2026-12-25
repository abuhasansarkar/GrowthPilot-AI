import { spawn } from "node:child_process";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
const config = { ...parse(readFileSync(".env")), ...process.env };
const dev = !process.argv.includes("--preview");
const children = [];
function launch(args, keys) {
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
  for (const key of [
    "POSTGRES_PASSWORD",
    "APP_PASSWORD",
    "REDIS_PASSWORD",
    "MIGRATION_DATABASE_URL",
    "SESSION_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
  ])
    delete env[key];
  for (const key of keys) if (config[key] !== undefined) env[key] = config[key];
  const child = spawn(process.execPath, args, { stdio: "inherit", env });
  children.push(child);
  child.on("exit", (code) => stop(code ?? 1));
}
function stop(code) {
  for (const child of children) child.kill();
  process.exit(code);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
for (const app of ["worker", "api"])
  launch(
    dev
      ? ["--import", "tsx", "--watch", "apps/" + app + "/main.ts"]
      : ["dist/apps/" + app + "/main.js"],
    [
      "APP_ENV",
      ...(app === "api"
        ? [
            "SESSION_SECRET",
            "APP_URL",
            "GOOGLE_CLIENT_ID",
            "GOOGLE_CLIENT_SECRET",
          ]
        : []),
      "API_URL",
      "DEMO_ENABLED",
      "LIVE_PUBLISH_ENABLED",
      "DATABASE_URL",
      "REDIS_URL",
    ],
  );
launch(
  [
    "node_modules/next/dist/bin/next",
    dev ? "dev" : "start",
    "apps/web",
    "-H",
    "127.0.0.1",
    "-p",
    new URL(config.APP_URL).port,
    ...(dev ? ["--webpack"] : []),
  ],
  ["API_URL"],
);
