import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { claimTasks, processTask } from "../apps/worker/automation";
import { claim, processDelivery } from "../apps/worker/delivery";
import { db, transaction } from "../packages/db";
import { day, type Brief } from "../packages/contracts/planner";
import { compile } from "../packages/providers/planner";
// Stop any preview first. A running worker would claim these rows.
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const owner = randomUUID(),
  client = randomUUID(),
  workspace = randomUUID(),
  other = randomUUID();
let seat = "",
  fact = "";
const one = async (sql: string, values: unknown[] = []) =>
  (await admin.query(sql, values)).rows[0];
const all = async (sql: string, values: unknown[] = []) =>
  (await admin.query(sql, values)).rows;
type Mail = { to: string; subject: string; text: string };
const sent: Mail[] = [];
const mail = async (to: string, subject: string, text: string) => {
  sent.push({ to, subject, text });
};
const never = async () => {
  throw Error("Unexpected send");
};
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") VALUES
     ($1,'Owner','${owner}@example.test',true,true),($2,'Client','${client}@example.test',true,false)`,
    [owner, client],
  );
  const org = await one(
    "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
    [owner],
  );
  for (const [id, name] of [
    [workspace, "Automation fixture"],
    [other, "Other client"],
  ])
    await admin.query(
      "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id,cta) VALUES($1,$2,'UTC','en-US',now(),$3,'/quote')",
      [id, name, org.id],
    );
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$3,'owner'),($2,$3,'owner')",
    [workspace, other, owner],
  );
  seat = (
    await one(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'reviewer') RETURNING id",
      [workspace, client],
    )
  ).id;
  const site = await one(
    "INSERT INTO sites(workspace_id,url,locale,challenge,verified_at) VALUES($1,'https://harbor-wash.test/','en-US','demo',now()) RETURNING id",
    [workspace],
  );
  const run = await one(
    "INSERT INTO crawl_runs(workspace_id,site_id,actor,source,consent_at,status) VALUES($1,$2,$3,'fixture',now(),'completed') RETURNING id",
    [workspace, site.id, owner],
  );
  await admin.query(
    "INSERT INTO pages(workspace_id,run_id,url,depth) VALUES($1,$2,'https://harbor-wash.test/quote',1)",
    [workspace, run.id],
  );
  const page = await one(
    "INSERT INTO pages(workspace_id,run_id,url,depth) VALUES($1,$2,'https://harbor-wash.test/driveways',1) RETURNING id",
    [workspace, run.id],
  );
  fact = (
    await one(
      "INSERT INTO brand_facts(workspace_id,page_id,field,value,original,state) VALUES($1,$2,'offer','Driveway cleaning','Driveway cleaning','approved') RETURNING id",
      [workspace, page.id],
    )
  ).id;
  await admin.query(
    "INSERT INTO social_connections(workspace_id,actor,simulated,page_id,page_name,secret,scopes,health,expires_at) VALUES($1,$2,true,'demo-0','Harbor','fixture','{}','Healthy',now()+interval '1 day')",
    [workspace, owner],
  );
});
beforeEach(async () => {
  sent.length = 0;
  // Each scenario generates its own eight-item pack on a fresh trial.
  await admin.query("DELETE FROM usage_ledger WHERE workspace_id=$1", [
    workspace,
  ]);
  await admin.query("DELETE FROM automation_queue WHERE workspace_id=$1", [
    workspace,
  ]);
  await admin.query("DELETE FROM notices WHERE workspace_id=$1", [workspace]);
});
afterAll(async () => {
  await admin.query("DELETE FROM automation_queue WHERE workspace_id=$1", [
    workspace,
  ]);
  await admin.query("UPDATE outbox SET state='done' WHERE workspace_id=$1", [
    workspace,
  ]);
  await admin.end();
  await db.$disconnect();
});
const drain = async (kind?: string, now = Date.now()) => {
  const tasks = await claimTasks(workspace);
  for (const task of tasks)
    if (!kind || task.kind === kind) await processTask(task, mail, now);
  return tasks;
};
async function campaign(start: string) {
  const brief: Brief = {
    command: "Plan drafts",
    goal: "Quote requests",
    audience: "Homeowners",
    source: fact,
    start,
    timezone: "UTC",
    time: "10:00",
    cta: "/quote",
    budget: 8,
    frequency: 2,
    blackouts: "",
    WordPress: 0,
    Facebook: 8,
    Instagram: 0,
  };
  const plan = compile(
    brief,
    [
      {
        id: fact,
        value: "Driveway cleaning",
        revision: 1,
        url: "https://harbor-wash.test/driveways",
        audit: [],
      },
    ],
    ["/quote"],
  );
  return (
    await one(
      "INSERT INTO campaigns(workspace_id,snapshot) VALUES($1,$2) RETURNING id",
      [workspace, { brief, plan, cancelled: false, trace: {} }],
    )
  ).id as string;
}
async function rule(cid: string, cap: number, reviewer = seat) {
  const { id } = await one(
    "INSERT INTO rules(workspace_id,actor,campaign_id,reviewer,weekday,time,timezone,monthly_cap,next_run) VALUES($1,$2,$3,$4,1,'09:00','UTC',$5,now()-interval '1 second') RETURNING id",
    [workspace, owner, cid, reviewer, cap],
  );
  await admin.query(
    "INSERT INTO automation_queue(workspace_id,kind,subject) VALUES($1,'rule',$2)",
    [workspace, id],
  );
  return id as string;
}
const today = new Date().toISOString().slice(0, 10);
const drafts = (cid: string) =>
  all("SELECT * FROM reviews WHERE campaign_id=$1 ORDER BY slot", [cid]);
async function again(id: string) {
  await admin.query(
    "UPDATE rules SET next_run=now()-interval '1 second' WHERE id=$1",
    [id],
  );
  await admin.query(
    "UPDATE automation_queue SET next_at=now() WHERE subject=$1",
    [id],
  );
}
it("creates weekly drafts once, for review only", async () => {
  const cid = await campaign(day(today, -1));
  const id = await rule(cid, 20);
  const [task] = await claimTasks(workspace);
  expect(await claimTasks(workspace)).toEqual([]);
  await Promise.all([processTask(task!, mail), processTask(task!, mail)]);
  const rows = await drafts(cid);
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((r) => r.state === "in_review")).toBe(true);
  expect(rows.every((r) => r.reviewer === seat && !r.delivery)).toBe(true);
  expect(rows[0].snapshot.facebook.name).toBe("Harbor");
  const { count } = await one(
    "SELECT count(*)::int FROM publications WHERE workspace_id=$1",
    [workspace],
  );
  expect(count).toBe(0);
  expect(
    await one("SELECT created FROM rule_runs WHERE rule_id=$1", [id]),
  ).toEqual({ created: rows.length });
  expect(
    await all(
      "SELECT DISTINCT user_id,kind FROM notices WHERE workspace_id=$1",
      [workspace],
    ),
  ).toEqual([{ user_id: client, kind: "review_requested" }]);
  // Running again in the same week adds nothing.
  await again(id);
  await drain("rule");
  expect(await drafts(cid)).toHaveLength(rows.length);
});
it("stops at the monthly cap and tells the owner", async () => {
  const cid = await campaign(day(today, -1));
  const id = await rule(cid, 1);
  await drain("rule");
  expect(await drafts(cid)).toHaveLength(1);
  await again(id);
  await drain("rule");
  expect(await drafts(cid)).toHaveLength(1);
  expect(
    (
      await all(
        "SELECT title FROM notices WHERE user_id=$1 AND kind='automation'",
        [owner],
      )
    )[0].title,
  ).toMatch(/Monthly cap/);
});
it("continues after the last planned week", async () => {
  const cid = await campaign(day(today, -27));
  const id = await rule(cid, 20);
  await drain("rule");
  const { campaign_id } = await one(
    "SELECT campaign_id FROM rules WHERE id=$1",
    [id],
  );
  expect(campaign_id).not.toBe(cid);
  const next = await one("SELECT snapshot FROM campaigns WHERE id=$1", [
    campaign_id,
  ]);
  expect(next.snapshot.brief.start).toBe(day(today, 1));
  expect((await drafts(campaign_id)).length).toBeGreaterThan(0);
});
it("creates nothing when paused, revoked or unsafe, and keeps drafts", async () => {
  const cid = await campaign(day(today, -1));
  const id = await rule(cid, 20);
  for (const state of ["paused", "revoked"]) {
    await admin.query("UPDATE rules SET state=$2 WHERE id=$1", [id, state]);
    await admin.query(
      "INSERT INTO automation_queue(workspace_id,kind,subject) VALUES($1,'rule',$2) ON CONFLICT DO NOTHING",
      [workspace, id],
    );
    await drain("rule");
    expect(await drafts(cid)).toHaveLength(0);
  }
  await admin.query('UPDATE "user" SET "twoFactorEnabled"=false WHERE id=$1', [
    owner,
  ]);
  const unsafe = await rule(cid, 20);
  await drain("rule");
  await admin.query('UPDATE "user" SET "twoFactorEnabled"=true WHERE id=$1', [
    owner,
  ]);
  const gone = await rule(cid, 20, randomUUID());
  await drain("rule");
  for (const [rid, reason] of [
    [unsafe, /Owner access changed/],
    [gone, /reviewer no longer has access/],
  ] as const) {
    const row = await one("SELECT state,reason FROM rules WHERE id=$1", [rid]);
    expect(row.state).toBe("paused");
    expect(row.reason).toMatch(reason);
  }
  expect(await drafts(cid)).toHaveLength(0);
});
it("schedules only an approved, unchanged batch item and holds it while paused", async () => {
  const cid = await campaign(day(today, 30));
  await admin.query(
    "INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) VALUES($1,$2,1,1,$3,'{}','fixture')",
    [workspace, cid, owner],
  );
  const batch = (
    await one(
      "INSERT INTO batches(workspace_id,actor,name) VALUES($1,$2,'January') RETURNING id",
      [workspace, owner],
    )
  ).id;
  const item = async (slot: number, hash: string) => {
    const { id } = await one(
      "INSERT INTO reviews(workspace_id,campaign_id,revision,slot,reviewer,hash,snapshot,history) VALUES($1,$2,1,$3,$4,'fixture',$5,$6) RETURNING id",
      [
        workspace,
        cid,
        slot,
        seat,
        {
          item: {
            channel: "Facebook",
            title: "Item " + slot,
            date: day(today, 40 + slot),
            blocks: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Ask about access." }],
                },
              ],
            },
            claimSourceMap: { service: fact },
            sourceVersion: 1,
            assetIds: [],
            cta: "https://harbor-wash.test/quote",
            graphic: null,
          },
          target: null,
          facebook: { id: "demo-0", name: "Harbor", simulated: true },
          time: "10:00",
          timezone: "UTC",
        },
        JSON.stringify([{ actor: owner, action: "submitted" }]),
      ],
    );
    await admin.query(
      "INSERT INTO batch_items(batch_id,workspace_id,review_id,hash) VALUES($1,$2,$3,$4)",
      [batch, workspace, id, hash],
    );
    return id as string;
  };
  const exact = await item(0, "fixture"),
    changed = await item(1, "older");
  const publication = (id: string) =>
    one("SELECT * FROM publications WHERE review_id=$1", [id]);
  // Authorizing alone schedules nothing.
  await admin.query(
    "INSERT INTO automation_queue(workspace_id,kind,subject) VALUES($1,'batch',$2)",
    [workspace, exact],
  );
  await drain("batch");
  expect(await publication(exact)).toBeUndefined();
  await admin.query(
    "UPDATE reviews SET state='approved' WHERE campaign_id=$1",
    [cid],
  );
  await drain("batch");
  expect((await publication(exact)).status).toBe("scheduled");
  expect(await publication(changed)).toBeUndefined();
  expect(
    (await one("SELECT reason FROM batch_items WHERE review_id=$1", [changed]))
      .reason,
  ).toMatch(/differs/);
  const { id } = await publication(exact);
  const makeDue = () =>
    admin.query(
      "WITH p AS (UPDATE publications SET due_utc=now()-interval '1 second' WHERE id=$1 RETURNING id) UPDATE outbox SET next_attempt=now()-interval '1 second' FROM p WHERE publication_id=p.id",
      [id],
    );
  await admin.query("UPDATE batches SET state='paused' WHERE id=$1", [batch]);
  await makeDue();
  for (const job of await claim(workspace)) await processDelivery(job, never);
  expect((await publication(exact)).status).toBe("scheduled");
  // A removed reviewer blocks the approved item even after resuming.
  await admin.query("UPDATE batches SET state='active' WHERE id=$1", [batch]);
  await admin.query("UPDATE memberships SET role='viewer' WHERE id=$1", [seat]);
  await makeDue();
  for (const job of await claim(workspace)) await processDelivery(job, never);
  await admin.query("UPDATE memberships SET role='reviewer' WHERE id=$1", [
    seat,
  ]);
  expect((await publication(exact)).status).toBe("blocked");
});
it("groups mail, respects quiet hours and stops after removal", async () => {
  const notice = (user: string) =>
    transaction(owner, workspace, async (tx) => {
      await tx.$executeRaw`SELECT notify_members(${workspace}::uuid,ARRAY[${user}],'comment','A title',NULL)`;
    });
  const wall = (h: number) =>
    String((new Date().getUTCHours() + h + 24) % 24).padStart(2, "0") + ":00";
  const prefer = (mode: string, from: string, to: string) =>
    admin.query(
      "INSERT INTO notification_preferences(workspace_id,user_id,mode,digest,quiet_start,quiet_end,timezone) VALUES($1,$2,$3,'09:00',$4,$5,'UTC') ON CONFLICT(workspace_id,user_id) DO UPDATE SET mode=$3,quiet_start=$4,quiet_end=$5",
      [workspace, client, mode, from, to],
    );
  const queued = () =>
    one("SELECT next_at FROM automation_queue WHERE workspace_id=$1", [
      workspace,
    ]);
  await prefer("instant", wall(-1), wall(2));
  await notice(client);
  await notice(client);
  await drain();
  expect(sent).toHaveLength(0);
  expect((await queued()).next_at.getTime()).toBeGreaterThan(Date.now());
  await prefer("instant", wall(3), wall(4));
  await admin.query(
    "UPDATE automation_queue SET next_at=now() WHERE workspace_id=$1",
    [workspace],
  );
  // A failed send is retried later with the same notices.
  const [task] = await claimTasks(workspace);
  await processTask(task!, never);
  expect((await queued()).next_at.getTime()).toBeGreaterThan(Date.now());
  await admin.query(
    "UPDATE automation_queue SET next_at=now() WHERE workspace_id=$1",
    [workspace],
  );
  await drain();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    to: client + "@example.test",
    subject: "2 updates from Automation fixture",
  });
  expect(sent[0]!.text).toContain("/workspace/portal/" + workspace);
  expect(sent[0]!.text).not.toMatch(/token|invite/i);
  await notice(client);
  await admin.query("DELETE FROM memberships WHERE id=$1", [seat]);
  await drain();
  expect(sent).toHaveLength(1);
  const visible = await transaction(client, workspace, (tx) =>
    tx.notices.count(),
  );
  expect(visible).toBe(0);
});
