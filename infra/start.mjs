import { spawn } from "node:child_process";
import { parse } from "dotenv";
import { readFileSync, watchFile } from "node:fs";
import { createServer } from "node:net";
const config = { ...parse(readFileSync(".env")), ...process.env };
const dev = !process.argv.includes("--preview");
const children = new Set();
const mailKeys = [
  "SMTP_URL",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "SMTP_LIVE",
  "CUSTOMER_MAIL_LIVE",
  "CUSTOMER_MAIL_HOURLY",
  "MAIL_FROM",
];
// Only the API and the worker reach the picture storage.
const storageKeys = [
  "MEDIA_STORE",
  "S3_ENDPOINT",
  "S3_BUCKET",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
];
// Only the API talks to the payment service.
const billingKeys = [
  "BILLING_LIVE",
  "BILLING_PROVIDER",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_SOLO",
  "STRIPE_PRICE_AGENCY",
  "STRIPE_PORTAL",
  "STRIPE_API",
  "POLAR_ACCESS_TOKEN",
  "POLAR_WEBHOOK_SECRET",
  "POLAR_PRODUCT_SOLO",
  "POLAR_PRODUCT_AGENCY",
  "POLAR_SANDBOX",
];
const googleKeys = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];
// The API signs in to these networks and the worker posts and renews access.
const channelKeys = [
  "INSTAGRAM_LIVE",
  "LINKEDIN_LIVE",
  "GOOGLE_BUSINESS_LIVE",
  "THREADS_LIVE",
  "PINTEREST_LIVE",
  "META_APP_ID",
  "META_APP_SECRET",
  "LINKEDIN_CLIENT_ID",
  "LINKEDIN_CLIENT_SECRET",
  "THREADS_APP_ID",
  "THREADS_APP_SECRET",
  "PINTEREST_APP_ID",
  "PINTEREST_APP_SECRET",
  "CHANNEL_TEST_WORKSPACE",
];
let api;
// Two copies would show two versions of the app, so the second one stops here.
for (const url of [config.APP_URL, config.API_URL]) {
  const port = Number(new URL(url).port);
  const free = await new Promise((done) => {
    const probe = createServer();
    probe.once("error", () => done(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => done(true)));
  });
  if (free) continue;
  console.error(
    `Port ${port} is in use, probably by another copy of GrowthPilot. Stop that copy, then start again.`,
  );
  process.exit(1);
}
function launch(args, keys) {
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
  for (const key of [
    "INBOX_TEST_ENABLED",
    "INBOX_TEST_WORKSPACE",
    "INBOX_TEST_KEY",
    "CRM_TEST_SEND",
    "CRM_LOCAL_SIGNING_KEY",
    "CRM_LOCAL_URL",
    "CRM_LOCAL_WORKSPACE",
    "POSTGRES_PASSWORD",
    "APP_PASSWORD",
    "REDIS_PASSWORD",
    "MIGRATION_DATABASE_URL",
    "OPENAI_API_KEY",
    "MARKETING_AI_LIVE",
    "PLANNER_LIVE",
    "AI_DAILY_CENTS",
    "WP_STAGING_ORIGIN",
    "WP_STAGING_WORKSPACE",
    "WP_STAGING_WRITES",
    "WP_STAGING_PUBLISH",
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
    "TOKEN_KEY",
    ...mailKeys,
    ...storageKeys,
    ...billingKeys,
    "BACKUP_KEY",
    "EXPO_ACCESS_TOKEN",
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
            "MARKETING_AI_LIVE",
            "PLANNER_LIVE",
            "AI_DAILY_CENTS",
            "WP_STAGING_ORIGIN",
            "WP_STAGING_WORKSPACE",
            "WP_STAGING_WRITES",
            "WP_STAGING_PUBLISH",
            "INBOX_TEST_ENABLED",
            "INBOX_TEST_WORKSPACE",
            "INBOX_TEST_KEY",
            "SESSION_SECRET",
            "SANDBOX_WEBHOOK_SECRET",
            ...billingKeys,
            "SIGNUP_MODE",
            "SIGNUP_EMAILS",
            "EMAIL_API_USERS",
            "SUPPORT_EMAIL",
            "TRUST_PROXY",
            "APP_SCHEME",
            "APP_MIN_IOS",
            "APP_MIN_ANDROID",
            "APP_STORE_URL",
            "PLAY_STORE_URL",
            "IOS_APP_ID",
            "ANDROID_PACKAGE",
            "ANDROID_CERT_SHA256",
          ]
        : ["WP_STAGING_ORIGIN"]),
      // Both services deliver to the allowlisted test Page.
      "META_TOKEN_KEY",
      "META_TEST_WORKSPACE",
      "META_TEST_PAGE_ID",
      // The worker refreshes read-only Search Console access.
      ...googleKeys,
      "GSC_TOKEN_KEY",
      "GSC_TEST_WORKSPACE",
      "GSC_LIVE",
      "META_LIVE",
      ...channelKeys,
      "PUSH_LIVE",
      "EXPO_ACCESS_TOKEN",
      "TOKEN_KEY",
      ...mailKeys,
      ...storageKeys,
      "APP_URL",
      "API_URL",
      "FOLLOWUP_LIVE",
      "CRM_LIVE",
      "CRM_TEST_SEND",
      "CRM_LOCAL_SIGNING_KEY",
      "CRM_LOCAL_URL",
      "CRM_LOCAL_WORKSPACE",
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
  [
    "API_URL",
    "APP_URL",
    "APP_ENV",
    "META_LIVE",
    "CUSTOMER_MAIL_LIVE",
    ...channelKeys.filter((key) => key.endsWith("_LIVE")),
    "BILLING_LIVE",
    "BILLING_PROVIDER",
    "DEMO_ENABLED",
    "SIGNUP_MODE",
    "SUPPORT_EMAIL",
    "LEGAL_NAME",
    "LEGAL_ADDRESS",
    "LEGAL_REVIEWED",
  ],
);
