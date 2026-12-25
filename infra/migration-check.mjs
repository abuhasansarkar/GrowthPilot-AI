import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const name = "migration_test_" + randomBytes(8).toString("hex");
function run(tool, args, input) {
  return execFileSync(
    "docker",
    ["compose", "exec", "-T", "postgres", tool, "-U", "gp_admin", ...args],
    { input, stdio: ["pipe", "pipe", "pipe"] },
  )
    .toString()
    .trim();
}
const sql = (input) =>
  run("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-Atq", "-d", name], input);
const migrate = (version) =>
  sql(readFileSync("packages/db/migrations/" + version + "/migration.sql"));
run("createdb", [name]);
try {
  migrate("0001_foundation");
  sql(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at) VALUES(gen_random_uuid(),'Existing brand','UTC','en-US',now());",
  );
  migrate("0002_identity");
  assert.equal(
    sql("select name from workspaces where organization_id is null"),
    "Existing brand",
  );
  sql(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES('test','Example','role-check@example.test',true);
INSERT INTO organizations(payer) VALUES ('test');
UPDATE workspaces SET organization_id=(SELECT id FROM organizations);
INSERT INTO memberships(workspace_id,user_id,role) SELECT workspace_id,'test','owner' FROM workspaces;`);
  assert.throws(
    () => sql("DELETE FROM memberships WHERE user_id='test'"),
    (err) => String(err.stderr).includes("must retain an owner"),
  );
  assert.equal(sql("SELECT count(*) FROM memberships WHERE role='owner'"), "1");
  migrate("0003_google_identity");
  migrate("0004_brand_hub");
  migrate("0005_seo");
  migrate("0006_campaigns");
  migrate("0007_studio");
  migrate("0008_reviews");
  migrate("0009_review_guards");
  migrate("0010_social");
  migrate("0011_calendar");
  migrate("0012_agency");
  migrate("0013_insights");
  migrate("0014_billing");
  migrate("0015_billing_access");
  migrate("0016_instagram_demo");
  migrate("0017_linkedin_demo");
  migrate("0018_google_demo");
  migrate("0019_threads_demo");
  migrate("0020_pinterest_demo");
  sql(`INSERT INTO sites(workspace_id,url,locale,challenge) SELECT workspace_id,'https://example.test/','en-US','demo' FROM workspaces;
    INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id)
    SELECT gen_random_uuid(),'Other brand','UTC','en-US',now(),id FROM organizations;`);
  const first = sql(
    "SELECT workspace_id FROM workspaces WHERE name='Existing brand'",
  );
  const second = sql(
    "SELECT workspace_id FROM workspaces WHERE name='Other brand'",
  );
  function asRuntime(actor, workspace) {
    return sql(
      `SET ROLE gp_runtime; SET app.actor='${actor}'; SET app.workspace_id='${workspace}'; SELECT count(*) FROM sites;`,
    );
  }
  sql(
    "INSERT INTO campaigns(workspace_id,snapshot) SELECT workspace_id,'{}' FROM workspaces",
  );
  function campaignCount(actor, workspace) {
    return sql(
      `SET ROLE gp_runtime; SET app.actor='${actor}'; SET app.workspace_id='${workspace}'; SELECT count(*) FROM campaigns;`,
    );
  }
  sql(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES('review','Reviewer','review@example.test',true);
INSERT INTO memberships(workspace_id,user_id,role) VALUES('${first}','review','reviewer');
INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) SELECT workspace_id,id,1,1,'test','{}','fixture' FROM campaigns;
INSERT INTO reviews(workspace_id,campaign_id,revision,slot,reviewer,hash,snapshot,history)
SELECT c.workspace_id,c.id,1,row_number() OVER()::int,m.id,'fixture','{}','[]' FROM campaigns c JOIN memberships m USING(workspace_id);`);
  const visible = (actor) =>
    sql(
      `SET ROLE gp_runtime; SET app.actor='${actor}'; SET app.workspace_id='${first}'; SELECT count(*) FROM reviews`,
    );
  assert.equal(visible("test"), "2");
  assert.equal(visible("review"), "1");
  sql(
    `INSERT INTO social_connections(workspace_id,actor,simulated,page_id,page_name,scopes,health) VALUES ('${first}','test',true,'demo','Demo','{}','Disconnected')`,
  );
  const connectionCount = (actor, w) =>
    sql(
      `SET ROLE gp_runtime; SET app.actor='${actor}'; SET app.workspace_id='${w}'; SELECT count(*) FROM social_connections`,
    );
  assert.equal(connectionCount("review", first), "0");
  assert.equal(connectionCount("test", second), "0");
  assert.equal(connectionCount("test", first), "1");
  assert.equal(campaignCount("review", first), "0");
  sql(`INSERT INTO publications(workspace_id,review_id,actor,status,local,timezone,due_utc) SELECT workspace_id,id,'test','scheduled','2030-01-08T10:00','UTC',now() FROM reviews;
INSERT INTO outbox(publication_id,workspace_id,state,next_attempt) SELECT id,workspace_id,'ready',now() FROM publications;`);
  const count = (table, actor, w, extra = "") =>
    sql(
      `SET ROLE gp_runtime; SET app.actor='${actor}'; SET app.workspace_id='${w}'; ${extra} SELECT count(*) FROM ${table}`,
    );
  sql(`INSERT INTO instagram_demo_accounts(workspace_id,actor,handle,connected) VALUES('${first}','test','studio_demo',true);
 INSERT INTO instagram_demo_posts(workspace_id,review_id,handle,caption,alt,jpeg,approved_hash) SELECT workspace_id,id,'studio_demo','Demo','Alt','fixture','v1' FROM reviews WHERE workspace_id='${first}' LIMIT 1;`);
  for (const table of ["instagram_demo_accounts", "instagram_demo_posts"]) {
    assert.equal(count(table, "test", first), "1");
    assert.equal(count(table, "review", first), "0");
    assert.equal(count(table, "test", second), "0");
    assert.equal(count(table, "nonmember", first), "0");
  }
  sql(`INSERT INTO linkedin_demo_accounts(workspace_id,actor,handle,connected) VALUES('${first}','test','alex_demo',true);
 INSERT INTO linkedin_demo_posts(workspace_id,review_id,handle,caption,alt,jpeg,approved_hash) SELECT workspace_id,id,'alex_demo','Demo','Alt','fixture','v1' FROM reviews WHERE workspace_id='${first}' LIMIT 1;`);
  sql(`INSERT INTO google_demo_accounts(workspace_id,actor,handle,connected) VALUES('${first}','test','harbor_tampa',true);
 INSERT INTO google_demo_posts(workspace_id,review_id,handle,caption,button,url,alt,jpeg,approved_hash) SELECT workspace_id,id,'harbor_tampa','Demo','LEARN_MORE','https://example.test/','Alt','fixture','v1' FROM reviews WHERE workspace_id='${first}' LIMIT 1;`);
  sql(`INSERT INTO threads_demo_accounts(workspace_id,actor,handle,connected) VALUES('${first}','test','harbor_threads',true);
 INSERT INTO threads_demo_posts(workspace_id,review_id,handle,caption,alt,jpeg,approved_hash) SELECT workspace_id,id,'harbor_threads','Demo','Alt','fixture','v1' FROM reviews WHERE workspace_id='${first}' LIMIT 1;`);
  sql(`INSERT INTO pinterest_demo_accounts(workspace_id,actor,handle,connected) VALUES('${first}','test','driveway_ideas',true);
 INSERT INTO pinterest_demo_posts(workspace_id,review_id,handle,title,caption,url,alt,jpeg,approved_hash) SELECT workspace_id,id,'driveway_ideas','Title','Demo','https://example.test/','Alt','fixture','v1' FROM reviews WHERE workspace_id='${first}' LIMIT 1;`);
  for (const table of [
    "linkedin_demo_accounts",
    "linkedin_demo_posts",
    "google_demo_accounts",
    "google_demo_posts",
    "threads_demo_accounts",
    "threads_demo_posts",
    "pinterest_demo_accounts",
    "pinterest_demo_posts",
  ]) {
    assert.equal(count(table, "test", first), "1");
    assert.equal(count(table, "review", first), "0");
    assert.equal(count(table, "test", second), "0");
    assert.equal(count(table, "nonmember", first), "0");
  }
  assert.equal(count("publications", "test", first), "2");
  assert.equal(count("publications", "review", first), "1");
  assert.equal(count("publications", "test", second), "0");
  assert.equal(count("publications", "nonmember", first), "0");
  assert.equal(count("outbox", "nonmember", first), "0");
  sql(`INSERT INTO batches(workspace_id,actor,name) VALUES('${first}','test','Demo');
INSERT INTO rules(workspace_id,actor,campaign_id,reviewer,weekday,time,timezone,monthly_cap,next_run) SELECT '${first}','test',c.id,m.id,1,'09:00','UTC',5,now() FROM campaigns c JOIN memberships m USING(workspace_id) WHERE m.user_id='review';`);
  // Submitting the reviews above notified the assigned reviewer only.
  assert.equal(count("notices", "review", first), "1");
  assert.equal(count("notices", "nonmember", first), "0");
  assert.equal(count("notices", "review", second), "0");
  for (const table of ["rules", "batches", "automation_queue"]) {
    assert.notEqual(count(table, "test", first), "0");
    assert.equal(count(table, "test", second), "0");
    assert.equal(count(table, "nonmember", first), "0");
  }
  assert.equal(count("rules", "review", first), "0");
  assert.notEqual(
    count("automation_queue", "", first, "SET app.dispatcher='on';"),
    "0",
  );
  assert.equal(count("notices", "", first, "SET app.dispatcher='on';"), "0");
  // Reviews from before P10 have no tracked link.
  assert.equal(sql("SELECT count(*) FROM tracking_links"), "0");
  sql(`INSERT INTO event_keys(workspace_id) VALUES('${first}');
INSERT INTO search_connections(workspace_id,actor,simulated,property,status) VALUES('${first}','test',true,'demo','connected');
INSERT INTO conversion_events(workspace_id,source_event_id,type,digest,occurred_at,consent) VALUES('${first}','event-0001','form_success','x',now(),false);`);
  for (const table of [
    "event_keys",
    "search_connections",
    "conversion_events",
  ]) {
    assert.equal(count(table, "test", first), "1");
    assert.equal(count(table, "test", second), "0");
    assert.equal(count(table, "review", first), "0");
    assert.equal(count(table, "nonmember", first), "0");
  }
  assert.throws(
    () =>
      sql(
        `INSERT INTO conversion_events(workspace_id,source_event_id,type,digest,occurred_at,consent) VALUES('${first}','event-0001','click','y',now(),false)`,
      ),
    (err) => String(err.stderr).includes("duplicate key"),
  );
  // The dispatcher sees identifiers only, never scheduled content.
  const dispatcher = "SET app.dispatcher='on';";
  assert.notEqual(count("outbox", "", first, dispatcher), "0");
  assert.equal(count("publications", "", first, dispatcher), "0");
  assert.throws(
    () =>
      sql(
        "INSERT INTO publications(workspace_id,review_id,actor,status,local,timezone,due_utc) SELECT workspace_id,review_id,actor,'scheduled',local,timezone,now() FROM publications",
      ),
    (err) => String(err.stderr).includes("duplicate key"),
  );
  sql("DELETE FROM memberships WHERE user_id='review'");
  assert.equal(visible("review"), "0");
  assert.equal(count("notices", "review", first), "0");
  assert.equal(campaignCount("test", first), "1");
  assert.equal(campaignCount("test", second), "0");
  assert.equal(campaignCount("nonmember", first), "0");
  assert.equal(asRuntime("test", first), "1");
  assert.equal(asRuntime("test", second), "0");
  assert.equal(asRuntime("nonmember", first), "0");
  assert.throws(
    () =>
      sql(
        `INSERT INTO crawl_runs(workspace_id,site_id,actor,source,consent_at,status) SELECT '${second}',id,'test','fixture',now(),'queued' FROM sites`,
      ),
    (err) => String(err.stderr).includes("foreign key constraint"),
  );
  assert.equal(sql("SELECT count(*) FROM memberships WHERE role='owner'"), "1");
  console.log(
    "Prior workspace preserved. Database rejected last owner removal.",
  );
} finally {
  run("dropdb", [name]);
}
