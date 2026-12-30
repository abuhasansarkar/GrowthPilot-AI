import { Client } from "pg";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const env = parseEnv(readFileSync(".env", "utf8"));
assert.equal(env.APP_ENV, "local");
assert.equal(env.DEMO_ENABLED, "true");
assert.equal(env.LIVE_PUBLISH_ENABLED, "false");
const url = new URL(env.MIGRATION_DATABASE_URL);
assert.equal(url.host, "127.0.0.1:55432");
assert.equal(url.pathname, "/growthpilot");
const db = new Client({ connectionString: url.href });
await db.connect();
const workspace = randomUUID(),
  user = randomUUID();
try {
  await db.query("BEGIN");
  await db.query("SET LOCAL statement_timeout='10s'");
  await db.query(
    'INSERT INTO "user"(id,name,email,"emailVerified") VALUES ($1,\'QA\',$2,true)',
    [user, user + "@example.test"],
  );
  await db.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at) VALUES ($1,'QA scale','Asia/Dhaka','en-US',now())",
    [workspace],
  );
  for (const n of [10, 90]) {
    await db.query(
      "INSERT INTO campaigns(workspace_id,snapshot) SELECT $1,jsonb_build_object('test',i) FROM generate_series(1,$2::int) AS i",
      [workspace, n],
    );
    const count = (
      await db.query(
        "SELECT count(*)::int AS n FROM campaigns WHERE workspace_id=$1",
        [workspace],
      )
    ).rows[0].n;
    assert.equal(count, n === 10 ? 10 : 100);
  }
  await db.query(
    "INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) SELECT $1,id,i,1,$2,jsonb_build_object('synthetic',i),md5(id::text||i::text) FROM campaigns CROSS JOIN generate_series(1,10) AS i WHERE workspace_id=$1",
    [workspace, user],
  );
  await db.query(
    "INSERT INTO metric_daily(workspace_id,property,date,grain,key,key_hash,clicks,impressions,position) SELECT $1,'https://qa.example.test',date '2026-12-01'-(i%180),'page',i::text,md5(i::text),5,100,4 FROM generate_series(1,10000) AS i",
    [workspace],
  );
  await db.query(
    "INSERT INTO conversion_events(workspace_id,source_event_id,type,digest,occurred_at,consent,simulated) SELECT $1,i::text,CASE WHEN i%10=0 THEN 'form_success' ELSE 'click' END,md5(i::text),now()-(i%180)*interval '1 day',false,true FROM generate_series(1,10000) AS i",
    [workspace],
  );
  const times = [];
  for (let i = 0; i < 20; i++) {
    const start = performance.now();
    const result = (
      await db.query(
        "SELECT count(*)::int n,sum(clicks)::float/sum(impressions) ctr,(SELECT count(*)::int FROM studio_versions WHERE workspace_id=$1) versions,(SELECT count(*)::int FROM conversion_events WHERE workspace_id=$1) events,(SELECT count(*)::int FROM conversion_events WHERE workspace_id=$1 AND type='form_success') forms FROM metric_daily WHERE workspace_id=$1",
        [workspace],
      )
    ).rows[0];
    times.push(performance.now() - start);
    assert.deepEqual(result, {
      n: 10000,
      ctr: 0.05,
      versions: 1000,
      events: 10000,
      forms: 1000,
    });
  }
  console.log(
    JSON.stringify({
      campaigns: [10, 100],
      versions: 1000,
      dailyMetricRows: 10000,
      events: 10000,
      forms: 1000,
      days: 180,
      ctr: 0.05,
      queries: 20,
      p95Ms: +times.sort((a, b) => a - b)[18].toFixed(2),
    }),
  );
} finally {
  await db.query("ROLLBACK");
  assert.equal(
    (
      await db.query("SELECT 1 FROM workspaces WHERE workspace_id=$1", [
        workspace,
      ])
    ).rowCount,
    0,
  );
  await db.end();
}
