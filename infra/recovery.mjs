import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { parse } from "dotenv";
import assert from "node:assert/strict";
const env = parse(readFileSync(".env"));
assert.equal(env.APP_ENV, "local");
const name = "drill_" + randomBytes(8).toString("hex");
const db = new URL(env.DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.port, "55432");
assert.equal(db.username, "gp_runtime");
db.pathname = "/" + name;
const candidate = "dist/apps/api/main.js";
const previous = ".local/p11-3f4de1f/apps/api/main.js";
assert.ok(
  existsSync(previous) && existsSync(candidate),
  "Build and retain both API versions before drilling",
);
const run = (tool, args, input) =>
  execFileSync(
    "docker",
    ["compose", "exec", "-T", "postgres", tool, "-U", "gp_admin", ...args],
    { input, maxBuffer: 512 * 1024 * 1024 },
  );
const sql = (statement) =>
  run("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-Atq", "-d", name], statement)
    .toString()
    .trim();
const expected = readdirSync("packages/db/migrations")
  .filter((n) => /^\d{4}_/.test(n))
  .sort();
function compatible() {
  const applied = sql(
    "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name",
  ).split("\n");
  assert.deepEqual(applied, expected, "Migration mismatch");
}
const state = () =>
  sql(
    "SELECT md5(string_agg(row_to_json(t)::text,'' ORDER BY id)) FROM reviews t; SELECT md5(string_agg(row_to_json(t)::text,'' ORDER BY publication_id)) FROM outbox t; SELECT md5(string_agg(row_to_json(t)::text,'' ORDER BY id)) FROM publications t;",
  );
async function exercise(entry, invalid = false, stale = false) {
  const API_URL = "http://127.0.0.1:4101";
  const child = spawn(process.execPath, [entry], {
    stdio: "ignore",
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      APP_ENV: "local",
      APP_URL: "http://127.0.0.1:3000",
      API_URL,
      SESSION_SECRET: invalid ? "" : randomBytes(32).toString("hex"),
      DEMO_ENABLED: "true",
      OUTBOUND_PAUSED: "true",
      DATABASE_URL: db.href,
      REDIS_URL: "redis://127.0.0.1:1",
    },
  });
  try {
    for (let i = 0; i < 100; i++) {
      await wait(200);
      if (child.exitCode !== null) {
        assert.ok(
          invalid && child.exitCode !== 0,
          "Unexpected startup failure",
        );
        return;
      }
      if (
        !(await fetch(API_URL + "/health", {
          signal: AbortSignal.timeout(1000),
        })
          .then((r) => r.ok)
          .catch(() => false))
      )
        continue;
      assert.ok(!invalid);
      const ready = await fetch(API_URL + "/ready").then((r) => r.json());
      assert.equal(ready.database, !stale);
      assert.equal(ready.worker, false);
      if (stale) return;
      const results = [];
      for (const slug of ["harbor", "north"]) {
        const response = await fetch(API_URL + "/v1/demo/" + slug);
        assert.ok(response.ok);
        results.push(await response.json());
      }
      assert.notEqual(results[0].name, results[1].name);
      return results;
    }
    throw Error("Startup timeout");
  } finally {
    if (child.exitCode === null) {
      const done = once(child, "exit");
      child.kill();
      await done;
    }
  }
}
const started = Date.now();
run("createdb", [name]);
try {
  const backup = run("pg_dump", ["-Fc", "growthpilot"]);
  run("pg_restore", ["--exit-on-error", "-d", name], backup);
  const restoreMs = Date.now() - started;
  compatible();
  const before = state();
  assert.equal(before.split("\n").length, 3, "Run campaign fixtures first");
  const good = await exercise(previous);
  const current = await exercise(candidate);
  assert.deepEqual(current, good);
  await exercise(candidate, true);
  const rollback = await exercise(previous);
  assert.deepEqual(rollback, good);
  sql(
    "ALTER TABLE subscriptions RENAME COLUMN sequence TO stale_sequence; UPDATE _prisma_migrations SET finished_at=NULL WHERE migration_name='0015_billing_access'",
  );
  assert.throws(compatible, /Migration mismatch/);
  await exercise(candidate, false, true);

  assert.equal(state(), before);
  console.log(
    JSON.stringify({
      restoreMs,
      drillMs: Date.now() - started,
      worker: false,
      staleBlocked: true,
      failedBootRejected: true,
      rollbackReads: true,
      queueAndApprovalsUnchanged: true,
    }),
  );
} finally {
  run("dropdb", [name]);
}
