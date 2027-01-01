import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";
import { checkPictures, movePictures } from "../infra/media";
import { db, transaction } from "../packages/db";
import {
  keepPicture,
  loadPicture,
  planPicture,
  sweepPictures,
} from "../packages/db/pictures";
import { bucket } from "./bucket";
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const owner = randomUUID(),
  rival = randomUUID();
let store: Awaited<ReturnType<typeof bucket>>,
  pg: PoolClient,
  said: string[] = [];
const one = async (sql: string, values: unknown[] = []) =>
  (await admin.query(sql, values)).rows[0];
const picture = (id: string) =>
  one("SELECT * FROM studio_assets WHERE id=$1", [id]);
const due = async (key: string) =>
  (
    await one(
      "SELECT extract(epoch FROM due-now())/86400 AS days FROM media_removals WHERE object_key=$1",
      [key],
    )
  )?.days;
async function company(actor: string) {
  const w = randomUUID();
  const org = await one(
    "INSERT INTO organizations(payer) VALUES($1) ON CONFLICT(payer) DO UPDATE SET payer=excluded.payer RETURNING id",
    [actor],
  );
  await admin.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Picture fixture','UTC','en-US',now(),$2)",
    [w, org.id],
  );
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
    [w, actor],
  );
  const { id } = await one(
    "INSERT INTO campaigns(workspace_id,snapshot) VALUES($1,'{}') RETURNING id",
    [w],
  );
  return { workspace_id: w, campaign_id: id as string };
}
type Place = Awaited<ReturnType<typeof company>>;
// The same steps as the upload in Studio.
async function upload(at: Place, text: string, actor = owner) {
  const key = await transaction(actor, at.workspace_id, (tx) =>
    planPicture(tx, at.workspace_id),
  );
  const kept = await keepPicture(key, Buffer.from(text));
  const { id } = await transaction(actor, at.workspace_id, (tx) =>
    tx.studio_assets.create({
      data: { ...at, author: actor, rights: true, ...kept },
      select: { id: true },
    }),
  );
  return { id, key: key! };
}
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  store = await bucket();
  pg = await admin.connect();
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified") SELECT id,'Demo',id||'@example.test',true FROM unnest($1::text[]) id`,
    [[owner, rival]],
  );
});
beforeEach(() => {
  for (const [k, v] of Object.entries(store.env)) vi.stubEnv(k, v);
  said = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => {
    said.push(line);
  });
});
afterEach(() => {
  store.fail(0);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  pg.release();
  await admin.end();
  await db.$disconnect();
  await store.close();
});
it("keeps a new picture in the bucket and an older one readable", async () => {
  const at = await company(owner);
  vi.stubEnv("MEDIA_STORE", "database");
  const old = await upload(at, "old");
  expect(old.key).toBeNull();
  vi.stubEnv("MEDIA_STORE", "r2");
  const { id, key } = await upload(at, "new");
  expect(key).toMatch(new RegExp(`^media/${at.workspace_id}/[0-9a-f-]{36}$`));
  expect(store.files.get(key)?.toString()).toBe("new");
  expect(await picture(id)).toMatchObject({ image: null, object_key: key });
  expect(await due(key)).toBeUndefined();
  // Switching back changes only where the next picture goes.
  vi.stubEnv("MEDIA_STORE", "database");
  expect(Buffer.from(await loadPicture(await picture(id))).toString()).toBe(
    "new",
  );
  expect(Buffer.from(await loadPicture(await picture(old.id))).toString()).toBe(
    "old",
  );
});
it("lets a customer name only planned files of the own workspace", async () => {
  const mine = await company(owner),
    theirs = await company(rival);
  const foreign = await upload(theirs, "private", rival);
  const digest = (await picture(foreign.id)).digest;
  const add = (object_key: string) =>
    transaction(owner, mine.workspace_id, (tx) =>
      tx.studio_assets.create({
        data: { ...mine, author: owner, rights: true, object_key, digest },
      }),
    );
  await expect(add(foreign.key)).rejects.toThrow(/studio_assets/);
  await expect(
    add(`media/${mine.workspace_id}/${randomUUID()}`),
  ).rejects.toThrow(/Unknown media name/);
  const plan = (workspace: string, name: string) =>
    transaction(
      owner,
      workspace,
      (tx) => tx.$queryRaw`SELECT plan_media(${name})::text`,
    );
  await expect(
    plan(mine.workspace_id, `media/${theirs.workspace_id}/${randomUUID()}`),
  ).rejects.toThrow(/Wrong media name/);
  await expect(
    plan("", `media/${mine.workspace_id}/${randomUUID()}`),
  ).rejects.toThrow(/Wrong media name/);
  // The app sees neither the list of files nor a picture of another customer.
  await expect(db.media_removals.findMany()).rejects.toThrow(
    /permission denied|denied access/,
  );
  expect(
    await transaction(owner, mine.workspace_id, (tx) =>
      tx.studio_assets.findMany({ where: { id: foreign.id } }),
    ),
  ).toEqual([]);
  for (const sql of [
    "UPDATE studio_assets SET rights=true",
    "DELETE FROM studio_assets",
  ])
    await expect(db.$executeRawUnsafe(sql)).rejects.toThrow(/permission/);
});
it("saves nothing when the upload fails and clears it away after a day", async () => {
  const at = await company(owner);
  store.fail(2);
  await expect(upload(at, "lost")).rejects.toMatchObject({ status: 503 });
  expect(
    await one(
      "SELECT count(*)::int AS n FROM studio_assets WHERE workspace_id=$1",
      [at.workspace_id],
    ),
  ).toEqual({ n: 0 });
  // The file arrived, but the person closed the page before it was saved.
  const key = (await transaction(owner, at.workspace_id, (tx) =>
    planPicture(tx, at.workspace_id),
  ))!;
  await keepPicture(key, Buffer.from("unfinished"));
  expect(await due(key)).toBeCloseTo(1, 1);
  const live = await upload(at, "live");
  await sweepPictures();
  expect(store.files.has(key)).toBe(true);
  await admin.query(
    "UPDATE media_removals SET due=now()-interval '1 minute' WHERE object_key LIKE $1",
    [`media/${at.workspace_id}/%`],
  );
  // The storage does not answer: nothing is forgotten and the next hour does it.
  store.fail(20);
  await expect(sweepPictures()).rejects.toMatchObject({ status: 503 });
  store.fail(0);
  expect(await due(key)).toBeDefined();
  expect(await sweepPictures()).toBeGreaterThan(0);
  expect(store.files.has(key)).toBe(false);
  expect(await due(key)).toBeUndefined();
  expect(store.files.has(live.key)).toBe(true);
  // Even a wrong entry cannot remove a picture that is in use.
  await admin.query(
    "INSERT INTO media_removals(object_key,due) VALUES($1,now()-interval '1 day')",
    [live.key],
  );
  await sweepPictures();
  expect(store.files.has(live.key)).toBe(true);
  await admin.query("DELETE FROM media_removals WHERE object_key=$1", [
    live.key,
  ]);
});
it("removes the files of an erased workspace and of no other", async () => {
  const gone = await company(owner),
    kept = await company(owner);
  const a = await upload(gone, "a"),
    b = await upload(kept, "b");
  await admin.query(
    "INSERT INTO subscriptions(workspace_id,entitlement,provider_state,deletion_requested,erase_after) VALUES($1,'{}','{}',now(),now()-interval '1 minute')",
    [gone.workspace_id],
  );
  const run = () => admin.query("SELECT maintain()");
  // One round goes through every table and can take over a second.
  await vi.waitFor(
    async () => {
      await run();
      expect(await picture(a.id)).toBeUndefined();
    },
    { timeout: 20000, interval: 200 },
  );
  await sweepPictures();
  expect(store.files.has(a.key)).toBe(false);
  expect(store.files.has(b.key)).toBe(true);
  expect(JSON.stringify([...store.files.keys()])).not.toContain(
    gone.workspace_id,
  );
}, 30000);
it("moves pictures to the bucket and back without losing one", async () => {
  const at = await company(owner);
  vi.stubEnv("MEDIA_STORE", "database");
  const ids: string[] = [];
  for (const text of ["1", "2", "3"]) ids.push((await upload(at, text)).id);
  const move = (to: string) => movePictures(pg, to, at.workspace_id);
  const read = async () =>
    Promise.all(
      ids.map(async (id) =>
        Buffer.from(await loadPicture(await picture(id))).toString(),
      ),
    );
  // It stops in the middle, keeps what is done and continues later.
  let puts = 0;
  const { fetch } = globalThis;
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    if (init.method === "PUT" && ++puts === 2) store.fail(2);
    return fetch(url, init);
  });
  await expect(move("r2")).rejects.toThrow(
    "Stopped after 1 picture(s). Cloudflare answered HTTP 503",
  );
  vi.unstubAllGlobals();
  expect(await read()).toEqual(["1", "2", "3"]);
  expect(await move("r2")).toBe(true);
  expect(said.at(-1)).toBe("2 picture(s) moved to the storage.");
  const rows = await Promise.all(ids.map(picture));
  expect(rows.every((r) => r.image === null && r.object_key)).toBe(true);
  expect(await read()).toEqual(["1", "2", "3"]);
  // One file is lost. It stays visible as a problem and the others move.
  const lost = rows[1];
  store.files.delete(lost.object_key);
  expect(await move("database")).toBe(false);
  expect(said.join("\n")).toContain(lost.id);
  expect((await picture(lost.id)).object_key).toBe(lost.object_key);
  store.files.set(lost.object_key, Buffer.from("2"));
  expect(await move("database")).toBe(true);
  expect(await read()).toEqual(["1", "2", "3"]);
  expect((await picture(lost.id)).object_key).toBeNull();
  // A backup of last week still points to these files.
  for (const r of rows) {
    expect(await due(r.object_key)).toBeCloseTo(35, 1);
    expect(store.files.has(r.object_key)).toBe(true);
  }
  await expect(move("disk")).rejects.toThrow("Choose r2 or database.");
  await expect(movePictures(pg, "r2", "x")).rejects.toThrow("workspace ID");
});
it("checks the settings of the owner with a file of its own", async () => {
  const at = await company(owner);
  const kept = await upload(at, "kept");
  const unknown = `media/${at.workspace_id}/${randomUUID()}`;
  store.files.set(unknown, Buffer.from("from another time"));
  // Somebody put a file there by hand. It is reported and never removed.
  store.files.set("media/logo.png", Buffer.from("by hand"));
  await checkPictures(pg, false);
  expect(said[0]).toBe(
    "The storage works. A test file was written, read and removed.",
  );
  expect([...store.files.keys()].filter((k) => k.startsWith("check/"))).toEqual(
    [],
  );
  expect(said.join("\n")).toContain(unknown);
  expect(await due(unknown)).toBeUndefined();
  store.files.delete(kept.key);
  expect(await checkPictures(pg, true)).toBe(false);
  expect(said.join("\n")).toMatch(/missing in the storage/);
  expect(await due(unknown)).toBeCloseTo(7, 1);
  expect(await due("media/logo.png")).toBeUndefined();
  expect(said.join("\n")).toMatch(/2 file\(s\) belong to no picture/);
  store.fail(1, 403, "SignatureDoesNotMatch");
  await expect(checkPictures(pg, false)).rejects.toThrow(
    "Could not write a test file. Cloudflare answered HTTP 403 SignatureDoesNotMatch.",
  );
  vi.stubEnv("S3_BUCKET", "");
  await expect(checkPictures(pg, false)).rejects.toThrow(
    "Check these settings: S3_BUCKET",
  );
});
