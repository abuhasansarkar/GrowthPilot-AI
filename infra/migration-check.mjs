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
  console.log(
    "Prior workspace preserved. Database rejected last owner removal.",
  );
} finally {
  run("dropdb", [name]);
}
