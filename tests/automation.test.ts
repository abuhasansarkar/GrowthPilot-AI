import "dotenv/config";
import { vi } from "vitest";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import httpTest from "supertest";
import { InboxHook } from "../apps/api/inbox-hook";
import { sign } from "../packages/providers/crm";
import type { Prisma } from "@prisma/client";
import type { InboxAction } from "../packages/contracts/inbox";
import { actInbox, desk } from "../packages/db/inbox";
import { scheduleReport } from "../packages/db/reports";
import { crmTask } from "../apps/worker/crm";
import { changeCrm } from "../packages/db/crm";
import { target } from "../packages/providers/crm";
import type { Envelope } from "../packages/contracts/crm";
import { initial } from "../packages/contracts/followups";
import { enroll, token, preference } from "../packages/db/followups";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { claimTasks, processTask } from "../apps/worker/automation";
import { claim, processDelivery } from "../apps/worker/delivery";
import { db, transaction } from "../packages/db";
import { day, type Brief } from "../packages/contracts/planner";
import { compile } from "../packages/providers/planner";
// Stop any preview first. A running worker would claim these rows.
@Module({ controllers: [InboxHook] })
class InboxTestModule {}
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
async function localContact() {
  const event = randomUUID(),
    email = randomUUID() + "@example.test";
  await admin.query(
    "INSERT INTO followup_flows(workspace_id,actor,steps,active) VALUES($1,$2,$3,true) ON CONFLICT (workspace_id) DO UPDATE SET active=true,steps=excluded.steps",
    [workspace, owner, JSON.stringify(initial)],
  );
  await admin.query(
    "INSERT INTO conversion_events(workspace_id,source_event_id,type,digest,occurred_at,consent,simulated) VALUES($1,$2,'form_success','demo',now(),false,true)",
    [workspace, event],
  );
  await transaction(owner, workspace, async (tx) => {
    expect(await enroll(tx, workspace, owner, event, email)).toBe("pending");
    expect(await enroll(tx, workspace, owner, event, email)).toBe("duplicate");
  });
  const row = async () => dbContact(email);
  const contact = await row();
  const claimMail = async () =>
    (await claimTasks(workspace)).find((t) => t.kind === "followup");
  // The dispatcher skips locked jobs. Wait only for the exact expected job.
  const dueMail = () =>
    vi.waitFor(
      async () => {
        const job = await claimMail();
        if (!job) throw Error("Expected a due confirmation or follow-up job");
        expect(job.subject).toBe(contact.id);
        return job;
      },
      { timeout: 2000, interval: 50 },
    );
  const force = async () => {
    await admin.query(
      "UPDATE automation_queue SET next_at=now() WHERE workspace_id=$1 AND kind='followup'",
      [workspace],
    );
    return dueMail();
  };
  return { row, claimMail, dueMail, force };
}
async function dbContact(email: string) {
  return transaction(owner, workspace, (tx) =>
    tx.followup_contacts.findFirstOrThrow({
      where: { email, workspace_id: workspace },
    }),
  );
}
it("captures a separate opt-in, verifies confirmation once and blocks all remaining mail on withdrawal", async () => {
  const { claimMail, dueMail, row, force } = await localContact();
  const contact = await row();
  expect(
    await transaction(client, workspace, (tx) => tx.followup_contacts.count()),
  ).toBe(0);
  expect(
    await transaction(owner, other, (tx) => tx.followup_contacts.count()),
  ).toBe(0);
  const first = await dueMail();
  await Promise.all([processTask(first, mail), processTask(first, mail)]);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.subject).toContain("Confirm");
  const input = {
    id: contact.id,
    workspace,
    action: "confirm" as const,
    token: token(contact, "confirm"),
  };
  await expect(
    preference({ ...input, action: "unsubscribe" }),
  ).rejects.toThrow();
  await preference(input);
  await preference(input);
  expect((await row()).status).toBe("queued");
  await admin.query(
    "UPDATE followup_flows SET active=false WHERE workspace_id=$1",
    [workspace],
  );
  await processTask(await dueMail(), never);
  expect((await row()).status).toBe("queued");
  await admin.query(
    "UPDATE followup_flows SET active=true,steps=$1 WHERE workspace_id=$2",
    [JSON.stringify([{ ...initial[0], subject: "Edited" }]), workspace],
  );
  let acceptedAt = 0;
  await processTask(await force(), async (to, subject, text) => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await mail(to, subject, text);
    acceptedAt = Date.now();
  });
  expect((await row()).due.getTime()).toBeGreaterThanOrEqual(
    acceptedAt + initial[1]!.minutes * 60000,
  );
  expect(sent[1]?.subject).toBe(initial[0]?.subject);
  expect((await row()).sent).toBe(1);
  const delayed = await force();
  await processTask(delayed, never);
  expect(sent).toHaveLength(2);
  const claimed = await force();
  const unsubscribe = {
    ...input,
    action: "unsubscribe" as const,
    token: token(contact, "unsubscribe"),
  };
  await preference(unsubscribe);
  await preference(unsubscribe);
  await processTask(claimed, mail, Date.now() + 86400001);
  expect(sent).toHaveLength(2);
  await expect(preference(input)).rejects.toThrow();
  expect((await row()).status).toBe("unsubscribed");
  expect(await claimMail()).toBeUndefined();
});
it("expires a stale confirmation and never repeats an uncertain send", async () => {
  const one = await localContact();
  await processTask(await one.dueMail(), mail);
  const r = await one.row();
  await processTask(await one.force(), never, Date.now() + 86401000);
  expect((await one.row()).status).toBe("expired");
  await expect(
    preference({
      workspace,
      id: r.id,
      token: token(r, "confirm"),
      action: "confirm",
    }),
  ).rejects.toThrow();
  const two = await localContact();
  await processTask(await two.dueMail(), async () => {
    throw Error("missing receipt");
  });
  expect((await two.row()).status).toBe("uncertain");
  expect(await two.claimMail()).toBeUndefined();
});
it("retries a refused connection at most twice and does not re-send a lost lease", async () => {
  const { row, claimMail, dueMail, force } = await localContact();
  let attempts = 0;
  const refused = async () => {
    attempts++;
    throw Error("refused", { cause: { code: "ECONNREFUSED" } });
  };
  const now = Date.now();
  await processTask(await dueMail(), refused, now + 1000);
  expect((await row()).status).toBe("pending");
  await processTask(await force(), refused, now + 31001);
  await processTask(await force(), refused, now + 91002);
  expect(attempts).toBe(3);
  expect((await row()).status).toBe("failed");
  expect(await claimMail()).toBeUndefined();
  const next = await localContact();
  await admin.query(
    "UPDATE followup_contacts SET status='sending' WHERE id=$1",
    [(await next.row()).id],
  );
  await processTask(await next.dueMail(), mail);
  expect((await next.row()).status).toBe("uncertain");
  expect(sent).toHaveLength(0);
});
async function campaign(start: string, posts = 8) {
  const brief: Brief = {
    command: "Plan drafts",
    goal: "Quote requests",
    audience: "Homeowners",
    source: fact,
    start,
    timezone: "UTC",
    time: "10:00",
    cta: "/quote",
    budget: posts,
    frequency: posts / 4,
    blackouts: "",
    WordPress: 0,
    Facebook: posts,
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
it("skips a full reviewer queue once, rechecks and resumes without consuming draft capacity", async () => {
  const first = await campaign(day(today, -1), 4);
  await rule(first, 20);
  await drain("rule");
  const cid = await campaign(day(today, -1));
  const id = await rule(cid, 20);
  await admin.query("UPDATE rules SET review_limit=1 WHERE id=$1", [id]);
  const ledger = async () =>
    (
      await one(
        "SELECT count(*) AS n FROM usage_ledger WHERE workspace_id=$1",
        [workspace],
      )
    ).n;
  const before = await ledger();
  const task = (await claimTasks(workspace)).find(
    (t) => t.kind === "rule" && t.subject === id,
  );
  expect(task).toBeDefined();
  await Promise.all([processTask(task!, never), processTask(task!, never)]);
  expect(await ledger()).toBe(before);
  expect(await drafts(cid)).toHaveLength(0);
  expect(
    await all("SELECT created,reason FROM rule_runs WHERE rule_id=$1", [id]),
  ).toEqual([{ created: 0, reason: expect.stringMatching(/Reviewer queue/) }]);
  expect(
    await one("SELECT state,next_run>now() AS future FROM rules WHERE id=$1", [
      id,
    ]),
  ).toEqual({ state: "active", future: true });
  expect(
    await one(
      "SELECT action FROM access_events WHERE target=$1 AND action='rule_skipped'",
      [id],
    ),
  ).toBeTruthy();
  await admin.query(
    "UPDATE reviews SET state='approved' WHERE workspace_id=$1 AND reviewer=$2 AND state='in_review'",
    [workspace, seat],
  );
  await again(id);
  await drain("rule");
  expect((await drafts(cid)).length).toBeGreaterThan(0);
});
it("checks campaign corrections and workspace pause independently and ignores unrelated work", async () => {
  const cid = await campaign(day(today, -1));
  const id = await rule(cid, 20);
  await drain("rule");
  await admin.query(
    "UPDATE reviews SET state='changes_requested' WHERE campaign_id=$1",
    [cid],
  );
  await admin.query(
    "UPDATE rules SET wait_for_changes=true,respect_pause=true WHERE id=$1",
    [id],
  );
  await admin.query(
    "INSERT INTO delivery_controls(workspace_id,actor,paused,reason) VALUES($1,$2,true,'Test hold') ON CONFLICT(workspace_id) DO UPDATE SET paused=true",
    [workspace, owner],
  );
  await again(id);
  await drain("rule");
  const reason = async () =>
    (
      await one(
        "SELECT reason FROM rule_runs WHERE rule_id=$1 ORDER BY at DESC LIMIT 1",
        [id],
      )
    ).reason;
  expect(await reason()).toMatch(/Changes requested.*publishing is paused/);
  await admin.query(
    "UPDATE delivery_controls SET paused=false WHERE workspace_id=$1",
    [workspace],
  );
  await again(id);
  await drain("rule");
  expect(await reason()).toMatch(/Changes requested/);
  expect(await reason()).not.toMatch(/publishing/);
  const clean = await campaign(day(today, -1), 4);
  const otherRule = await rule(clean, 20);
  await admin.query(
    "UPDATE rules SET wait_for_changes=true,respect_pause=true WHERE id=$1",
    [otherRule],
  );
  await drain("rule");
  expect((await drafts(clean)).length).toBeGreaterThan(0);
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
it("skips campaign rollover and generation when this month is full", async () => {
  const cid = await campaign(day(today, -28));
  const id = await rule(cid, 1);
  await admin.query(
    "INSERT INTO rule_runs(workspace_id,rule_id,occurrence,month,created) VALUES($1,$2,now()-interval '1 hour',$3,1)",
    [workspace, id, today.slice(0, 7)],
  );
  await drain("rule");
  expect(
    (await one("SELECT campaign_id FROM rules WHERE id=$1", [id])).campaign_id,
  ).toBe(cid);
  expect(
    (
      await one(
        "SELECT count(*)::int AS n FROM studio_versions WHERE campaign_id=$1",
        [cid],
      )
    ).n,
  ).toBe(0);
  expect(
    await one(
      "SELECT created,reason FROM rule_runs WHERE rule_id=$1 ORDER BY occurrence DESC LIMIT 1",
      [id],
    ),
  ).toMatchObject({ created: 0, reason: expect.stringMatching(/Monthly cap/) });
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
  await admin.query(
    'UPDATE "user" SET "createdAt"=now()-make_interval(days=>8),"twoFactorEnabled"=false WHERE id=$1',
    [owner],
  );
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

it("keeps the latest CRM stage, retries the same ID and withdraws without an address even on pause", async () => {
  const { row, dueMail } = await localContact();
  const contact = await row();
  await processTask(await dueMail(), mail);
  await preference({
    workspace,
    id: contact.id,
    action: "confirm",
    token: token(contact, "confirm"),
  });
  const where = { workspace_id: workspace };
  const change = async (stage: "new" | "won") =>
    transaction(owner, workspace, async (tx) => {
      const changed = await tx.followup_contacts.update({
        where: { id: contact.id },
        data: { stage, revision: { increment: 1 } },
      });
      await changeCrm(tx, changed);
    });
  await change("new");
  expect(
    await transaction(owner, workspace, (tx) => tx.crm_events.count()),
  ).toBe(0);
  await transaction(owner, workspace, (tx) =>
    tx.crm_links.create({
      data: {
        ...where,
        actor: owner,
        active: true,
        destination: target(workspace, randomUUID()).id,
      },
    }),
  );
  await change("new");
  expect(
    await transaction(client, workspace, (tx) => tx.crm_events.count()),
  ).toBe(0);
  expect(await transaction(owner, other, (tx) => tx.crm_events.count())).toBe(
    0,
  );
  const next = async () =>
    (await claimTasks(workspace)).find((t) => t.kind === "crm")!;
  const old = await next();
  await change("won");
  const seen: Envelope[] = [];
  const accept = async (e: Envelope) => {
    seen.push(e);
    return "accepted" as const;
  };
  await crmTask(old, accept);
  expect(seen).toHaveLength(0);
  const job = await next();
  await crmTask(job, async (e) => {
    seen.push(e);
    return "temporary";
  });
  expect(seen[0]).toMatchObject({
    type: "contact.upsert",
    stage: "won",
    email: contact.email,
  });
  expect(await next()).toBeUndefined();
  await admin.query(
    "UPDATE automation_queue SET next_at=now() WHERE workspace_id=$1 AND kind='crm'",
    [workspace],
  );
  const retry = await next();
  await Promise.all([crmTask(retry, accept), crmTask(retry, accept)]);
  expect(seen).toHaveLength(2);
  expect(seen[1]).toEqual(seen[0]);
  await transaction(owner, workspace, (tx) =>
    tx.crm_links.update({ where, data: { active: false } }),
  );
  await preference({
    workspace,
    id: contact.id,
    action: "unsubscribe",
    token: token(contact, "unsubscribe"),
  });
  await crmTask(await next(), accept);
  expect(seen[2]).toMatchObject({
    type: "contact.withdraw",
    contactId: contact.id,
  });
  expect(seen[2]).not.toHaveProperty("email");
  expect(await next()).toBeUndefined();
});

it("creates one private weekly report per planned window and cancels on pause", async () => {
  const { row } = await localContact();
  const contact = await row();
  const now = Date.now(),
    clock = "09:00",
    weekday = new Date(now + 86400000).getUTCDay();
  const settings = { active: true, revision: 0, clock, weekday };
  await transaction(owner, workspace, (tx) =>
    scheduleReport(tx, workspace, owner, settings, "UTC", now),
  );
  const where = { workspace_id: workspace };
  const plan = await transaction(owner, workspace, (tx) =>
    tx.report_plans.findUniqueOrThrow({ where }),
  );
  const force = async () => {
    await admin.query(
      "UPDATE automation_queue SET next_at=now() WHERE workspace_id=$1 AND kind='report'",
      [workspace],
    );
    return (await claimTasks(workspace)).find((t) => t.kind === "report")!;
  };
  const list = () =>
    transaction(owner, workspace, (tx) =>
      tx.weekly_reports.findMany({ where }),
    );
  await processTask(await force(), never, now);
  expect(await list()).toHaveLength(0);
  const due = plan.next_at!.getTime(),
    task = await force();
  await Promise.all([
    processTask(task, never, due),
    processTask(task, never, due),
  ]);
  const rows = await list();
  expect(rows).toHaveLength(1);
  expect(rows[0]!.ends_at.getTime()).toBe(due);
  expect(rows[0]!.starts_at.getTime()).toBe(due - 7 * 86400000);
  expect(JSON.stringify(rows)).not.toContain(contact.email);
  expect((rows[0]!.summary as { quotes: number }).quotes).toBeGreaterThan(0);
  expect(
    await transaction(client, workspace, (tx) => tx.weekly_reports.count()),
  ).toBe(0);
  expect(
    await transaction(owner, other, (tx) => tx.weekly_reports.count()),
  ).toBe(0);
  const again = await force();
  await transaction(owner, workspace, (tx) =>
    scheduleReport(
      tx,
      workspace,
      owner,
      { ...settings, active: false },
      "UTC",
      now,
    ),
  );
  await processTask(again, never, due + 7 * 86400000);
  expect(await list()).toHaveLength(1);
});

it("deduplicates inbox events, quarantines sensitive follow-ups and limits editors to assigned drafts", async () => {
  const editor = randomUUID();
  await admin.query(
    'INSERT INTO "user"(id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',
    [editor, "Writer", editor + "@example.test"],
  );
  const writer = (
    await one(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES ($1,$2,'editor') RETURNING id",
      [workspace, editor],
    )
  ).id;
  const membership = async (tx: Prisma.TransactionClient, user_id: string) =>
    tx.memberships.findUniqueOrThrow({
      where: { workspace_id_user_id: { workspace_id: workspace, user_id } },
    });
  const run = (action: InboxAction, user = owner) =>
    transaction(user, workspace, async (tx) =>
      actInbox(tx, await membership(tx, user), action),
    );
  const view = (user = owner) =>
    transaction(user, workspace, async (tx) =>
      desk(tx, await membership(tx, user)),
    );
  const form = {
    action: "receive" as const,
    sender: "Demo",
    event: randomUUID(),
    conversation: randomUUID(),
    channel: "instagram" as const,
    body: "Need an estimate",
  };
  await run({
    action: "settings",
    revision: 0,
    autoAssign: writer,
    suggestions: true,
    replies: [],
  });
  const [a, b] = await Promise.all([run(form), run(form)]);
  expect(a.id).toBe(b.id);
  expect([a, b].filter((x) => x.duplicate)).toHaveLength(1);
  await expect(run({ ...form, body: "Changed" })).rejects.toThrow();
  const first = (await view(editor)).threads[0]!;
  expect(first).toMatchObject({
    assigned: writer,
    topic: "Pricing",
    state: "open",
    draft: "",
  });
  expect(first.messages).toHaveLength(1);
  expect(
    await transaction(owner, other, (tx) => tx.inbox_threads.count()),
  ).toBe(0);
  expect(
    await transaction(client, workspace, (tx) => tx.inbox_messages.count()),
  ).toBe(0);
  const key = { id: a.id, revision: first.revision };
  await run({ ...key, action: "draft", body: "Demo response" }, editor);
  await expect(run({ ...key, action: "simulate" })).rejects.toThrow();
  await expect(
    run({ ...key, revision: 2, action: "simulate" }, editor),
  ).rejects.toThrow();
  await run({ ...form, event: randomUUID(), body: "I want a refund" });
  expect((await view(editor)).threads).toHaveLength(0);
  expect(
    await transaction(editor, workspace, (tx) => tx.inbox_messages.count()),
  ).toBe(0);
  const held = (await view()).threads[0]!;
  expect(held).toMatchObject({
    state: "review",
    assigned: null,
    suggestion: null,
  });
  await expect(
    run({ ...key, revision: held.revision, action: "simulate" }),
  ).rejects.toThrow();
  await run({
    ...key,
    action: "status",
    state: "open",
    revision: held.revision,
  });
  await run({ ...key, action: "simulate", revision: held.revision + 1 });
  const closed = (await view()).threads[0]!;
  expect(closed.state).toBe("resolved");
  expect(closed.messages.filter((m) => m.reply)).toHaveLength(1);
  await run({ ...form, event: randomUUID(), body: "Thanks" });
  expect((await view()).threads[0]).toMatchObject({
    state: "open",
    tone: "positive",
  });
  expect(sent).toHaveLength(0);
});

it("accepts one signed test webhook over HTTP and rejects stale, changed and unscoped deliveries", async () => {
  const key = randomUUID();
  const module = await NestFactory.create(InboxTestModule, {
    rawBody: true,
    logger: false,
  });
  const payload = {
    workspace,
    message: {
      action: "receive",
      event: randomUUID(),
      conversation: randomUUID(),
      channel: "facebook",
      sender: "Local test",
      body: "Can we book a call?",
    },
  };
  const body = JSON.stringify(payload),
    now = Math.floor(Date.now() / 1000);
  const post = (id: string, sent = body, signed = sent, time = now) =>
    httpTest(module.getHttpServer())
      .post("/v1/workspaces/" + id + "/inbox/webhook")
      .set("Content-Type", "application/json")
      .set("x-gp-time", String(time))
      .set("x-gp-signature", sign(signed, String(time), key))
      .send(sent);
  try {
    await module.init();
    vi.stubEnv("INBOX_TEST_KEY", key);
    vi.stubEnv("INBOX_TEST_WORKSPACE", workspace);
    vi.stubEnv("INBOX_TEST_ENABLED", "false");
    expect((await post(workspace)).status).toBe(404);
    vi.stubEnv("INBOX_TEST_ENABLED", "true");
    expect((await post(other)).status).toBe(404);
    expect((await post(workspace, body, body, now - 310)).status).toBe(403);
    expect(
      (
        await post(
          workspace,
          body.replace("book a call", "cancel a call"),
          body,
        )
      ).status,
    ).toBe(403);
    expect(
      (await post(workspace, JSON.stringify({ ...payload, workspace: other })))
        .status,
    ).toBe(403);
    const first = await post(workspace);
    expect(first.status).toBe(201);
    expect(first.body.duplicate).toBe(false);
    expect((await post(workspace)).body).toEqual({
      id: first.body.id,
      duplicate: true,
    });
    expect(
      (await post(workspace, body.replace("book a call", "cancel a call")))
        .status,
    ).toBe(409);
    vi.stubEnv("APP_ENV", "production");
    expect((await post(workspace)).status).toBe(404);
  } finally {
    vi.unstubAllEnvs();
    await module.close();
  }
});
