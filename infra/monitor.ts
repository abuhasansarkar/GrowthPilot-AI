import "dotenv/config";
import { errorSummary } from "../packages/providers/ops-metrics";
import { statfsSync, statSync } from "node:fs";
import { Pool } from "pg";
import { Redis } from "ioredis";
import { alerts, notifyChanges } from "../packages/providers/release";
import { assertReady } from "../packages/providers/environment";
import { sendMail } from "../packages/providers/mail";
const env = process.env;
const watch = process.argv.includes("--watch");
assertReady("monitor");
const pg = new Pool({
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 2000,
  max: 2,
});
pg.on("error", () => {});
const redis = new Redis(env.REDIS_URL!, { maxRetriesPerRequest: 1 });
redis.on("error", () => {});
const age = (file: string) => {
  const found = statSync(file, { throwIfNoEntry: false });
  return found ? (Date.now() - found.mtimeMs) / 60000 : Infinity;
};
// The backups are on the same disk as the database.
const free = (folder: string) => {
  try {
    const { bavail, blocks } = statfsSync(folder);
    return blocks ? bavail / blocks : 1;
  } catch {
    return 1;
  }
};
async function check() {
  const issues: string[] = [];
  const row = await pg
    .query<{ lag: number; uncertain: number }>("SELECT * FROM ops_snapshot()")
    .then((r) => r.rows[0]!)
    .catch(() => {
      issues.push("database_down");
      return { lag: 0, uncertain: 0 };
    });
  const tasks = await pg
    .query<{ late: number }>("SELECT automation_lag() AS late")
    .then((r) => r.rows[0]!.late)
    .catch(() => 0);
  const space = free(env.BACKUP_DIR || ".");
  const minute = Math.floor(Date.now() / 60000);
  const recent = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      redis.hgetall("ops:minute:" + (minute - i - 1)),
    ),
  ).catch(() => {
    issues.push("redis_down");
    return [];
  });
  const sum = (key: string) =>
    recent.reduce((count, r) => count + Number(r[key] || 0), 0);
  issues.push(
    ...alerts(
      sum("requests"),
      sum("errors"),
      sum("auth"),
      row.lag,
      row.uncertain,
      tasks,
      space,
    ),
  );
  const beat = await redis.get("foundation:heartbeat").catch(() => null);
  if (beat !== "ok") issues.push("worker_missing");
  const ready = await fetch(env.API_URL + "/ready", {
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
  if (!ready?.ok) issues.push("api_unready");
  // The backup job touches these files after each success.
  if (env.BACKUP_DIR && env.BACKUP_KEY) {
    const limit = 2 * Number(env.BACKUP_MINUTES || 60) + 15;
    if (age(env.BACKUP_DIR + "/last-success") > limit)
      issues.push("backup_late");
    if (env.OFFSITE_BUCKET && age(env.BACKUP_DIR + "/last-offsite") > limit)
      issues.push("offsite_backup_late");
  }
  console.log(
    JSON.stringify({
      requests: sum("requests"),
      errors: sum("errors"),
      errorsByArea: errorSummary(sum),
      authFailures: sum("auth"),
      oldestDueSeconds: Math.max(0, row.lag),
      uncertain: row.uncertain,
      oldestTaskSeconds: tasks,
      diskFreePercent: Math.round(space * 100),
      issues,
    }),
  );
  return issues;
}
function destinations() {
  const routes: ((subject: string, text: string) => Promise<unknown>)[] = [];
  const { ALERT_EMAIL, ALERT_WEBHOOK_URL } = env;
  if (ALERT_EMAIL)
    routes.push((subject, text) => sendMail(ALERT_EMAIL, subject, text));
  if (ALERT_WEBHOOK_URL)
    routes.push(async (subject, text) => {
      const r = await fetch(ALERT_WEBHOOK_URL, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: subject + "\n" + text }),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) throw Error("Webhook refused");
    });
  return routes.map((send) => ({ send, seen: new Map<string, number>() }));
}
async function main() {
  if (!watch) {
    const issues = await check();
    if (issues.length) process.exitCode = 1;
    redis.disconnect();
    await pg.end();
    return;
  }
  const routes = destinations();
  const pace = Number(env.MONITOR_SECONDS || 60) * 1000;
  // Give the other services time to start before the first alert.
  for (;;) {
    await new Promise((done) => setTimeout(done, pace));
    const issues = await check();
    const result = await Promise.allSettled(
      routes.map(({ seen, send }) =>
        notifyChanges(seen, issues, Date.now(), send),
      ),
    );
    if (result.some((r) => r.status === "rejected"))
      console.error(JSON.stringify({ event: "alert_not_delivered" }));
  }
}
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => process.exit(0));
main().catch(() => {
  console.error("Monitoring unavailable");
  process.exit(2);
});
