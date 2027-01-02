// Times the owner screens on a large fictional workspace, then erases it and
// proves that no row is left behind. Local database only.
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { db, transaction } from "../packages/db";
import { readEconomics } from "../packages/db/economics";
import { portfolioRow } from "../packages/db/client-reports";
import { readGrowth } from "../packages/db/growth-archive";
import { read } from "../packages/db/sales-book";
import { readDesk } from "../packages/db/strategy";
import { readBudget, readQuarter } from "../packages/db/marketing";
import { preset } from "../packages/contracts/journeys";
import { evaluate } from "../packages/db/journeys";
import { day } from "../packages/contracts/planner";
const url = new URL(process.env.MIGRATION_DATABASE_URL!);
assert.equal(process.env.APP_ENV, "local");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.host, new URL(process.env.DATABASE_URL!).host);
const admin = new Client({ connectionString: url.href });
const wid = randomUUID(),
  user = randomUUID(),
  today = new Date().toISOString().slice(0, 10);
const size = {
  customers: 2000,
  sales: 5000,
  entries: 10000,
  costs: 3000,
  requests: 4000,
};
async function leftovers() {
  const { rows } = await admin.query<{ t: string }>(
    "SELECT c.table_name AS t FROM information_schema.columns c JOIN information_schema.tables b USING(table_schema,table_name) WHERE c.table_schema='public' AND c.column_name='workspace_id' AND b.table_type='BASE TABLE'",
  );
  const found: string[] = [];
  for (const { t } of rows)
    if (
      (
        await admin.query(
          `SELECT 1 FROM ${admin.escapeIdentifier(t)} WHERE workspace_id=$1 LIMIT 1`,
          [wid],
        )
      ).rowCount
    )
      found.push(t);
  return { tables: rows.length, found };
}
async function main() {
  await admin.connect();
  try {
    await admin.query(
      'INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") VALUES($1,\'Scale\',$2,true,true)',
      [user, user + "@example.test"],
    );
    await admin.query(
      "WITH o AS (INSERT INTO organizations(payer) VALUES($2) RETURNING id) INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) SELECT $1,'Scale check','America/New_York','en-US',now(),id FROM o",
      [wid, user],
    );
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
      [wid, user],
    );
    await admin.query(
      "INSERT INTO sales_customers(id,workspace_id,segment,name,decision) SELECT gen_random_uuid(),$1,CASE WHEN i%4=0 THEN 'B2B' ELSE 'B2C' END,'Example '||i,CASE WHEN i%4=0 THEN 'Lead' ELSE '' END FROM generate_series(1,$2::int) i",
      [wid, size.customers],
    );
    await admin.query(
      `WITH c AS (SELECT id,segment,row_number() OVER (ORDER BY id) AS n FROM sales_customers WHERE workspace_id=$1)
     INSERT INTO sales_deals(workspace_id,customer,ref,title,value,history)
     SELECT $1,c.id,'S'||i,'Sample',20000,jsonb_build_array(jsonb_build_object('stage',CASE WHEN c.segment='B2B' THEN 'New' ELSE 'Pending' END,'day',(current_date-(i%180)-1)::text,'reason',null),
       jsonb_build_object('stage',CASE WHEN c.segment='B2B' THEN 'Qualified' ELSE 'Ordered' END,'day',(current_date-(i%180)-1)::text,'reason',null))
     FROM generate_series(1,$2::int) i JOIN c ON c.n=1+i%$3::int`,
      [wid, size.sales, size.customers],
    );
    await admin.query(
      "INSERT INTO sales_entries(workspace_id,ref,sale,day,currency,kind,amount) SELECT $1,'P'||i,'S'||(1+i%$3::int),(current_date-(i%180))::text,'USD',CASE WHEN i%25=0 THEN 'refund' ELSE 'payment' END,CASE WHEN i%25=0 THEN 100 ELSE 9000 END FROM generate_series(1,$2::int) i",
      [wid, size.entries, size.sales],
    );
    await admin.query(
      "INSERT INTO ad_costs(workspace_id,ref,day,platform,market,label,currency,amount,impressions,clicks) SELECT $1,'cost-'||i,(current_date-(i%180))::text,'Google Ads',CASE WHEN i%2=0 THEN 'B2B' ELSE 'B2C' END,'Line '||(i%20),'USD',1500,900,20 FROM generate_series(1,$2::int) i",
      [wid, size.costs],
    );
    await admin.query(
      "INSERT INTO conversion_events(workspace_id,source_event_id,type,digest,occurred_at,consent,visitor,simulated) SELECT $1,'scale-'||i,CASE WHEN i%10=0 THEN 'form_success' ELSE 'click' END,md5(i::text),now()-(i%180)*interval '1 day',true,'visitor-'||(i%3000),true FROM generate_series(1,20000) i",
      [wid],
    );
    await admin.query(
      `INSERT INTO quote_requests(workspace_id,state,name,email,service,heard,digest,value,received_at,answered_at,closed_at)
     SELECT $1,CASE i%4 WHEN 0 THEN 'won' WHEN 1 THEN 'lost' WHEN 2 THEN 'answered' ELSE 'new' END,'Example '||i,'lead-'||i||'@example.test','Sample',CASE WHEN i%3=0 THEN 'google' WHEN i%3=1 THEN 'friend' END,md5(i::text),CASE WHEN i%4=0 THEN 20000 END,
       now()-(i%180)*interval '1 day'-interval '2 hours',CASE WHEN i%4<3 THEN now()-(i%180)*interval '1 day'-interval '1 hour' END,CASE WHEN i%4<2 THEN now()-(i%180)*interval '1 day' END
     FROM generate_series(1,$2::int) i`,
      [wid, size.requests],
    );
    await admin.query("ANALYZE");
    const workerStart = performance.now();
    const count = await transaction(user, wid, async (tx) => {
      const seat = await tx.memberships.findFirstOrThrow({
        where: { workspace_id: wid, user_id: user },
      });
      await tx.journeys.createMany({
        data: (["welcome", "reorder", "reactivate"] as const).map(
          (trigger) => ({
            workspace_id: wid,
            actor: user,
            active: true,
            design: { ...preset(trigger, seat.id), days: 365 },
          }),
        ),
      });
      await evaluate(tx, wid, user, Date.now());
      return tx.journey_runs.count({ where: { workspace_id: wid } });
    });
    console.log(
      "Enrolled " +
        count +
        " fictional tasks in " +
        Math.round(performance.now() - workerStart) +
        " ms.",
    );
    assert(count >= size.customers, "Expected multiple retention workflows");
    const jobs = {
      workflows: () =>
        transaction(user, wid, async (tx) => {
          await evaluate(tx, wid, user, Date.now());
          assert.equal(
            await tx.journey_runs.count({ where: { workspace_id: wid } }),
            count,
          );
        }),
      desk: () => transaction(user, wid, (tx) => readDesk(tx, wid, false)),
      budget: () => transaction(user, wid, (tx) => readBudget(tx, wid)),
      quarter: () =>
        transaction(user, wid, (tx) =>
          readQuarter(tx, wid, () => Promise.reject(Error("No test is open"))),
        ),
      portfolio: () => transaction(user, wid, (tx) => portfolioRow(tx, wid)),
      economics: () =>
        transaction(user, wid, (tx) =>
          readEconomics(tx, wid, day(today, -89), today),
        ),
      sales: () => transaction(user, wid, (tx) => read(tx, wid)),
      archive: () => transaction(user, wid, (tx) => readGrowth(tx, wid)),
    };
    const slowest: Record<string, number> = {};
    for (const [name, job] of Object.entries(jobs)) {
      const times: number[] = [];
      for (let i = 0; i < 6; i++) {
        const start = performance.now();
        await job();
        // The first call also opens the connection and prepares statements.
        if (i) times.push(performance.now() - start);
      }
      slowest[name] = Math.round(Math.max(...times));
    }
    console.log(JSON.stringify({ ...size, events: 20000, slowestMs: slowest }));
    for (const [name, ms] of Object.entries(slowest))
      assert(ms < 2000, name + " took " + ms + " ms");
  } finally {
    await admin.query("SELECT erase_rows($1)", [wid]);
    const left = await leftovers();
    await admin.query('DELETE FROM "user" WHERE id=$1', [user]);
    console.log(
      "Erased the scale workspace from " + left.tables + " tenant tables.",
    );
    assert.deepEqual(left.found, []);
    await admin.end();
    await db.$disconnect();
  }
}
main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
