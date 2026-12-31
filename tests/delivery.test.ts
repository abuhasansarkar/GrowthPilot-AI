import "dotenv/config";
import { finishDemo } from "./finish-demo";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { claim, processDelivery } from "../apps/worker/delivery";
import { db, transaction } from "../packages/db";
import { saveSite } from "../packages/db/wordpress";
import { denied, WpError } from "../packages/providers/wordpress";
import { FacebookError } from "../packages/providers/facebook";
import type { Delivery } from "../packages/contracts/review";
// Stop any preview first. A running worker would claim these rows.
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const user = randomUUID(),
  workspace = randomUUID(),
  site = "https://wordpress-staging.test";
let fact = "",
  reviewer = "";
const one = async (sql: string, values: unknown[] = []) =>
  (await admin.query(sql, values)).rows[0];
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") VALUES($1,'Demo','${user}@example.test',true,true)`,
    [user],
  );
  const org = await one(
    "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
    [user],
  );
  await admin.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Delivery fixture','UTC','en-US',now(),$2)",
    [workspace, org.id],
  );
  reviewer = (
    await one(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner') RETURNING id",
      [workspace, user],
    )
  ).id;
  const run = await one(
    "INSERT INTO crawl_runs(workspace_id,actor,source,status) VALUES($1,$2,'fixture','completed') RETURNING id",
    [workspace, user],
  );
  const page = await one(
    "INSERT INTO pages(workspace_id,run_id,url,depth) VALUES($1,$2,'fixture',0) RETURNING id",
    [workspace, run.id],
  );
  fact = (
    await one(
      "INSERT INTO brand_facts(workspace_id,page_id,field,value,original,state) VALUES($1,$2,'offer','Cleaning','Cleaning','approved') RETURNING id",
      [workspace, page.id],
    )
  ).id;
  await admin.query(
    "INSERT INTO social_connections(workspace_id,actor,simulated,page_id,page_name,secret,scopes,health,expires_at) VALUES($1,$2,true,'demo-0','Harbor','fixture','{}','Healthy',now()+interval '1 day')",
    [workspace, user],
  );
});
beforeEach(async () => {
  await admin.query("DELETE FROM delivery_controls WHERE workspace_id=$1", [
    workspace,
  ]);
  await admin.query("UPDATE outbox SET state='done' WHERE workspace_id=$1", [
    workspace,
  ]);
});
afterAll(async () => {
  await admin.query("UPDATE outbox SET state='done' WHERE workspace_id=$1", [
    workspace,
  ]);
  await finishDemo(admin, workspace);
  await admin.end();
  await db.$disconnect();
});
async function campaign() {
  const { id } = await one(
    "INSERT INTO campaigns(workspace_id,snapshot) VALUES($1,'{}') RETURNING id",
    [workspace],
  );
  await admin.query(
    "INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) VALUES($1,$2,1,1,$3,'{}','fixture')",
    [workspace, id, user],
  );
  return id as string;
}
async function approved(
  cid: string,
  slot: number,
  extra = {},
  delivery?: object,
) {
  const text = (value: string) => [
    { type: "paragraph", content: [{ type: "text", text: value }] },
  ];
  const snapshot = {
    item: {
      channel: "Facebook",
      title: "Item " + slot,
      blocks: { type: "doc", content: text("Ask about access.") },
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
    ...extra,
  };
  return (
    await one(
      "INSERT INTO reviews(workspace_id,campaign_id,revision,slot,reviewer,hash,snapshot,history,state,delivery) VALUES($1,$2,1,$3,$4,'fixture',$5,'[]','approved',$6) RETURNING id",
      [
        workspace,
        cid,
        slot,
        reviewer,
        snapshot,
        delivery ? JSON.stringify(delivery) : null,
      ],
    )
  ).id as string;
}
async function due(review: string, status = "scheduled", ago = "1 second") {
  const { id } = await one(
    "INSERT INTO publications(workspace_id,review_id,actor,status,local,timezone,due_utc) VALUES($1,$2,$3,$4,'2030-01-08T10:00','UTC',now()-$5::interval) RETURNING id",
    [workspace, review, user, status, ago],
  );
  await admin.query(
    "INSERT INTO outbox(publication_id,workspace_id,state,next_attempt) VALUES($1,$2,'ready',now()-interval '1 second')",
    [id, workspace],
  );
  return id as string;
}
const read = (id: string) =>
  one(
    "SELECT p.*,o.state,o.attempts,o.next_attempt,r.delivery,r.history AS log FROM publications p JOIN outbox o ON o.publication_id=p.id JOIN reviews r ON r.id=p.review_id WHERE p.id=$1",
    [id],
  );
const receipt = (): Delivery => ({
  status: "published",
  receipt: {
    page: { id: "demo-0", name: "Harbor", simulated: true },
    remoteId: "sim-" + randomUUID(),
    permalink: null,
    at: new Date().toISOString(),
    kind: "link",
    simulated: true,
  },
});
it("sends each job once with two dispatchers and duplicated jobs", async () => {
  const cid = await campaign(),
    ids: string[] = [];
  for (let slot = 0; slot < 100; slot++)
    ids.push(await due(await approved(cid, slot)));
  const jobs = (
    await Promise.all([claim(workspace, 60), claim(workspace, 60)])
  ).flat();
  expect(new Set(jobs.map((j) => j.publication)).size).toBe(100);
  expect(jobs).toHaveLength(100);
  const started = Date.now();
  let within = 0;
  let sent = 0;
  for (const job of jobs)
    await Promise.all(
      [job, job].map((j) =>
        processDelivery(j, async () => {
          if (Date.now() - started < 60000) within++;
          sent++;
          return receipt();
        }),
      ),
    );
  expect(sent).toBe(100);
  const { ontime } = await one(
    "SELECT count(*)::int AS ontime FROM publications WHERE id=ANY($1::uuid[]) AND status='confirmed' AND updated_at<=due_utc+interval '60 seconds'",
    [ids],
  );
  console.info({ sent, ontime, within, elapsedMs: Date.now() - started });
  expect(ontime).toBeGreaterThanOrEqual(99);
  for (const id of ids)
    expect(await read(id)).toMatchObject({
      status: "confirmed",
      state: "done",
    });
  expect(await claim(workspace)).toEqual([]);
}, 90000);
it("never confirms unsupported delivery evidence or an early job", async () => {
  const cid = await campaign();
  const first = await due(await approved(cid, 0), "scheduled", "-1 hour");
  const early = vi.fn(async () => receipt());
  for (const job of await claim(workspace)) await processDelivery(job, early);
  expect(early).not.toHaveBeenCalled();
  expect(await read(first)).toMatchObject({
    status: "scheduled",
    attempts: 0,
    state: "ready",
  });
  const second = await due(await approved(cid, 1));
  const mismatched = receipt();
  mismatched.receipt!.page.id = "demo-1";
  for (const job of await claim(workspace))
    await processDelivery(job, async () => mismatched);
  expect(await read(second)).toMatchObject({
    status: "uncertain",
    receipt: null,
    delivery: { status: "uncertain" },
  });
});
it("holds a send whose worker stalled, then accepts late evidence", async () => {
  const cid = await campaign();
  const id = await due(await approved(cid, 0)),
    other = await due(await approved(cid, 1));
  const jobs = await claim(workspace);
  const job = jobs.find((j) => j.publication === id)!;
  let sent = 0,
    release = () => {};
  const started = new Promise<void>((ready) => {
    release = ready;
  });
  let answer: (d: Delivery) => void = () => {};
  const running = processDelivery(job, () => {
    sent++;
    release();
    return new Promise((done) => (answer = done));
  });
  await started;
  await admin.query(
    "UPDATE outbox SET lease_until=now()-interval '1 second' WHERE publication_id=$1",
    [id],
  );
  const [again] = await claim(workspace);
  expect(again!.publication).toBe(id);
  await processDelivery(again, async () => {
    sent++;
    return receipt();
  });
  expect(await read(id)).toMatchObject({
    status: "uncertain",
    state: "done",
    delivery: { status: "uncertain" },
  });
  // The rest of the workspace waits for the owner.
  await processDelivery(
    jobs.find((j) => j.publication === other),
    async () => {
      sent++;
      return receipt();
    },
  );
  expect(await read(other)).toMatchObject({
    status: "scheduled",
    state: "ready",
  });
  expect(sent).toBe(1);
  answer(receipt());
  await running;
  expect(await read(id)).toMatchObject({
    status: "confirmed",
    delivery: { status: "published" },
  });
});
it("never sends a cancelled, revoked, late, expired or reassigned item", async () => {
  const cid = await campaign();
  const never = async () => {
    throw Error("Unexpected send");
  };
  const run = async () => {
    for (const job of await claim(workspace)) await processDelivery(job, never);
  };
  const cancelled = await due(await approved(cid, 0));
  const jobs = await claim(workspace);
  await admin.query("UPDATE publications SET status='cancelled' WHERE id=$1", [
    cancelled,
  ]);
  for (const job of jobs) await processDelivery(job, never);
  expect((await read(cancelled)).status).toBe("cancelled");
  const review = await approved(cid, 1);
  const revoked = await due(review);
  await admin.query("UPDATE reviews SET state='revoked' WHERE id=$1", [review]);
  expect(await read(revoked)).toMatchObject({
    status: "blocked",
    state: "done",
  });
  const late = await due(await approved(cid, 2), "scheduled", "7 hours");
  await run();
  expect((await read(late)).reason).toMatch(/six hours/);
  await admin.query(
    "UPDATE social_connections SET expires_at=now()-interval '1 minute' WHERE workspace_id=$1",
    [workspace],
  );
  const expired = await due(await approved(cid, 3));
  await run();
  await admin.query(
    "UPDATE social_connections SET expires_at=now()+interval '1 day' WHERE workspace_id=$1",
    [workspace],
  );
  expect(await read(expired)).toMatchObject({ status: "blocked" });
  expect((await read(expired)).reason).toMatch(/Expired/);
  await admin.query(
    'UPDATE "user" SET "createdAt"=now()-make_interval(days=>8),"twoFactorEnabled"=false WHERE id=$1',
    [user],
  );
  const unowned = await due(await approved(cid, 4));
  await run();
  await admin.query('UPDATE "user" SET "twoFactorEnabled"=true WHERE id=$1', [
    user,
  ]);
  expect((await read(unowned)).reason).toMatch(/Owner access changed/);
});
it("does not send a linked post with an older Studio version's permalink", async () => {
  const cid = await campaign();
  const wp = await approved(
    cid,
    0,
    { facebook: undefined, target: { site } },
    { status: "published", remote: { id: 15, link: site + "/?p=15" } },
  );
  await admin.query(
    "INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) VALUES($1,$2,2,1,$3,'{}','new')",
    [workspace, cid, user],
  );
  const fb = await approved(cid, 1, { article: { slot: 0, title: "Article" } });
  await admin.query("UPDATE reviews SET revision=2 WHERE id=$1", [fb]);
  const id = await due(fb);
  const call = vi.fn(async () => receipt());
  for (const job of await claim(workspace)) await processDelivery(job, call);
  await admin.query(
    "UPDATE reviews SET delivery=jsonb_set(delivery,'{status}',to_jsonb('draft'::text)) WHERE id=$1",
    [wp],
  );
  await admin.query(
    "UPDATE reviews SET delivery=jsonb_set(delivery,'{status}',to_jsonb('published'::text)) WHERE id=$1",
    [wp],
  );
  expect(call).not.toHaveBeenCalled();
  expect((await read(id)).status).toBe("waiting_dependency");
});
it("waits for the article and then sends its confirmed address", async () => {
  const cid = await campaign();
  const wp = await approved(
    cid,
    0,
    { facebook: undefined, target: { site } },
    { status: "draft", remote: { id: 5, link: site + "/?p=5" } },
  );
  const id = await due(
    await approved(cid, 1, { article: { slot: 0, title: "Article" } }),
  );
  let link = "";
  const run = async () => {
    for (const job of await claim(workspace))
      await processDelivery(job, async (ready) => {
        link = ready.kind === "facebook" ? ready.item.cta : "";
        return receipt();
      });
  };
  await run();
  expect(link).toBe("");
  expect(await read(id)).toMatchObject({
    status: "waiting_dependency",
    state: "ready",
    attempts: 0,
  });
  await admin.query(
    "UPDATE reviews SET delivery=jsonb_set(delivery,'{status}','\"published\"') WHERE id=$1",
    [wp],
  );
  expect((await read(id)).status).toBe("scheduled");
  await run();
  expect(link).toBe(site + "/?p=5");
  expect((await read(id)).status).toBe("confirmed");
});
it("retries a rate limit with a delay and stops after five attempts", async () => {
  const id = await due(await approved(await campaign(), 0));
  let sent = 0;
  for (let attempt = 1; attempt <= 5; attempt++) {
    await admin.query(
      "UPDATE outbox SET next_attempt=now()-interval '1 second' WHERE publication_id=$1",
      [id],
    );
    for (const job of await claim(workspace))
      await processDelivery(job, async () => {
        sent++;
        throw new FacebookError("Rate limited", true, 600);
      });
    const row = await read(id);
    if (attempt === 1) {
      expect(row).toMatchObject({ status: "scheduled", state: "ready" });
      expect(row.next_attempt.getTime()).toBeGreaterThan(Date.now() + 590000);
    }
  }
  expect(sent).toBe(5);
  expect(await read(id)).toMatchObject({
    status: "failed",
    state: "dead",
    attempts: 5,
  });
});
it("survives killed worker processes and leaves the cancelled job alone", async () => {
  const start = () => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "apps/worker/main.ts"],
      { stdio: ["ignore", "pipe", "ignore"], env: process.env },
    );
    return child;
  };
  const cid = await campaign();
  const ids: string[] = [];
  for (let slot = 0; slot < 3; slot++)
    ids.push(await due(await approved(cid, slot)));
  await admin.query(
    "UPDATE outbox SET next_attempt=now()+interval '6 seconds' WHERE publication_id=ANY($1::uuid[])",
    [ids],
  );
  await admin.query("UPDATE publications SET status='cancelled' WHERE id=$1", [
    ids[2],
  ]);
  const first = start();
  await new Promise((done) => setTimeout(done, 3000));
  first.kill("SIGKILL");
  const workers = [start(), start()];
  try {
    await expect
      .poll(
        async () =>
          (await Promise.all(ids.map(read))).map((r) => r.status).join(),
        { timeout: 20000, interval: 500 },
      )
      .toBe("confirmed,confirmed,cancelled");
    for (const id of ids.slice(0, 2)) {
      const row = await read(id);
      expect(row.receipt.simulated).toBe(true);
      expect(
        row.log.filter(
          (e: { action: string }) => e.action === "scheduled_send",
        ),
      ).toHaveLength(1);
    }
  } finally {
    for (const w of workers) w.kill();
  }
}, 40000);

it("discards a stale queue message after workspace deletion", async () => {
  const gone = randomUUID();
  await admin.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at) VALUES($1,'Removed fixture','UTC','en-US',now())",
    [gone],
  );
  await admin.query("DELETE FROM workspaces WHERE workspace_id=$1", [gone]);
  let sends = 0;
  await processDelivery(
    { workspace: gone, publication: randomUUID(), token: randomUUID() },
    async () => {
      sends++;
      return receipt();
    },
  );
  expect(sends).toBe(0);
});
it("defers frozen jobs and isolates the canary before dispatch", async () => {
  const id = await due(await approved(await campaign(), 0));
  const before = process.env.OUTBOUND_CANARY;
  let sends = 0;
  try {
    for (const tenant of [randomUUID(), workspace]) {
      process.env.OUTBOUND_CANARY = tenant;
      await admin.query(
        "UPDATE outbox SET next_attempt=now() WHERE publication_id=$1",
        [id],
      );
      const [job] = await claim(workspace);
      await processDelivery(job, async () => {
        sends++;
        return receipt();
      });
      if (tenant !== workspace) {
        expect(sends).toBe(0);
        expect(await read(id)).toMatchObject({ state: "ready", attempts: 0 });
      }
    }
    expect(sends).toBe(1);
  } finally {
    if (before === undefined) delete process.env.OUTBOUND_CANARY;
    else process.env.OUTBOUND_CANARY = before;
  }
});

it("holds an ambiguous provider outage without replaying a send", async () => {
  const id = await due(await approved(await campaign(), 0));
  const [job] = await claim(workspace);
  let calls = 0;
  const outage = async () => {
    calls++;
    throw Error("Provider outage");
  };
  await processDelivery(job, outage);
  await processDelivery(job, outage);
  // Keep the artificial incident out of operator alerts after assertions.
  const outcome = await read(id);
  await admin.query(
    "DELETE FROM outbox WHERE workspace_id=$1 AND publication_id=$2",
    [workspace, id],
  );
  await admin.query(
    "DELETE FROM publications WHERE workspace_id=$1 AND id=$2",
    [workspace, id],
  );
  expect(calls).toBe(1);
  expect(outcome).toMatchObject({ status: "uncertain", state: "done" });
  expect(
    (
      await one("SELECT paused FROM delivery_controls WHERE workspace_id=$1", [
        workspace,
      ])
    ).paused,
  ).toBe(true);
});

it("publishes a scheduled article on the connected website and stops after a revoked login", async () => {
  const own = "https://shop.growthpilot-delivery.com",
    author = { id: 7, name: "Editor" };
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("DEMO_ENABLED", "false");
  vi.stubEnv("LIVE_PUBLISH_ENABLED", "true");
  vi.stubEnv("TOKEN_KEY", randomBytes(32).toString("base64"));
  try {
    await admin.query(
      "INSERT INTO sites(workspace_id,url,locale,challenge,verified_at) VALUES($1,$2,'en-US','x',now())",
      [workspace, own + "/"],
    );
    await transaction(user, workspace, (tx) =>
      saveSite(
        tx,
        workspace,
        user,
        {
          site: own,
          author,
          categories: [],
          tags: [],
          publish: true,
          upload: true,
        },
        { user: "ana", password: "app password" },
      ),
    );
    const cid = await campaign();
    const remote = {
      id: 12,
      link: own + "/?p=12",
      fingerprint: "fixture",
      revision: "before",
      media: 0,
    };
    const article = async (slot: number) =>
      due(
        await approved(
          cid,
          slot,
          {
            facebook: null,
            target: { site: own, author, category: null, tag: null },
          },
          { status: "draft", remote },
        ),
      );
    const sent = await article(0);
    let kind = "";
    for (const job of await claim(workspace))
      await processDelivery(job, async (ready) => {
        kind = ready.kind;
        return {
          status: "published",
          remote: { ...remote, revision: "published" },
        };
      });
    expect(kind).toBe("website");
    expect(await read(sent)).toMatchObject({
      status: "confirmed",
      delivery: { status: "published" },
    });
    const refused = await article(1);
    for (const job of await claim(workspace))
      await processDelivery(job, async () => {
        throw new WpError("paused", denied);
      });
    expect(await read(refused)).toMatchObject({
      status: "blocked",
      delivery: { status: "draft", reason: denied },
    });
    const next = await article(2);
    for (const job of await claim(workspace))
      await processDelivery(job, async () => {
        throw Error("Unexpected send");
      });
    expect(await read(next)).toMatchObject({
      status: "blocked",
      reason: "Reconnect WordPress in Channels.",
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
