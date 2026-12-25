import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { claimTasks } from "../apps/worker/automation";
import { open, runInsights } from "../apps/worker/insights";
import { db, transaction } from "../packages/db";
import { asOwner } from "../packages/db/delivery";
import {
  connectionView,
  ingest,
  queueInsights,
  report,
} from "../packages/db/insights";
import type { SiteEvent, Tracking } from "../packages/contracts/insights";
import { day } from "../packages/contracts/planner";
import {
  SearchError,
  searchToday,
  type Source,
} from "../packages/providers/search";
// Stop any preview first. A running worker would claim these rows.
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const owner = randomUUID(),
  viewer = randomUUID(),
  reviewer = randomUUID(),
  workspace = randomUUID(),
  other = randomUUID();
const one = async (sql: string, values: unknown[] = []) =>
  (await admin.query(sql, values)).rows[0];
const property = "https://harbor-wash.test/";
const utm = (code: string): Tracking => ({
  utm_source: "facebook",
  utm_medium: "social",
  utm_campaign: "gp-demo",
  utm_content: code,
});
const params = (code: string) => ({
  source: "facebook",
  medium: "social",
  campaign: "gp-demo",
  content: code,
});
let campaign = "",
  seat = "";
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [[owner, viewer, reviewer]],
  );
  const org = await one(
    "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
    [owner],
  );
  for (const id of [workspace, other])
    await admin.query(
      "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Insights fixture','UTC','en-US',now(),$2)",
      [id, org.id],
    );
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($2,$3,'owner'),($1,$4,'viewer'),($1,$5,'reviewer')",
    [workspace, other, owner, viewer, reviewer],
  );
  seat = (
    await one(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner') RETURNING id",
      [workspace, owner],
    )
  ).id;
  await admin.query("INSERT INTO event_keys(workspace_id) VALUES($1),($2)", [
    workspace,
    other,
  ]);
});
beforeEach(async () => {
  for (const table of [
    "conversion_events",
    "metric_daily",
    "reports",
    "search_connections",
    "automation_queue",
    "tracking_links",
  ])
    await admin.query(`DELETE FROM ${table} WHERE workspace_id=$1`, [
      workspace,
    ]);
  campaign = (
    await one(
      "INSERT INTO campaigns(workspace_id,snapshot) VALUES($1,$2) RETURNING id",
      [workspace, { plan: { service: "Cleaning" }, brief: { start: "2030" } }],
    )
  ).id;
  await admin.query(
    "INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) VALUES($1,$2,1,1,$3,'{}','fixture')",
    [workspace, campaign, owner],
  );
});
afterAll(async () => {
  await admin.query("DELETE FROM automation_queue WHERE workspace_id=$1", [
    workspace,
  ]);
  await admin.end();
  await db.$disconnect();
});
let slot = 0;
async function link(code: string, channel = "Facebook") {
  const { id } = await one(
    "INSERT INTO reviews(workspace_id,campaign_id,revision,slot,reviewer,hash,snapshot,history) VALUES($1,$2,1,$3,$4,'fixture',$5,'[]') RETURNING id",
    [
      workspace,
      campaign,
      slot++,
      seat,
      {
        item: { channel, title: code, cta: "https://harbor-wash.test/quote" },
        tracking: utm(code),
      },
    ],
  );
  const row = await one("SELECT * FROM tracking_links WHERE review_id=$1", [
    id,
  ]);
  return { review: id as string, id: row.id as string };
}
const now = Date.now(),
  hour = 3600000;
const send = (event: Partial<SiteEvent>, w = workspace) =>
  asOwner(w, (tx) =>
    ingest(
      tx,
      w,
      {
        id: randomUUID(),
        at: new Date(now).toISOString(),
        consent: true,
        ...event,
      } as SiteEvent,
      true,
      now,
    ),
  );
const lead = (part: Partial<SiteEvent> = {}) =>
  send({ type: "form_success", ...part });
const click = (code: string, visitor: string, part: Partial<SiteEvent> = {}) =>
  send({ type: "click", visitor, utm: params(code), ...part });
const today = new Date(now).toISOString().slice(0, 10);
const load = (part = {}, from = day(today, -6), to = today) =>
  asOwner(workspace, async (tx) =>
    report(
      tx,
      workspace,
      "owner",
      await connectionView(tx, workspace),
      { from, to, ...part },
      now,
    ),
  );
const back = (days: number, id: string) =>
  admin.query(
    "UPDATE conversion_events SET occurred_at=occurred_at-make_interval(secs=>$2) WHERE source_event_id=$1",
    [id, days * 86400],
  );
it("counts one lead when an event is replayed, even at the same moment", async () => {
  const a = await link("one");
  const visitor = randomUUID(),
    id = randomUUID();
  await click("one", visitor, { at: new Date(now - hour).toISOString() });
  const results = await Promise.all(
    Array.from({ length: 5 }, () => lead({ id, visitor })),
  );
  expect(results.sort()).toEqual([
    "accepted",
    "duplicate",
    "duplicate",
    "duplicate",
    "duplicate",
  ]);
  await expect(lead({ id, visitor, consent: false })).rejects.toThrow(
    /another event/,
  );
  const d = await load();
  expect(d.site.current).toMatchObject({ visits: 1, leads: 1, attributed: 1 });
  expect(d.links.find((l) => l.id === a.id)).toMatchObject({
    visits: 1,
    leads: 1,
  });
  // The same ID in another workspace is a different event.
  expect(await send({ type: "form_success", id, consent: false }, other)).toBe(
    "accepted",
  );
});
it("never guesses a source", async () => {
  await link("two");
  const visitor = randomUUID();
  await lead({ consent: false });
  await lead({ visitor: randomUUID() });
  // Only three of the four parameters match.
  await click("two", visitor, {
    utm: { ...params("two"), campaign: "changed" },
  } as Partial<SiteEvent>);
  await send({ type: "click", visitor });
  await lead({ visitor });
  // Declined visits count as visits but keep no visitor.
  const declined = randomUUID();
  await click("two", declined, { consent: false });
  await lead({ visitor: declined });
  const d = await load();
  expect(d.site.current).toMatchObject({
    visits: 1,
    unknownVisits: 2,
    leads: 4,
    attributed: 0,
    unattributed: [
      { reason: "no_consent", count: 1 },
      { reason: "no_click", count: 3 },
    ],
  });
  expect(
    await one(
      "SELECT count(*)::int AS n FROM conversion_events WHERE workspace_id=$1 AND visitor IS NOT NULL AND NOT consent",
      [workspace],
    ),
  ).toEqual({ n: 0 });
});
it("uses the last visit within seven days and keeps assists apart", async () => {
  const first = await link("three"),
    last = await link("four", "WordPress");
  const visitor = randomUUID(),
    old = randomUUID(),
    ids = [randomUUID(), randomUUID(), randomUUID()];
  await click("three", visitor, { id: ids[0] });
  await click("four", visitor, { id: ids[1] });
  await click("three", old, { id: ids[2] });
  await back(3, ids[0]!);
  await back(1, ids[1]!);
  await back(7.1, ids[2]!);
  await lead({ visitor });
  await lead({ visitor: old });
  const d = await load({}, day(today, -10));
  const row = (id: string) => d.links.find((l) => l.id === id);
  expect(row(last.id)).toMatchObject({ leads: 1, assisted: 0 });
  expect(row(first.id)).toMatchObject({ leads: 0, assisted: 1 });
  expect(d.site.current).toMatchObject({
    leads: 2,
    attributed: 1,
    assisted: 1,
  });
  const filtered = await load({ channel: "WordPress" }, day(today, -10));
  expect(filtered.site.current).toMatchObject({
    visits: 1,
    leads: 1,
    attributed: 1,
  });
  expect(filtered.links).toHaveLength(1);
  expect((await load({ campaign: randomUUID() })).site.current.attributed).toBe(
    0,
  );
});
it("counts the first seven days from the actual publication", async () => {
  const a = await link("five");
  const before = randomUUID();
  await click("five", randomUUID(), { id: before });
  await back(10, before);
  await admin.query(
    `UPDATE reviews SET delivery='{"status":"published"}' WHERE id=$1`,
    [a.review],
  );
  await click("five", randomUUID(), {
    at: new Date(Date.now() + 1000).toISOString(),
  });
  const d = await load({}, day(today, -20));
  const row = d.links.find((l) => l.id === a.id)!;
  expect(row.published).not.toBeNull();
  expect(row.visits).toBe(2);
  expect(row.week).toEqual({ visits: 1, leads: 0, complete: false });
});
async function connect(cursor: string | null, until: string | null) {
  await admin.query(
    "INSERT INTO search_connections(workspace_id,actor,simulated,property,status,cursor,until) VALUES($1,$2,true,$3,'connected',$4,$5)",
    [workspace, owner, property, cursor, until],
  );
  await asOwner(workspace, (tx) => queueInsights(tx, workspace));
}
const work = async (source: (() => Promise<Source>) | undefined, at = now) => {
  const [task] = await claimTasks(workspace, true);
  await runInsights(task!, source ?? open, at);
};
const wake = () =>
  admin.query(
    "UPDATE automation_queue SET next_at=now()-interval '1 second' WHERE workspace_id=$1",
    [workspace],
  );
it("imports bounded weeks, repeats safely and compares equal ranges", async () => {
  const last = day(searchToday(now), -1);
  await connect(day(last, -13), last);
  await work(undefined);
  expect((await load()).search.connection?.importing).toBe(true);
  await work(undefined);
  const count = async () =>
    (
      await one(
        "SELECT count(*)::int AS n FROM metric_daily WHERE workspace_id=$1 AND grain='total'",
        [workspace],
      )
    ).n;
  const days = await count();
  expect(days).toBe(13);
  await wake();
  await work(undefined);
  await wake();
  await work(undefined);
  expect(await count()).toBe(days);
  const d = await load({}, day(last, -5), day(last, -1));
  expect(d.search.current).toMatchObject({
    clicks: 5,
    impressions: 100,
    ctr: 0.05,
  });
  expect(d.search.stale).toBe(false);
  expect(d.before).toEqual({ from: day(last, -10), to: day(last, -6) });
  expect(d.search.previous).toMatchObject({ impressions: 100 });
  // Two days are still missing, so both ranges shrink to five days.
  const open7 = await load({}, day(last, -5), day(last, 1));
  expect(open7.search.range!.to).toBe(day(last, -1));
  expect(open7.search.before).toEqual({
    from: day(last, -12),
    to: day(last, -8),
  });
  const none = await load({}, "2021-01-01", "2021-01-07");
  expect(none.search.current).toBeNull();
});
it("keeps saved data and shows stale when access ends or sync is late", async () => {
  const last = day(searchToday(now), -1);
  await connect(day(last, -6), last);
  await work(undefined);
  const fail = (kind: "limited" | "revoked") => async () => {
    throw new SearchError(kind, "Problem");
  };
  await wake();
  await work(fail("limited"));
  const limited = await load();
  expect(limited.search.connection?.status).toBe("connected");
  expect(limited.search.stale).toBe(false);
  const late = await asOwner(workspace, async (tx) =>
    report(
      tx,
      workspace,
      "owner",
      await connectionView(tx, workspace),
      { from: day(today, -6), to: today },
      now + 49 * hour,
    ),
  );
  expect(late.search.note).toMatch(/Sync is delayed/);
  await wake();
  await work(fail("revoked"));
  const revoked = await load();
  expect(revoked.search).toMatchObject({ stale: true });
  expect(revoked.search.connection?.status).toBe("revoked");
  expect(revoked.search.current!.impressions).toBeGreaterThan(0);
  expect(revoked.next.text).toMatch(/Check the Search/);
});
it("drops an answer that arrives after disconnecting", async () => {
  const last = day(searchToday(now), -1);
  await connect(last, last);
  await work(async () => ({
    days: async () => {
      await admin.query(
        "UPDATE search_connections SET status='disconnected',revision=revision+1 WHERE workspace_id=$1",
        [workspace],
      );
      return [{ key: last, clicks: 1, impressions: 2, position: 1 }];
    },
    rows: async () => [],
  }));
  expect(
    (
      await one(
        "SELECT count(*)::int AS n FROM metric_daily WHERE workspace_id=$1",
        [workspace],
      )
    ).n,
  ).toBe(0);
});
it("saves one weekly summary and forgets old visitors", async () => {
  await link("six");
  const id = randomUUID();
  await click("six", randomUUID(), { id });
  await back(9, id);
  // Move forward so the week that holds the visit is complete.
  const later = now + 5 * 86400000;
  await work(undefined, later);
  await wake();
  await work(undefined, later);
  const rows = (
    await admin.query("SELECT data FROM reports WHERE workspace_id=$1", [
      workspace,
    ])
  ).rows;
  expect(rows.length).toBeLessThanOrEqual(1);
  expect(
    (
      await one(
        "SELECT visitor FROM conversion_events WHERE source_event_id=$1",
        [id],
      )
    ).visitor,
  ).toBeNull();
});
it("summarizes the last complete week", async () => {
  await link("seven");
  const id = randomUUID();
  await click("seven", randomUUID(), { id });
  const monday = (offset: number) => {
    const d = day(today, -((new Date(today).getUTCDay() + 6) % 7));
    return Date.parse(day(d, offset) + "T12:00Z");
  };
  await admin.query(
    "UPDATE conversion_events SET occurred_at=$2 WHERE source_event_id=$1",
    [id, new Date(monday(1))],
  );
  // Ten days after this Monday is past the three-day wait.
  await work(undefined, monday(10));
  const { data } = await one("SELECT data FROM reports WHERE workspace_id=$1", [
    workspace,
  ]);
  expect(data).toMatchObject({
    from: new Date(monday(0)).toISOString().slice(0, 10),
    visits: 1,
    leads: 0,
    clicks: null,
  });
});
it("does not report zero leads for a week before measurement began", async () => {
  await lead({ consent: false });
  const from = day(today, -((new Date(today).getUTCDay() + 6) % 7) - 14);
  await admin.query(
    "INSERT INTO search_connections(workspace_id,actor,simulated,property,status,last_date) VALUES($1,$2,true,$3,'disconnected',$4)",
    [workspace, owner, property, day(from, 6)],
  );
  await admin.query(
    "INSERT INTO metric_daily(workspace_id,property,date,grain,key,key_hash,clicks,impressions,position) VALUES($1,$2,$3,'total','','x',1,20,3)",
    [workspace, property, from],
  );
  await work(undefined, Date.parse(day(from, 10) + "T12:00Z"));
  const { data } = await one("SELECT data FROM reports WHERE workspace_id=$1", [
    workspace,
  ]);
  expect(data).toMatchObject({ from, clicks: 1, leads: null, visits: null });
  expect((await load()).site.since).not.toBeNull();
});
it("limits report rows by role and workspace", async () => {
  await link("eight");
  await lead({ consent: false });
  const last = day(searchToday(now), -1);
  await connect(last, last);
  const seen = (user: string, w = workspace) =>
    transaction(user, w, async (tx) => [
      await tx.conversion_events.count(),
      await tx.tracking_links.count(),
      await tx.search_connections.count(),
      await tx.event_keys.count(),
    ]);
  expect(await seen(owner)).toEqual([1, 1, 1, 1]);
  expect(await seen(viewer)).toEqual([1, 1, 0, 0]);
  expect(await seen(reviewer)).toEqual([0, 0, 0, 0]);
  expect(await seen(randomUUID())).toEqual([0, 0, 0, 0]);
  await expect(
    transaction(viewer, workspace, (tx) =>
      tx.conversion_events.updateMany({ data: { visitor: "x" } }),
    ),
  ).resolves.toEqual({ count: 0 });
});
