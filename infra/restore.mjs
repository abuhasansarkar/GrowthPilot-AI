import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import assert from "node:assert/strict";
const name = "check_" + randomBytes(10).toString("hex");
const source = new URL(process.env.MIGRATION_DATABASE_URL);
assert(
  process.env.APP_ENV === "local" &&
    ["localhost", "127.0.0.1"].includes(source.hostname) &&
    source.port === "55432" &&
    source.pathname === "/growthpilot",
  "Use the isolated local database",
);
const run = (tool, args, input) =>
  execFileSync(
    "docker",
    ["compose", "exec", "-T", "postgres", tool, "-U", "gp_admin", ...args],
    { input, maxBuffer: 512 * 1024 * 1024, stdio: "pipe" },
  );
async function manifest(client) {
  const tables = await client.query(
    "SELECT tablename,quote_ident(tablename) AS quoted FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
  );
  const result = [];
  for (const { tablename, quoted } of tables.rows) {
    const { rows } = await client.query(
      `SELECT count(*)::text AS n, md5(string_agg(record, E'\\n' ORDER BY record COLLATE "C")) AS contents FROM (SELECT to_jsonb(t)::text AS record FROM public.${quoted} t) records`,
    );
    result.push({ table: tablename, ...rows[0] });
  }
  return result;
}
async function check() {
  const original = new Client({ connectionString: source.href });
  const target = new URL(source);
  target.pathname = "/" + name;
  const restored = new Client({ connectionString: target.href });
  let created = false;
  await original.connect();
  try {
    await original.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const snapshot = (await original.query("SELECT pg_export_snapshot() AS id"))
      .rows[0].id;
    const before = await manifest(original);
    assert(before.length > 0);
    const backup = run("pg_dump", [
      "-Fc",
      "--snapshot=" + snapshot,
      "growthpilot",
    ]);
    await original.query("COMMIT");
    run("createdb", ["-T", "template0", name]);
    created = true;
    run("pg_restore", ["--exit-on-error", "-d", name], backup);
    await restored.connect();
    const after = await manifest(restored);
    assert.deepEqual(after, before);
    console.log(
      "Restored and matched all " +
        before.length +
        " public tables in an isolated local database.",
    );
  } finally {
    await original.end();
    try {
      await restored.end();
    } finally {
      if (created) run("dropdb", [name]);
    }
  }
}
check().catch(() => {
  console.error(
    "Restore verification failed. Check local database access, snapshot compatibility and table contents.",
  );
  process.exitCode = 1;
});
