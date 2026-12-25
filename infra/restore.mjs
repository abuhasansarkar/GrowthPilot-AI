import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const name = "check_" + randomBytes(6).toString("hex");
const run = (tool, args, input) =>
  execFileSync(
    "docker",
    ["compose", "exec", "-T", "postgres", tool, "-U", "gp_admin", ...args],
    { input, maxBuffer: 1024 * 1024 * 512 },
  );
const rows = (db) =>
  run("psql", [
    "-d",
    db,
    "-Atc",
    "SELECT * FROM workspaces ORDER BY workspace_id; SELECT * FROM sites ORDER BY id; SELECT * FROM campaigns ORDER BY id; SELECT * FROM pinterest_demo_accounts ORDER BY workspace_id; SELECT workspace_id,review_id,media_id,approved_hash,handle,title,caption,url,alt,md5(jpeg),created_at FROM pinterest_demo_posts ORDER BY review_id; SELECT * FROM threads_demo_accounts ORDER BY workspace_id; SELECT workspace_id,review_id,media_id,approved_hash,handle,caption,alt,md5(jpeg),created_at FROM threads_demo_posts ORDER BY review_id; SELECT * FROM google_demo_accounts ORDER BY workspace_id; SELECT workspace_id,review_id,media_id,approved_hash,handle,caption,button,url,alt,md5(jpeg),created_at FROM google_demo_posts ORDER BY review_id; SELECT * FROM linkedin_demo_accounts ORDER BY workspace_id; SELECT workspace_id,review_id,media_id,approved_hash,handle,caption,alt,md5(jpeg),created_at FROM linkedin_demo_posts ORDER BY review_id; SELECT * FROM instagram_demo_accounts ORDER BY workspace_id; SELECT workspace_id,review_id,media_id,approved_hash,handle,caption,alt,md5(jpeg),created_at FROM instagram_demo_posts ORDER BY review_id; SELECT * FROM subscriptions ORDER BY workspace_id; SELECT * FROM billing_events ORDER BY event_id; SELECT * FROM usage_ledger ORDER BY id; SELECT * FROM reviews ORDER BY id; SELECT * FROM social_connections ORDER BY id; SELECT * FROM publications ORDER BY id; SELECT * FROM outbox ORDER BY publication_id; SELECT * FROM delivery_controls ORDER BY workspace_id; SELECT * FROM notices ORDER BY id; SELECT * FROM notification_preferences ORDER BY workspace_id,user_id; SELECT * FROM workspace_settings ORDER BY workspace_id; SELECT * FROM batches ORDER BY id; SELECT * FROM batch_items ORDER BY batch_id,review_id; SELECT * FROM rules ORDER BY id; SELECT * FROM rule_runs ORDER BY rule_id,occurrence; SELECT * FROM automation_queue ORDER BY id; SELECT * FROM tracking_links ORDER BY id; SELECT * FROM event_keys ORDER BY workspace_id; SELECT * FROM conversion_events ORDER BY id; SELECT * FROM search_connections ORDER BY workspace_id; SELECT * FROM metric_daily ORDER BY workspace_id,property,grain,date,key_hash; SELECT * FROM reports ORDER BY workspace_id,week; SELECT * FROM studio_versions ORDER BY campaign_id,revision; SELECT id,md5(image) FROM studio_assets ORDER BY id; SELECT * FROM crawl_runs ORDER BY id; SELECT * FROM pages ORDER BY id; SELECT * FROM brand_facts ORDER BY id; SELECT * FROM brand_versions ORDER BY id",
  ]);
run("createdb", [name]);
try {
  const backup = run("pg_dump", ["-Fc", "growthpilot"]);
  run("pg_restore", ["--exit-on-error", "-d", name], backup);
  assert.deepEqual(rows(name), rows("growthpilot"));
  console.log("Restored workspace, source, fact and version rows match");
} finally {
  run("dropdb", [name]);
}
