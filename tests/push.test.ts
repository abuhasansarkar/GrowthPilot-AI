import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { claimTasks, processTask } from "../apps/worker/automation";
import { db, transaction } from "../packages/db";
import { pushReceipts, sendPush, type Push } from "../packages/providers/push";
// Phone messages against a stand-in for Expo. No message leaves this computer.
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const owner = randomUUID(),
  client = randomUUID(),
  workspace = randomUUID();
const noon = Date.parse(new Date().toISOString().slice(0, 10) + "T12:00Z");
const address = () =>
  "ExponentPushToken[" + randomUUID().replaceAll("-", "") + "]";
const one = async (sql: string, values: unknown[] = []) =>
  (await admin.query(sql, values)).rows[0];
let seat = "";
async function phone(user: string, push: string | null, days = 7) {
  const id = randomUUID();
  await admin.query(
    `INSERT INTO "session"(id,"userId",token,"expiresAt","createdAt","updatedAt") VALUES($1,$2,$3,now()+make_interval(days=>$4),now(),now())`,
    [id, user, randomUUID(), days],
  );
  await admin.query(
    "INSERT INTO app_devices(session_id,user_id,name,platform,version,push_token) VALUES($1,$2,'Phone','ios','1.0.0',$3)",
    [id, user, push],
  );
  return id;
}
const tell = (user: string, kind = "task") =>
  admin.query(
    "SELECT notify_members($1,ARRAY[$2],$3,'Harbor Wash secret',NULL)",
    [workspace, user, kind],
  );
const queued = async (user: string) =>
  (
    await admin.query(
      "SELECT next_at FROM automation_queue WHERE workspace_id=$1 AND kind='push' AND subject=$2",
      [workspace, user],
    )
  ).rows;
const mail = async () => {};
async function work(
  expo: {
    send: (m: Push[]) => ReturnType<typeof sendPush>;
    receipts: typeof pushReceipts;
  },
  now = noon,
) {
  for (const t of await claimTasks(workspace))
    if (t.kind === "push") await processTask(t, mail, now, expo);
}
const calm = async () => ({});
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [[owner, client]],
  );
  const org = await one(
    "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
    [owner],
  );
  await admin.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Push fixture','UTC','en-US',now(),$2)",
    [workspace, org.id],
  );
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
    [workspace, owner],
  );
  seat = (
    await one(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'reviewer') RETURNING id",
      [workspace, client],
    )
  ).id;
  expect(seat).toBeTruthy();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await admin.query("DELETE FROM automation_queue WHERE workspace_id=$1", [
    workspace,
  ]);
  await admin.query("DELETE FROM app_devices WHERE user_id=ANY($1)", [
    [owner, client],
  ]);
  await admin.query("DELETE FROM notices WHERE workspace_id=$1", [workspace]);
});
afterAll(async () => {
  await admin.end();
  await db.$disconnect();
});
const on = () => {
  vi.stubEnv("PUSH_LIVE", "true");
  vi.stubEnv("EXPO_ACCESS_TOKEN", "test-only");
};
it("queues a message only for people with a phone", async () => {
  await tell(client);
  expect(await queued(client)).toHaveLength(0);
  await phone(client, null);
  await phone(client, address(), -1);
  await tell(client);
  expect(await queued(client)).toHaveLength(0);
  await phone(client, address());
  await tell(client);
  expect(await queued(client)).toHaveLength(1);
  // Mail goes its own way.
  expect(
    (
      await admin.query(
        "SELECT 1 FROM automation_queue WHERE workspace_id=$1 AND kind='notify'",
        [workspace],
      )
    ).rowCount,
  ).toBe(1);
});
it("sends once, to every phone of that person, without private text", async () => {
  on();
  const first = address(),
    second = address();
  await phone(client, first);
  await phone(client, second);
  await phone(owner, address());
  await tell(client, "review_requested");
  const send = vi.fn(async (m: Push[]) =>
    m.map((_, i) => ({ status: "ok" as const, id: "ticket-" + i })),
  );
  await work({ send, receipts: calm });
  await work({ send, receipts: calm });
  expect(send).toHaveBeenCalledTimes(1);
  const [messages] = send.mock.calls[0]!;
  expect(messages.map((m) => m.to).sort()).toEqual([first, second].sort());
  expect(messages[0]).toMatchObject({
    title: "GrowthPilot",
    body: "Review requested",
    data: { workspace, kind: "review_requested", review: null },
  });
  expect(JSON.stringify(messages)).not.toMatch(/Harbor|secret|Push fixture/);
  await tell(client);
  await tell(client);
  await work({ send, receipts: calm });
  expect(send.mock.calls[1]![0][0]!.body).toBe("2 updates wait for you");
});
it("waits for the end of the quiet hours and stays off without its switch", async () => {
  const id = await phone(client, address()),
    send = vi.fn();
  await tell(client);
  await work({ send, receipts: calm });
  expect(send).not.toHaveBeenCalled();
  expect(await queued(client)).toHaveLength(0);
  on();
  await tell(client);
  // Quiet from 21:00 to 07:00 unless this person chose other hours.
  await work({ send, receipts: calm }, noon + 10 * 3600000);
  expect(send).not.toHaveBeenCalled();
  expect((await queued(client))[0].next_at.getTime()).toBe(noon + 19 * 3600000);
  // Read in the app before the phone rings.
  await admin.query("UPDATE notices SET read_at=now() WHERE user_id=$1", [
    client,
  ]);
  await admin.query("UPDATE automation_queue SET next_at=now()");
  await work({ send, receipts: calm });
  expect(send).not.toHaveBeenCalled();
  expect(id).toBeTruthy();
});
it("tries again after an outage and forgets a phone without the app", async () => {
  on();
  const id = await phone(client, address()),
    stays = await phone(client, address());
  vi.spyOn(console, "error").mockImplementation(() => {});
  await tell(client);
  await work({
    send: async () => {
      throw Error("Expo push answered 503");
    },
    receipts: calm,
  });
  expect((await queued(client))[0].next_at.getTime()).toBe(noon + 300000);
  expect(
    (await one("SELECT pushed_at FROM notices WHERE user_id=$1", [client]))
      .pushed_at,
  ).toBeNull();
  await admin.query("UPDATE automation_queue SET next_at=now()");
  await work({
    send: async (m) => m.map((_, i) => ({ status: "ok", id: "t" + i })),
    receipts: calm,
  });
  const state = async (session: string) =>
    one("SELECT push_token,push_ticket FROM app_devices WHERE session_id=$1", [
      session,
    ]);
  const { push_ticket } = await state(id);
  expect(push_ticket).toMatch(/^t\d$/);
  // Twenty minutes later the receipt says that the app is gone.
  await tell(client);
  const send = vi.fn(async (m: Push[]) =>
    m.map(() => ({ status: "ok" as const, id: "next" })),
  );
  await work(
    {
      send,
      receipts: async (ids) => {
        expect(ids).toHaveLength(2);
        return {
          [push_ticket]: {
            status: "error" as const,
            details: { error: "DeviceNotRegistered" },
          },
        };
      },
    },
    noon + 20 * 60000,
  );
  expect(send.mock.calls[0]![0]).toHaveLength(1);
  expect((await state(id)).push_token).toBeNull();
  expect((await state(stays)).push_ticket).toBe("next");
  await tell(client);
  await work({
    send: async (m) =>
      m.map(() => ({
        status: "error" as const,
        details: { error: "DeviceNotRegistered" },
      })),
    receipts: calm,
  });
  expect((await state(stays)).push_token).toBeNull();
  vi.restoreAllMocks();
});
it("keeps the phones of one person hidden from everybody else", async () => {
  const id = await phone(client, address());
  const seen = (actor: string) =>
    transaction(actor, workspace, (tx) => tx.app_devices.count());
  expect(await seen(client)).toBe(1);
  expect(await seen(owner)).toBe(0);
  const stolen = await transaction(
    owner,
    "",
    (tx) =>
      tx.$queryRaw<
        { ok: boolean }[]
      >`SELECT claim_push(${id},${address()}) AS ok`,
  );
  expect(stolen).toEqual([{ ok: false }]);
  await admin.query('DELETE FROM "session" WHERE id=$1', [id]);
  expect(await seen(client)).toBe(0);
});
it("speaks the documented protocol of Expo", async () => {
  on();
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => Response.json({ data: [{ status: "ok", id: "abc" }] }),
  );
  vi.stubGlobal("fetch", fetch);
  const message = { to: address(), title: "A", body: "B", data: {} };
  expect(await sendPush([message])).toEqual([{ status: "ok", id: "abc" }]);
  const [url, init] = fetch.mock.calls[0]!;
  expect(url).toBe("https://exp.host/--/api/v2/push/send");
  expect(new Headers(init.headers).get("authorization")).toBe(
    "Bearer test-only",
  );
  expect(JSON.parse(init.body as string)).toEqual([
    { ...message, sound: "default", channelId: "default", ttl: 86400 },
  ]);
  await expect(sendPush([message, message])).rejects.toThrow(/wrong number/);
  fetch.mockResolvedValueOnce(
    Response.json({ data: { abc: { status: "ok" } } }),
  );
  expect(await pushReceipts(["abc"])).toEqual({ abc: { status: "ok" } });
  fetch.mockResolvedValueOnce(new Response("private text", { status: 429 }));
  await expect(sendPush([message])).rejects.toThrow("Expo push answered 429");
});
