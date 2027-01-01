import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import {
  dayMs,
  expired,
  plans,
  usd,
  type Event,
  type State,
} from "../packages/contracts/billing";
import { trial } from "../packages/providers/billing";
import { lock, tokenKeys, unlock } from "../packages/providers/keys";
import { checkPictures, movePictures } from "./media";
import { checkStripe, setUpStripe, syncStripe } from "./stripe";
// Commands for the person who runs the server. They need the administrator
// database address, which the app itself never receives.
const [command = "", ...rest] = process.argv.slice(2);
const flag = (name: string) => {
  const at = rest.indexOf("--" + name);
  return at < 0 ? undefined : rest[at + 1];
};
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function workspaceId() {
  const id = rest[0] ?? "";
  if (!uuid.test(id)) throw Error("Give the full workspace ID. See: list");
  return id;
}
const mask = (email: string) => email.replace(/^(.{2})[^@]*/, "$1***");
const day = (at: number) => new Date(at).toISOString().slice(0, 10);
async function current(pg: PoolClient, id: string): Promise<State> {
  await pg.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))", [
    id,
  ]);
  const { rows } = await pg.query(
    "SELECT w.created_at,s.entitlement,s.provider_state,s.sequence FROM workspaces w LEFT JOIN subscriptions s USING(workspace_id) WHERE w.workspace_id=$1",
    [id],
  );
  if (!rows[0]) throw Error("No workspace has this ID.");
  if (rows[0].provider_state?.state?.sequence > rows[0].sequence)
    throw Error("A sandbox event is waiting. Reconcile it in Billing first.");
  if (rows[0].entitlement) return rows[0].entitlement;
  const state = trial(+rows[0].created_at);
  await pg.query(
    "INSERT INTO subscriptions(workspace_id,entitlement,provider_state) VALUES($1,$2,$3)",
    [id, state, { state }],
  );
  return state;
}
async function apply(pg: PoolClient, event: Event) {
  await pg.query(
    "INSERT INTO billing_events(workspace_id,event_id,sequence,payload,outcome) VALUES($1,$2,$3,$4,'applied')",
    [event.workspace, event.id, event.state.sequence, event],
  );
  await pg.query(
    // A subscription at the payment service stays known, so that deletion can stop it.
    `UPDATE subscriptions SET entitlement=$2,provider_state=CASE WHEN provider_state ? 'link'
     THEN jsonb_build_object('link',provider_state->'link') ELSE '{}' END||$3::jsonb,sequence=$4,checkout=NULL,updated_at=now() WHERE workspace_id=$1`,
    [event.workspace, event.state, event, event.state.sequence],
  );
}
async function plan(pg: PoolClient) {
  const id = workspaceId(),
    name = rest[1],
    number = flag("ref") ?? "",
    days = Number(flag("days") ?? 30);
  if (name !== "solo" && name !== "agency")
    throw Error("Choose solo or agency.");
  const amount = Math.round(
    Number(flag("amount") ?? plans[name].price / 100) * 100,
  );
  if (!/^[\w./-]{3,40}$/.test(number))
    throw Error("Add --ref with your invoice number.");
  if (!Number.isInteger(days) || days < 1 || days > 366)
    throw Error("--days must be between 1 and 366.");
  if (!Number.isSafeInteger(amount) || amount < 0)
    throw Error("--amount is in dollars, for example 49.");
  const old = await current(pg, id);
  const used = await pg.query(
    "SELECT 1 FROM billing_events WHERE payload->'invoice'->>'number'=$1",
    [number],
  );
  if (used.rowCount) throw Error("Invoice " + number + " is already recorded.");
  const now = Date.now(),
    renews = old.plan === name && !expired(old, now);
  // A renewal adds its days after the paid period, and credits start again now.
  const until = (renews ? old.end - old.offset : now) + days * dayMs;
  await apply(pg, {
    workspace: id,
    id: randomUUID(),
    action: renews ? "renew" : "confirm",
    state: {
      plan: name,
      start: now,
      end: until,
      offset: 0,
      next: null,
      status: "active",
      sequence: old.sequence + 1,
      cycle: randomUUID(),
    },
    invoice: {
      number,
      amount,
      at: now,
      description: name + (renews ? " renew" : " confirm"),
    },
  });
  console.log(
    `${name} until ${day(until)}, ${plans[name].credits} credits, invoice ${number} for ${usd(amount)}.`,
  );
}
async function end(pg: PoolClient) {
  const id = workspaceId(),
    old = await current(pg, id);
  if (old.plan === "trial" || expired(old))
    throw Error("There is no active paid plan to end.");
  await apply(pg, {
    workspace: id,
    id: randomUUID(),
    action: "cancel",
    invoice: null,
    state: {
      ...old,
      next: null,
      status: "cancelled",
      end: rest.includes("--now") ? Date.now() + old.offset : old.end,
      sequence: old.sequence + 1,
    },
  });
  console.log("The plan is cancelled. Data and exports stay available.");
}
async function list(pg: PoolClient) {
  const { rows } = await pg.query(
    `SELECT w.workspace_id AS id,w.name,w.created_at,s.entitlement,s.erase_after,u.email
     FROM workspaces w JOIN memberships m ON m.workspace_id=w.workspace_id AND m.role='owner'
     JOIN "user" u ON u.id=m.user_id LEFT JOIN subscriptions s ON s.workspace_id=w.workspace_id
     ORDER BY w.created_at DESC LIMIT 200`,
  );
  for (const r of rows) {
    const s: State = r.entitlement ?? trial(+r.created_at);
    console.log(
      [
        r.id,
        r.name,
        mask(r.email),
        s.plan + (expired(s) ? " ended " : " until ") + day(s.end - s.offset),
        r.erase_after ? "deleted after " + day(+r.erase_after) : "",
      ]
        .filter(Boolean)
        .join(" | "),
    );
  }
  console.log(rows.length + " workspace(s).");
}
// Writes every stored login again with the first key, so the old one can go.
async function rotate(pg: PoolClient) {
  let count = 0;
  const lost: string[] = [];
  const jobs = [
    [
      "wordpress_connections",
      "TOKEN_KEY",
      "'wp:'||workspace_id||':'||site",
      "true",
    ],
    [
      "social_connections",
      "META_TOKEN_KEY",
      "workspace_id||':'||actor",
      "NOT simulated",
    ],
    [
      "search_connections",
      "GSC_TOKEN_KEY",
      "'gsc:'||workspace_id||':'||actor",
      "NOT simulated",
    ],
    [
      "channel_connections",
      "TOKEN_KEY",
      "'channel:'||network||':'||workspace_id",
      "true",
    ],
  ] as const;
  for (const [table, name, context, where] of jobs) {
    const keys = tokenKeys(name);
    if (!keys.length) throw Error("TOKEN_KEY is not valid.");
    const { rows } = await pg.query(
      `SELECT ctid::text AS row,workspace_id,secret,${context} AS context FROM ${table} WHERE secret IS NOT NULL AND ${where} FOR UPDATE`,
    );
    for (const r of rows) {
      let value: unknown;
      try {
        value = unlock(r.secret, r.context, keys);
      } catch {
        lost.push(r.workspace_id + " " + table);
        continue;
      }
      await pg.query(`UPDATE ${table} SET secret=$2 WHERE ctid=$1::tid`, [
        r.row,
        lock(value, r.context, keys),
      ]);
      count++;
    }
  }
  console.log(count + " stored login(s) now use the first key.");
  if (!lost.length) return;
  console.log(
    "These cannot be read with the given keys. Add the missing older key and run this again, or let the owner reconnect:\n  " +
      lost.join("\n  "),
  );
  process.exitCode = 1;
}
async function repeat(pg: PoolClient) {
  const ids = rest.filter((id) => uuid.test(id));
  const { rows } = await pg.query(
    "SELECT repeat_erasures(array(SELECT workspace_id FROM erasures)||$1::uuid[]) AS n",
    [ids],
  );
  console.log(rows[0].n + " erased workspace(s) removed again.");
}
const commands: Record<string, (pg: PoolClient) => Promise<void>> = {
  list,
  plan,
  end,
  "rotate-keys": rotate,
  "repeat-erasures": repeat,
};
// These save their progress, so they do not run in one transaction.
const steps: Record<string, (pg: PoolClient) => Promise<boolean>> = {
  "media-check": (pg) => checkPictures(pg, rest.includes("--clean")),
  "media-move": (pg) => movePictures(pg, rest[0], rest[1]),
  "stripe-setup": () => setUpStripe(rest.includes("--live")),
  "stripe-check": checkStripe,
  "stripe-sync": (pg) =>
    syncStripe(pg, rest[0] && workspaceId(), current, apply),
};
async function main() {
  const run = commands[command],
    step = steps[command];
  if (!run && !step) {
    console.log(`Commands:
  list
  plan <workspace> solo|agency --ref INV-1 [--days 30] [--amount 49]
  end <workspace> [--now]
  rotate-keys
  repeat-erasures [workspace ...]
  media-check [--clean]
  media-move r2|database [workspace]
  stripe-setup [--live]
  stripe-check
  stripe-sync [workspace]`);
    process.exitCode = command ? 2 : 0;
    return;
  }
  const pool = new Pool({
    connectionString: process.env.MIGRATION_DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  const pg = await pool.connect();
  try {
    if (!run) {
      if (!(await step!(pg))) process.exitCode = 1;
      return;
    }
    await pg.query("BEGIN");
    await run(pg);
    await pg.query("COMMIT");
  } catch (e) {
    await pg.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    pg.release();
    await pool.end();
  }
}
main().catch((e: Error & { code?: string }) => {
  console.error(e.code ? "Database error " + e.code : e.message);
  process.exitCode = 1;
});
