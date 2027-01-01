import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { it, expect, afterAll, beforeAll, beforeEach } from "vitest";
import { db, transaction } from "../packages/db";
import { sign, trial, transition, quote } from "../packages/providers/billing";
import { accept, reserve, view, change } from "../packages/db/billing";
import { expired, dayMs, type Action } from "../packages/contracts/billing";
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const w = randomUUID(),
  owner = randomUUID(),
  viewer = randomUUID(),
  key = randomUUID();
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [[owner, viewer]],
  );
  const org = (
    await admin.query(
      "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
      [owner],
    )
  ).rows[0];
  await admin.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Billing fixture','UTC','en-US',now(),$2)",
    [w, org.id],
  );
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner'),($1,$3,'viewer')",
    [w, owner, viewer],
  );
});
beforeEach(async () => {
  await admin.query("DELETE FROM usage_ledger WHERE workspace_id=$1", [w]);
  await admin.query("DELETE FROM billing_events WHERE workspace_id=$1", [w]);
  await admin.query("DELETE FROM subscriptions WHERE workspace_id=$1", [w]);
});
afterAll(async () => {
  await admin.end();
  await db.$disconnect();
});
const read = () => transaction(owner, w, (tx) => view(tx, w));
const run = (input: Action) =>
  transaction(owner, w, (tx) => change(tx, w, input, key, owner));
it("serializes the last credit and rolls back failed generation", async () => {
  await expect(
    transaction(owner, w, async (tx) => {
      await reserve(tx, w, 12, "studio");
      throw Error("failed generation");
    }),
  ).rejects.toThrow("failed generation");
  expect((await read()).used).toBe(0);
  await transaction(owner, w, (tx) => reserve(tx, w, 11, "studio"));
  const result = await Promise.allSettled(
    [1, 2].map(() =>
      transaction(owner, w, (tx) => reserve(tx, w, 1, "planner")),
    ),
  );
  expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect((await read()).used).toBe(12);
});
it("rejects forged and out of order updates and activates only after signed reconciliation", async () => {
  await run({ action: "checkout", plan: "solo", sequence: 0 });
  const preview = await read();
  expect(preview.state.plan).toBe("trial");
  await run({
    action: "confirm",
    checkout: preview.checkout!.id,
    sequence: 0,
    delay: true,
  });
  expect((await read()).state.plan).toBe("trial");
  const data = (
    await admin.query(
      "SELECT provider_state FROM subscriptions WHERE workspace_id=$1",
      [w],
    )
  ).rows[0].provider_state;
  const attempt = (event: unknown, secret: string) => {
    const raw = Buffer.from(JSON.stringify(event));
    return transaction(owner, w, (tx) =>
      accept(tx, w, raw, sign(raw, secret), key),
    );
  };
  await expect(attempt(data, "wrong")).rejects.toThrow("Invalid signature");
  await expect(
    attempt({ ...data, state: { ...data.state, sequence: 3 } }, key),
  ).rejects.toThrow(/out-of-order/);
  expect((await read()).events).toHaveLength(0);
  await run({ action: "reconcile", sequence: 0 });
  expect(await attempt(data, key)).toBe("duplicate");
  expect((await read()).invoices).toHaveLength(1);
  const outsider = randomUUID();
  expect(
    await transaction(
      outsider,
      w,
      (tx) => tx.$queryRaw`SELECT workspace_entitlement() AS state`,
    ),
  ).toEqual([{ state: null }]);
  expect((await read()).state.plan).toBe("solo");
  expect(await transaction(viewer, w, (tx) => tx.billing_events.count())).toBe(
    0,
  );
});
it("processes upgrade, downgrade, grace, renewal, refund and end-of-term restrictions", async () => {
  await run({ action: "checkout", plan: "solo", sequence: 0 });
  await run({
    action: "confirm",
    checkout: (await read()).checkout!.id,
    sequence: 0,
  });
  await run({ action: "checkout", plan: "agency", sequence: 1 });
  const preview = await read();
  expect(preview.checkout!.amount).toBeGreaterThan(0);
  expect(preview.checkout!.amount).toBeLessThanOrEqual(10000);
  await run({ action: "confirm", checkout: preview.checkout!.id, sequence: 1 });
  await run({ action: "downgrade", sequence: 2 });
  expect((await read()).state.plan).toBe("agency");
  await run({ action: "fail", sequence: 3 });
  expect((await read()).state.status).toBe("grace");
  await run({ action: "renew", sequence: 4 });
  expect((await read()).state.plan).toBe("solo");
  await run({ action: "cancel", sequence: 5 });
  expect((await read()).readonly).toBe(false);
  await run({ action: "expire", sequence: 6 });
  await expect(
    transaction(owner, w, (tx) => reserve(tx, w, 1, "planner")),
  ).rejects.toThrow(/Read-only/);
  await run({ action: "refund", sequence: 7 });
  expect((await read()).invoices[0]?.amount).toBe(-4900);
  expect((await read()).readonly).toBe(true);
});
it("expires trials and checkout previews at their deadlines", () => {
  const s = trial(0),
    q = quote(s, "solo", 0);
  expect(expired(s, 7 * dayMs - 1)).toBe(false);
  expect(expired(s, 7 * dayMs)).toBe(true);
  expect(() =>
    transition(
      w,
      s,
      { sequence: 0, action: "confirm", checkout: q.id },
      q,
      q.expires,
    ),
  ).toThrow();
});
