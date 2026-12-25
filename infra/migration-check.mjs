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
