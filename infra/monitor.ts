import "dotenv/config";
import { Pool } from "pg";
import { Redis } from "ioredis";
import { alerts } from "../packages/providers/release";
async function main() {
  if (process.env.APP_ENV !== "local") throw Error("Local operator only");
  const pg = new Pool({
    connectionString: process.env.MIGRATION_DATABASE_URL,
    connectionTimeoutMillis: 2000,
  });
  const redis = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: 1 });
  redis.on("error", () => {});
  try {
    const {
      rows: [row],
    } = await pg.query(
      "SELECT coalesce(max(extract(epoch from now()-next_attempt)),0)::int AS lag,(SELECT count(*)::int FROM publications WHERE status='uncertain') AS uncertain FROM outbox WHERE state='ready' OR (state='leased' AND lease_until<now())",
    );
    const minute = Math.floor(Date.now() / 60000);
    const recent = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        redis.hgetall("ops:minute:" + (minute - i - 1)),
      ),
    );
    const sum = (key: string) =>
      recent.reduce((count, r) => count + Number(r[key] || 0), 0);
    const issues = alerts(
      sum("requests"),
      sum("errors"),
      sum("auth"),
      row.lag,
      row.uncertain,
    );
    if ((await redis.get("foundation:heartbeat")) !== "ok")
      issues.push("worker_missing");
    const ready = await fetch("http://127.0.0.1:4000/ready", {
      signal: AbortSignal.timeout(3000),
    }).catch(() => null);
    if (!ready?.ok) issues.push("api_unready");
    console.log(
      JSON.stringify({
        requests: sum("requests"),
        errors: sum("errors"),
        authFailures: sum("auth"),
        oldestDueSeconds: Math.max(0, row.lag),
        uncertain: row.uncertain,
        issues,
      }),
    );
    if (issues.length) process.exitCode = 1;
  } finally {
    redis.disconnect();
    await pg.end();
  }
}
main().catch(() => {
  console.error("Monitoring unavailable");
  process.exitCode = 2;
});
