import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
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
  migrate("0021_workspace_tools");
  migrate("0022_production");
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
INSERT INTO studio_assets(workspace_id,campaign_id,author,rights,image) SELECT workspace_id,id,'test',true,'old picture' FROM campaigns WHERE workspace_id='${first}';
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
  sql(
    `INSERT INTO ideas(workspace_id,author,title) VALUES('${first}','test','Spring');`,
  );
  assert.equal(count("ideas", "test", first), "1");
  for (const [actor, w] of [
    ["review", first],
    ["test", second],
    ["nonmember", first],
  ])
    assert.equal(count("ideas", actor, w), "0");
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
  // Upgrade an existing tenant after exercising legacy data and scheduled rules.
  const pending = readdirSync("packages/db/migrations", { withFileTypes: true })
    .filter(
      (d) =>
        d.isDirectory() && /^\d{4}_/.test(d.name) && d.name > "0022_production",
    )
    .map((d) => d.name)
    .sort();
  for (const version of pending) migrate(version);
  // Every owner of today has had the trial, and the app cannot take that back.
  assert.equal(
    sql(
      "SELECT count(*) FROM memberships m WHERE role='owner' AND NOT EXISTS(SELECT FROM trials t WHERE t.user_id=m.user_id)",
    ),
    "0",
  );
  const trials = (actor, query) =>
    sql(
      `SET ROLE gp_runtime;SELECT set_config('app.actor','${actor}',false);${query}`,
    )
      .split(/\r?\n/)
      .at(-1);
  assert.equal(trials("test", "SELECT count(*) FROM trials"), "1");
  assert.equal(trials("nonmember", "SELECT count(*) FROM trials"), "0");
  assert.notEqual(trials("test", "SELECT count(*) FROM owned_plans()"), "0");
  assert.equal(trials("nonmember", "SELECT count(*) FROM owned_plans()"), "0");
  for (const query of [
    "DELETE FROM trials",
    "UPDATE trials SET started_at=now()",
  ])
    assert.throws(
      () => trials("test", query),
      (err) => String(err.stderr).includes("permission denied"),
    );
  // Trials that run already are looked at, and a changed plan at once.
  assert.equal(
    sql(
      "SELECT count(*) FROM memberships m WHERE m.role='owner' AND NOT EXISTS(SELECT FROM automation_queue q WHERE q.workspace_id=m.workspace_id AND q.kind='plan')",
    ),
    "0",
  );
  assert.equal(
    sql(
      "SELECT count(*) FROM rules WHERE review_limit IS NULL AND NOT wait_for_changes AND NOT respect_pause",
    ),
    "1",
  );
  sql(`INSERT INTO followup_flows(workspace_id,actor,steps) VALUES('${first}','test','[]');
  INSERT INTO followup_contacts(workspace_id,source_event_id,email,actor,version,steps) VALUES('${first}','event-0001','demo@example.test','test',1,'[]');
  INSERT INTO crm_links(workspace_id,actor,destination) VALUES('${first}','test','local');
  INSERT INTO crm_events(workspace_id,kind,version) VALUES('${first}','test',1);
  INSERT INTO report_plans(workspace_id,actor,weekday,clock,timezone) VALUES('${first}','test',1,'09:00','UTC');
  INSERT INTO weekly_reports(workspace_id,starts_at,ends_at,timezone,summary) VALUES('${first}',now()-interval '7 days',now(),'UTC','{}');
  INSERT INTO inbox_settings(workspace_id) VALUES('${first}');
  INSERT INTO inbox_threads(workspace_id,channel,external_id,sender,tone,topic) VALUES('${first}','email',gen_random_uuid(),'Example','neutral','support');
  INSERT INTO inbox_messages(workspace_id,thread_id,event_id,body) SELECT workspace_id,id,gen_random_uuid(),'Example' FROM inbox_threads;
  INSERT INTO sales_customers(id,workspace_id,segment,name,decision) VALUES(gen_random_uuid(),'${first}','B2C','Example','');
  INSERT INTO sales_deals(workspace_id,customer,ref,title,value,history) SELECT workspace_id,id,'ORDER','Sample',100,'[{}]' FROM sales_customers;
  INSERT INTO sales_entries(workspace_id,ref,sale,day,currency,kind,amount) VALUES('${first}','EVENT','ORDER','2026-01-01','USD','payment',100);
  INSERT INTO journeys(workspace_id,actor,design) VALUES('${first}','test','{}');
  INSERT INTO journey_runs(workspace_id,flow,sale,customer,trigger,task,assignee,state,note,due) SELECT workspace_id,id,gen_random_uuid(),gen_random_uuid(),'lead','Test',gen_random_uuid(),'waiting','Test',now() FROM journeys;
  INSERT INTO monthly_outcomes(workspace_id,month,segment,figures) VALUES('${first}','2026-01','B2B','{}');
  INSERT INTO client_pilots(workspace_id,data) VALUES('${first}','{}');
  INSERT INTO audiences(id,workspace_id,market,profile) VALUES(gen_random_uuid(),'${first}','B2B','{}');
  INSERT INTO goals(id,workspace_id,market,metric,starts,horizon,target) VALUES(gen_random_uuid(),'${first}','B2B','net','2026-01-01',30,100);
  INSERT INTO experiments(id,workspace_id,design) VALUES(gen_random_uuid(),'${first}','{}');
  INSERT INTO decisions(workspace_id,key,actor,advice,state) VALUES('${first}','example','test','{}','accepted');
  INSERT INTO briefing_plans(workspace_id,actor,weekday,clock) VALUES('${first}','test',1,'09:00');
  INSERT INTO briefings(workspace_id,day,content) VALUES('${first}','2026-01-05','{}');
  INSERT INTO positions(workspace_id,content) VALUES('${first}','{}');
  INSERT INTO budget_plans(workspace_id,month,content) VALUES('${first}','2026-01','{}');
  INSERT INTO quarter_reviews(workspace_id,quarter,content) VALUES('${first}','2026-Q1','{}');
  INSERT INTO office_tasks(id,workspace_id,title,assignee,due) VALUES(gen_random_uuid(),'${first}','Example',gen_random_uuid(),'2026-01-05');
  INSERT INTO ad_costs(workspace_id,ref,day,platform,market,label,currency,amount) VALUES('${first}','COST','2026-01-05','google','B2B','Example','USD',100);
  INSERT INTO ad_previews(id,workspace_id,draft) VALUES(gen_random_uuid(),'${first}','{}');
  INSERT INTO report_brands(workspace_id,name,accent) VALUES('${first}','Example','#0b6b57');
  INSERT INTO client_reports(workspace_id,content) VALUES('${first}','{}');
  INSERT INTO report_shares(workspace_id,report,digest,expires_at) SELECT workspace_id,id,repeat('a',64),now()+interval '7 days' FROM client_reports;
  INSERT INTO channel_connections(workspace_id,network,actor,secret,health,renew_at) VALUES('${first}','threads','test','sealed','Healthy',now()-interval '1 minute');
  INSERT INTO quote_forms(workspace_id,key,setup) VALUES('${first}',repeat('k',22),'{}');
  INSERT INTO quote_requests(workspace_id,state,name,email,service,digest) VALUES('${first}','new','Example','demo@example.test','Example','d');
  INSERT INTO quote_photos(request,workspace_id,image) SELECT id,workspace_id,'x' FROM quote_requests;
  INSERT INTO review_setup(workspace_id,link,message) VALUES('${first}','https://g.page/r/x/review','{link}');
  INSERT INTO review_asks(workspace_id,customer,state) SELECT workspace_id,id,'asked' FROM sales_customers;
  INSERT INTO google_replies(workspace_id,actor,review,body,simulated) VALUES('${first}','test','demo/x/reviews/1','Thanks',true);
  INSERT INTO client_report_plans(workspace_id,actor,weekday,clock,timezone) VALUES('${first}','test',1,'09:00','UTC');
  INSERT INTO client_report_people(workspace_id,email) VALUES('${first}','client@example.test');
  INSERT INTO news_setup(workspace_id,name,reply,address) VALUES('${first}','Example','me@example.test','1 Example St');
  INSERT INTO news_consents(workspace_id,customer,digest,how,agreed_at) SELECT workspace_id,id,repeat('a',64),'person',now() FROM sales_customers;
  INSERT INTO news_stops(workspace_id,digest) VALUES('${first}',repeat('b',64));
  INSERT INTO news_letters(id,workspace_id,actor,content) VALUES(gen_random_uuid(),'${first}','test','{}');
  INSERT INTO news_sends(workspace_id,letter,customer) SELECT l.workspace_id,l.id,c.id FROM news_letters l JOIN sales_customers c USING(workspace_id);`);
  const privateTables = [
    "followup_flows",
    "followup_contacts",
    "crm_links",
    "crm_events",
    "report_plans",
    "weekly_reports",
    "inbox_settings",
    "inbox_threads",
    "inbox_messages",
    "client_pilots",
    "monthly_outcomes",
    "sales_customers",
    "sales_deals",
    "sales_entries",
    "journeys",
    "journey_runs",
    "audiences",
    "goals",
    "experiments",
    "decisions",
    "briefing_plans",
    "briefings",
    "positions",
    "budget_plans",
    "quarter_reviews",
    "office_tasks",
    "ad_costs",
    "ad_previews",
    "report_brands",
    "client_reports",
    "report_shares",
    "channel_connections",
    "quote_forms",
    "quote_requests",
    "quote_photos",
    "review_setup",
    "review_asks",
    "google_replies",
    "client_report_plans",
    "client_report_people",
    "news_setup",
    "news_consents",
    "news_stops",
    "news_letters",
    "news_sends",
  ];
  // Every stop link has a value of its own that nobody can guess.
  assert.equal(
    sql(
      "SELECT count(DISTINCT stop_token) FROM (SELECT stop_token FROM news_consents UNION ALL SELECT stop_token FROM client_report_people) t WHERE length(stop_token)=64",
    ),
    "2",
  );
  for (const [actor, workspace, expected] of [
    ["test", first, 1],
    ["test", second, 0],
    ["review", first, 0],
    ["nonmember", first, 0],
  ]) {
    const counts = sql(
      `SET ROLE gp_runtime;SET app.actor='${actor}';SET app.workspace_id='${workspace}';` +
        privateTables.map((t) => "SELECT count(*) FROM " + t + ";").join("\n"),
    );
    assert.deepEqual(
      counts.split(/\r?\n/),
      privateTables.map(() => String(expected)),
      actor + " visibility",
    );
  }
  // A published report is the only strategy record a reviewer may read, and an
  // editor reads and completes only the tasks assigned to them.
  sql("UPDATE client_reports SET state='published'");
  assert.equal(count("client_reports", "review", first), "1");
  assert.equal(count("client_reports", "nonmember", first), "0");
  assert.equal(count("client_reports", "review", second), "0");
  sql(`UPDATE memberships SET role='editor' WHERE user_id='review';
  UPDATE office_tasks SET assignee=(SELECT id FROM memberships WHERE user_id='review' AND workspace_id='${first}');`);
  assert.equal(count("office_tasks", "review", first), "1");
  for (const table of ["goals", "decisions", "ad_costs", "report_shares"])
    assert.equal(count(table, "review", first), "0", table);
  sql(`UPDATE journeys SET active=true,design=jsonb_build_object('assignee',(SELECT id FROM memberships WHERE user_id='review' AND workspace_id='${first}'));
 UPDATE journey_runs SET assignee=(SELECT id FROM memberships WHERE user_id='review' AND workspace_id='${first}');`);
  sql("UPDATE memberships SET role='reviewer' WHERE user_id='review'");
  assert.equal(sql("SELECT count(*) FROM journeys WHERE active"), "0");
  assert.equal(
    sql("SELECT count(*) FROM journey_runs WHERE state='cancelled'"),
    "1",
  );
  assert.equal(count("office_tasks", "review", first), "0");
  console.log(
    "Upgraded through",
    pending.at(-1),
    "and checked",
    privateTables.length,
    "tenant tables.",
  );
  // People see their own phones only. One address belongs to one session.
  sql(`INSERT INTO "session"(id,"expiresAt",token,"updatedAt","userId") VALUES('s1',now()+interval '1 day','t1',now(),'test'),('s2',now()+interval '1 day','t2',now(),'review');
  INSERT INTO app_devices(session_id,user_id,name,platform,version) VALUES('s1','test','Phone','ios','1.0.0'),('s2','review','Phone','android','1.0.0');`);
  assert.equal(count("app_devices", "test", first), "1");
  assert.equal(count("app_devices", "review", first), "1");
  assert.equal(count("app_devices", "nonmember", first), "0");
  assert.equal(
    count("app_devices", "", first, "SET app.dispatcher='on';"),
    "0",
  );
  const claim = (actor, session) =>
    sql(
      `SET ROLE gp_runtime;SET app.actor='${actor}';SELECT claim_push('${session}','ExponentPushToken[example]');`,
    )
      .split(/\r?\n/)
      .at(-1);
  const reachable = (actor) =>
    sql(`SET ROLE gp_runtime;SELECT has_phone('${actor}')`)
      .split(/\r?\n/)
      .at(-1);
  assert.equal(claim("review", "s1"), "f");
  assert.equal(claim("review", "s2"), "t");
  assert.equal(reachable("review"), "t");
  assert.equal(claim("test", "s1"), "t");
  assert.equal(reachable("review"), "f");
  assert.equal(reachable("test"), "t");
  // A message to a phone is planned only for somebody who has one.
  sql(
    `DELETE FROM automation_queue WHERE kind IN ('notify','push');SELECT notify_members('${first}',ARRAY['test','review'],'approved','Example',NULL)`,
  );
  assert.equal(
    sql(
      "SELECT string_agg(kind||':'||subject,',' ORDER BY kind,subject) FROM automation_queue WHERE kind IN ('notify','push')",
    ),
    "notify:review,notify:test,push:test",
  );
  sql("DELETE FROM \"session\" WHERE id='s1'");
  assert.equal(count("app_devices", "test", first), "0");
  assert.equal(reachable("test"), "f");
  console.log("Phones stay private and leave together with their session.");
  // A picture from before the bucket stays readable. New ones need a planned name.
  assert.equal(
    sql(
      "SELECT convert_from(image,'UTF8')||coalesce(object_key,'') FROM studio_assets",
    ),
    "old picture",
  );
  const key = "media/" + first + "/" + first,
    digest = "a".repeat(64);
  const runtime = (statement, w = first) =>
    sql(
      `SET ROLE gp_runtime; SET app.actor='test'; SET app.workspace_id='${w}'; ${statement}`,
    );
  const store = `INSERT INTO studio_assets(workspace_id,campaign_id,author,rights,object_key,digest) SELECT workspace_id,id,'test',true,'${key}','${digest}' FROM campaigns WHERE workspace_id='${first}'`;
  const refused = (statement, reason, w) =>
    assert.throws(
      () => runtime(statement, w),
      (err) => String(err.stderr).includes(reason),
    );
  refused(store, "Unknown media name");
  refused(`SELECT plan_media('${key}')`, "Wrong media name", second);
  runtime(`SELECT plan_media('${key}')`);
  runtime(store);
  assert.equal(sql("SELECT count(*) FROM media_removals"), "0");
  refused("SELECT * FROM media_removals", "permission denied");
  refused("SELECT use_media()", "permission denied");
  sql("DELETE FROM studio_assets WHERE object_key IS NOT NULL");
  assert.equal(runtime("SELECT media_due()").split(/\r?\n/).at(-1), key);
  runtime(`SELECT media_removed(ARRAY['${key}'])`);
  assert.equal(sql("SELECT count(*) FROM media_removals"), "0");
  console.log("Pictures keep their place and removed files are remembered.");
  // The worker learns which connection to renew, but cannot read it.
  assert.equal(
    sql("SET ROLE gp_runtime;SELECT network FROM channel_renewals()")
      .split(/\r?\n/)
      .at(-1),
    "threads",
  );
  assert.equal(count("channel_connections", "", first), "0");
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
