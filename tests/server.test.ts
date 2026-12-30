import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { pool, maySignUp, visitor } from "../apps/api/identity";
import { db, transaction } from "../packages/db";
import { change, view } from "../packages/db/billing";
import {
  dropSite,
  ownSites,
  saveSite,
  siteState,
  siteTarget,
  siteCms,
} from "../packages/db/wordpress";
import { readGrant, saveGrant } from "../packages/db/channels";
import type { Grant } from "../packages/providers/channels";
import { sendMail } from "../packages/providers/mail";
import type { Catalog, Target } from "../packages/contracts/review";
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const inbox = "http://127.0.0.1:58025/api/v1/";
const site = "https://shop.growthpilot-fixture.com";
const catalog: Catalog = {
  site,
  author: { id: 7, name: "Editor" },
  categories: [],
  tags: [],
  publish: true,
  upload: true,
};
const target: Target = {
  site,
  author: catalog.author,
  category: null,
  tag: null,
};
const one = async (sql: string, values: unknown[] = []) =>
  (await admin.query(sql, values)).rows[0];
async function person() {
  const id = randomUUID();
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") VALUES($1,'Demo',$2,true,true)`,
    [id, id + "@example.test"],
  );
  return id;
}
async function company(owner: string) {
  const org = await one(
    "INSERT INTO organizations(payer) VALUES($1) ON CONFLICT(payer) DO UPDATE SET payer=excluded.payer RETURNING id",
    [owner],
  );
  const w = randomUUID();
  await admin.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Server fixture','UTC','en-US',now(),$2)",
    [w, org.id],
  );
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
    [w, owner],
  );
  return w;
}
function live() {
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("DEMO_ENABLED", "false");
  vi.stubEnv("LIVE_PUBLISH_ENABLED", "true");
}
beforeAll(() => {
  expect(process.env.APP_ENV).toBe("local");
});
afterEach(() => {
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await admin.end();
  await pool.end();
  await db.$disconnect();
});
it("keeps an encrypted WordPress login that only its owner can read", async () => {
  vi.stubEnv("TOKEN_KEY", randomBytes(32).toString("base64"));
  live();
  const owner = await person(),
    editor = await person(),
    w = await company(owner),
    other = await company(editor);
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'editor')",
    [w, editor],
  );
  await admin.query(
    "INSERT INTO sites(workspace_id,url,locale,challenge,verified_at) VALUES($1,$2,'en-US','x',now()),($3,'https://other.growthpilot-fixture.com/','en-US','x',NULL)",
    [w, site + "/shop", other],
  );
  const as = <T>(
    who: string,
    where: string,
    fn: Parameters<typeof transaction<T>>[2],
  ) => transaction(who, where, fn);
  expect(await as(owner, w, (tx) => ownSites(tx, w))).toEqual([site]);
  expect(await as(editor, other, (tx) => ownSites(tx, other))).toEqual([]);
  await as(owner, w, (tx) =>
    saveSite(tx, w, owner, catalog, { user: "ana", password: "app pass word" }),
  );
  const raw = await one(
    "SELECT secret FROM wordpress_connections WHERE workspace_id=$1",
    [w],
  );
  expect(raw.secret).not.toContain("app pass");
  expect(await as(owner, w, (tx) => siteTarget(tx, w))).toEqual(target);
  // Neither an editor nor another workspace can see the row.
  for (const [who, where] of [
    [editor, w],
    [editor, other],
  ] as const)
    expect(await as(who, where, (tx) => tx.wordpress_connections.count())).toBe(
      0,
    );
  const cms = await as(owner, w, (tx) => siteCms(tx, w, owner, target));
  expect(cms.deliver).toBeTypeOf("function");
  const refuse = (t: Target, text: RegExp) =>
    expect(as(owner, w, (tx) => siteCms(tx, w, owner, t))).rejects.toThrow(
      text,
    );
  await refuse({ ...target, site: "https://other.com" }, /differs/);
  await refuse({ ...target, platform: "ghost" }, /differs/);
  vi.stubEnv("LIVE_PUBLISH_ENABLED", "false");
  await refuse(target, /turned off/);
  vi.stubEnv("LIVE_PUBLISH_ENABLED", "true");
  await admin.query("UPDATE sites SET verified_at=NULL WHERE workspace_id=$1", [
    w,
  ]);
  await refuse(target, /Verify the website/);
  await as(owner, w, (tx) => dropSite(tx, w, "Disconnected"));
  expect(await as(owner, w, (tx) => siteState(tx, w))).toMatchObject({
    health: "Disconnected",
    catalog: null,
  });
  expect(
    (
      await one(
        "SELECT secret FROM wordpress_connections WHERE workspace_id=$1",
        [w],
      )
    ).secret,
  ).toBeNull();
  await refuse(target, /Reconnect/);
});
it("erases a workspace only after its date and leaves others alone", async () => {
  const owner = await person(),
    w = await company(owner),
    kept = await company(owner);
  const run = (where: string, input: Parameters<typeof change>[2]) =>
    transaction(owner, where, (tx) => change(tx, where, input, "k", owner));
  for (const id of [w, kept]) {
    await admin.query(
      "INSERT INTO sites(workspace_id,url,locale,challenge,verified_at) VALUES($1,$2,'en-US','x',now())",
      [id, site + "/" + id],
    );
    const c = await one(
      "INSERT INTO campaigns(workspace_id,snapshot) VALUES($1,'{}') RETURNING id",
      [id],
    );
    await admin.query(
      "INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) VALUES($1,$2,1,1,$3,'{}','x')",
      [id, c.id, owner],
    );
    await run(id, { action: "delete", sequence: 0 });
  }
  const maintain = () => admin.query("SELECT maintain() AS r");
  const seen = await transaction(owner, w, (tx) => view(tx, w));
  expect(Date.parse(seen.erases!) - Date.now()).toBeGreaterThan(6.9 * 86400000);
  await maintain();
  expect(
    await one("SELECT 1 AS ok FROM workspaces WHERE workspace_id=$1", [w]),
  ).toBeTruthy();
  // A withdrawn request is never carried out, even when its date has passed.
  await run(kept, { action: "keep", sequence: 0 });
  await admin.query(
    "UPDATE subscriptions SET erase_after=now()-interval '1 minute' WHERE workspace_id=$1",
    [w],
  );
  expect((await maintain()).rows[0].r.erased).toContain(w);
  const { rows: tables } = await admin.query(
    "SELECT c.table_name AS t FROM information_schema.columns c JOIN information_schema.tables b USING(table_schema,table_name) WHERE c.table_schema='public' AND c.column_name='workspace_id' AND b.table_type='BASE TABLE' AND c.table_name<>'erasures'",
  );
  expect(tables.length).toBeGreaterThan(20);
  for (const { t } of tables)
    expect(
      (
        await one(
          `SELECT count(*)::int AS n FROM "${t}" WHERE workspace_id=$1`,
          [w],
        )
      ).n,
      t,
    ).toBe(0);
  expect(
    await one("SELECT invoices FROM erasures WHERE workspace_id=$1", [w]),
  ).toEqual({ invoices: [] });
  expect(
    (
      await one(
        "SELECT count(*)::int AS n FROM studio_versions WHERE workspace_id=$1",
        [kept],
      )
    ).n,
  ).toBe(1);
  // A restored backup may bring it back. The recorded list removes it again.
  expect(
    (await one("SELECT repeat_erasures($1::uuid[]) AS n", [[kept, w]])).n,
  ).toBe(1);
  // The app itself can call neither helper.
  for (const sql of [
    "SELECT erase_rows('" + kept + "')",
    "SELECT repeat_erasures('{}')",
  ])
    await expect(db.$queryRawUnsafe(sql)).rejects.toThrow(/permission denied/);
}, 60000);
it("closes an account only when it owns no workspace", async () => {
  const owner = await person(),
    member = await person(),
    w = await company(owner);
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'viewer')",
    [w, member],
  );
  const close = (id: string) =>
    transaction(id, "", (tx) => tx.$queryRaw`SELECT close_account() AS ok`);
  expect(await close(owner)).toEqual([{ ok: false }]);
  expect(await close(member)).toEqual([{ ok: true }]);
  const row = await one('SELECT name,email FROM "user" WHERE id=$1', [member]);
  expect(row.name).toBe("Deleted user");
  expect(row.email).toMatch(/^deleted-.*@deleted\.invalid$/);
  expect(
    (
      await one("SELECT count(*)::int AS n FROM memberships WHERE user_id=$1", [
        member,
      ])
    ).n,
  ).toBe(0);
  // The last owner of a living workspace still cannot be removed.
  await expect(
    admin.query("DELETE FROM memberships WHERE workspace_id=$1", [w]),
  ).rejects.toThrow(/retain an owner/);
});
it("lets only listed or invited people sign up on a live server", async () => {
  const owner = await person(),
    w = await company(owner),
    guest = randomUUID() + "@example.test";
  await admin.query(
    "INSERT INTO invitations(workspace_id,email,role,digest,expires_at) VALUES($1,$2,'editor',$3,now()+interval '1 day')",
    [w, guest, randomUUID()],
  );
  expect(await maySignUp("anyone@example.test")).toBe(true);
  vi.stubEnv("APP_ENV", "production");
  // identity.ts reads the mode once at start, so a fresh copy is loaded here.
  vi.resetModules();
  vi.stubEnv("APP_URL", "https://app.growthpilot-fixture.com");
  vi.stubEnv("SMTP_URL", "smtp://127.0.0.1:51025");
  vi.stubEnv("MAIL_FROM", "GrowthPilot <no-reply@growthpilot-fixture.com>");
  vi.stubEnv("TOKEN_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("SIGNUP_EMAILS", "First@Example.test, second@example.test");
  const fresh = await import("../apps/api/identity");
  expect(await fresh.maySignUp("first@example.test")).toBe(true);
  expect(await fresh.maySignUp(guest.toUpperCase())).toBe(true);
  expect(await fresh.maySignUp("anyone@example.test")).toBe(false);
  await admin.query("UPDATE invitations SET revoked_at=now() WHERE email=$1", [
    guest,
  ]);
  expect(await fresh.maySignUp(guest)).toBe(false);
  vi.stubEnv("SIGNUP_MODE", "open");
  expect(await fresh.maySignUp("anyone@example.test")).toBe(true);
  await fresh.pool.end();
});
it("trusts a forwarded address only behind the own proxy", () => {
  const req = {
    headers: { "x-forwarded-for": "6.6.6.6, 9.9.9.9" },
    socket: { remoteAddress: "10.0.0.2" },
  } as never;
  vi.stubEnv("TRUST_PROXY", "false");
  expect(visitor(req)).toBe("10.0.0.2");
  vi.stubEnv("TRUST_PROXY", "true");
  expect(visitor(req)).toBe("9.9.9.9");
});
it("sends mail through an SMTP server outside local mode", async () => {
  const subject = "SMTP " + randomUUID();
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("SMTP_URL", "");
  await expect(sendMail("a@example.test", subject, "Hi")).rejects.toThrow(
    /Configure SMTP_URL/,
  );
  vi.stubEnv("SMTP_URL", "smtp://127.0.0.1:51025");
  vi.stubEnv("MAIL_FROM", "GrowthPilot <no-reply@growthpilot-fixture.com>");
  await sendMail("a@example.test", subject, "Hello from SMTP");
  const { messages } = await (await fetch(inbox + "messages?limit=50")).json();
  expect(
    messages.find((m: { Subject: string }) => m.Subject === subject),
  ).toMatchObject({ From: { Address: "no-reply@growthpilot-fixture.com" } });
});
it("records a plan by invoice once, ends it and rotates stored logins", async () => {
  const owner = await person(),
    w = await company(owner),
    ref = "INV-" + randomUUID().slice(0, 8);
  const before = randomBytes(32).toString("base64"),
    after = randomBytes(32).toString("base64");
  const ops = async (args: string[], extra = {}) => {
    try {
      const r = await promisify(execFile)(
        process.execPath,
        ["node_modules/tsx/dist/cli.mjs", "infra/operator.ts", ...args],
        { env: { ...process.env, ...extra } },
      );
      return r.stdout;
    } catch (e) {
      return String((e as { stderr: string }).stderr);
    }
  };
  const state = () => transaction(owner, w, (tx) => view(tx, w));
  expect(
    await ops(["plan", w, "agency", "--ref", ref, "--amount", "120"]),
  ).toMatch(/agency until .* 72 credits/);
  const paid = await state();
  expect(paid.state).toMatchObject({ plan: "agency", status: "active" });
  expect(paid.invoices[0]).toMatchObject({ number: ref, amount: 12000 });
  expect(await ops(["plan", w, "agency", "--ref", ref])).toContain(
    "already recorded",
  );
  await ops(["plan", w, "agency", "--ref", ref + "b", "--days", "30"]);
  expect((await state()).state.end - paid.state.end).toBe(30 * 86400000);
  await ops(["end", w, "--now"]);
  expect((await state()).readonly).toBe(true);
  vi.stubEnv("TOKEN_KEY", before);
  live();
  await transaction(owner, w, (tx) =>
    saveSite(tx, w, owner, catalog, { user: "ana", password: "secret" }),
  );
  await admin.query(
    "INSERT INTO sites(workspace_id,url,locale,challenge,verified_at) VALUES($1,$2,'en-US','x',now())",
    [w, site + "/"],
  );
  const grant: Grant = {
    access: "kept",
    expires: null,
    renew: null,
    accounts: [{ id: "1", name: "Page" }],
  };
  const networks = ["threads", "linkedin"] as const;
  for (const n of networks)
    await transaction(owner, w, (tx) => saveGrant(tx, w, n, owner, grant));
  await ops(["rotate-keys"], { TOKEN_KEY: after + "," + before });
  vi.stubEnv("TOKEN_KEY", after);
  for (const n of networks)
    expect(
      (await transaction(owner, w, (tx) => readGrant(tx, w, n, owner)))!.grant,
    ).toEqual(grant);
  expect(
    (await transaction(owner, w, (tx) => siteCms(tx, w, owner, target)))
      .deliver,
  ).toBeTypeOf("function");
}, 60000);
