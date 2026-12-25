import { spawn } from "node:child_process";
import { parse } from "dotenv";
import { readFileSync, watchFile } from "node:fs";
const config = { ...parse(readFileSync(".env")), ...process.env };
const dev = !process.argv.includes("--preview");
const children = new Set();
const googleKeys = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];
let api;
function launch(args, keys) {
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
  for (const key of [
    "POSTGRES_PASSWORD",
    "APP_PASSWORD",
    "REDIS_PASSWORD",
    "MIGRATION_DATABASE_URL",
    "OPENAI_API_KEY",
    "PLANNER_LIVE",
    "AI_DAILY_CENTS",
    "WP_STAGING_ORIGIN",
    "WP_STAGING_WORKSPACE",
    "WP_STAGING_WRITES",
    "SESSION_SECRET",
    "SANDBOX_WEBHOOK_SECRET",
    "META_APP_ID",
    "META_APP_SECRET",
    "META_TOKEN_KEY",
    "META_TEST_WORKSPACE",
    "META_TEST_PAGE_ID",
    "META_TEST_SEND",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GSC_TOKEN_KEY",
    "GSC_TEST_WORKSPACE",
  ])
    delete env[key];
  for (const key of keys) if (config[key] !== undefined) env[key] = config[key];
  const child = spawn(process.execPath, args, { stdio: "inherit", env });
  children.add(child);
  if (keys.includes("SESSION_SECRET")) api = child;
  child.on("exit", (code) => {
    if (children.delete(child)) stop(code ?? 1);
  });
  return child;
}
function stop(code) {
  for (const child of children) child.kill();
  process.exit(code);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
function startService(app) {
  launch(
    dev
      ? ["--import", "tsx", "--watch", "apps/" + app + "/main.ts"]
      : ["dist/apps/" + app + "/main.js"],
    [
      "APP_ENV",
      ...(app === "api"
        ? [
            "OPENAI_API_KEY",
            "PLANNER_LIVE",
            "AI_DAILY_CENTS",
            "WP_STAGING_ORIGIN",
            "WP_STAGING_WORKSPACE",
            "WP_STAGING_WRITES",
            "SESSION_SECRET",
            "SANDBOX_WEBHOOK_SECRET",
            "META_APP_ID",
            "META_APP_SECRET",
          ]
        : []),
      // Both services deliver to the allowlisted test Page. The app secret stays in the API.
      "META_TOKEN_KEY",
      "META_TEST_WORKSPACE",
      "META_TEST_PAGE_ID",
      // The worker refreshes read-only Search Console access.
      ...googleKeys,
      "GSC_TOKEN_KEY",
      "GSC_TEST_WORKSPACE",
      "APP_URL",
      "API_URL",
      "DEMO_ENABLED",
      "OUTBOUND_PAUSED",
      "OUTBOUND_CANARY",
      "LIVE_PUBLISH_ENABLED",
      "META_TEST_SEND",
      "DATABASE_URL",
      "REDIS_URL",
    ],
  );
}
for (const service of ["worker", "api"]) startService(service);
// Reload only the local compiled API. Never pass app secrets to Next.
if (!dev && config.APP_ENV === "local") {
  watchFile(".env", { interval: 1200 }, () => {
    let next;
    try {
      next = { ...parse(readFileSync(".env")), ...process.env };
    } catch {
      return;
    }
    if (
      !next.DATABASE_URL ||
      !googleKeys.some((key) => config[key] !== next[key])
    )
      return;
    for (const key of googleKeys) config[key] = next[key];
    if (!children.delete(api)) return;
    api.once("exit", () => startService("api"));
    api.kill();
  });
}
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
