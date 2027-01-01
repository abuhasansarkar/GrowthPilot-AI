import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import type { Request } from "express";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { GoogleProfile } from "../apps/api/google-profile";
import { redis } from "../apps/api/limits";
import { Reviews } from "../apps/api/reviews";
import { processTask } from "../apps/worker/automation";
import { db, transaction } from "../packages/db";
import { saveGrant } from "../packages/db/channels";
import { documented } from "./documented";
const fixture = vi.hoisted(() => ({ actor: "" }));
vi.mock("../apps/api/identity", () => ({
  origin: "http://127.0.0.1:3000",
  visitor: () => "google",
  principal: async () => ({
    id: fixture.actor,
    createdAt: new Date(),
    twoFactorEnabled: true,
    checkWrite: true,
  }),
}));
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const owner = randomUUID(),
  editor = randomUUID(),
  rival = randomUUID(),
  wid = randomUUID(),
  foreign = randomUUID(),
  place = "accounts/1/locations/2",
  req = {} as Request;
const google = documented(new GoogleProfile()),
  reviews = documented(new Reviews());
const code = (e: { status?: number }) => e.status ?? e;
const as = <T>(who: string, run: () => T) => {
  fixture.actor = who;
  return run();
};
const read = (who = owner, w = wid) => as(who, () => google.read(req, w));
const write = (body: object, who = owner, w = wid) =>
  as(who, () => google.write(req, w, body));
const rows = async (sql: string, values: unknown[] = [wid]) =>
  (await admin.query(sql, values)).rows;
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [[owner, editor, rival]],
  );
  for (const [payer, id] of [
    [owner, wid],
    [rival, foreign],
  ]) {
    const [org] = await rows(
      "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
      [payer],
    );
    await admin.query(
      "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Harbor Wash','America/New_York','en-US',now(),$2)",
      [id, org.id],
    );
  }
  for (const [user, id, role] of [
    [owner, wid, "owner"],
    [editor, wid, "editor"],
    [rival, foreign, "owner"],
  ])
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3)",
      [id, user, role],
    );
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await redis.del("google:" + wid, "google:" + foreign);
});
afterAll(async () => {
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
});
it("asks for a connection first and stays with the owner", async () => {
  expect(await read()).toMatchObject({
    state: "connect",
    demo: true,
    revision: 0,
    reviews: [],
  });
  expect(
    await as(owner, () => google.numbers(req, wid, "2026-12")),
  ).toMatchObject({ state: "connect", current: null });
  expect(await read(editor).catch(code)).toBe(403);
  expect(await read(rival).catch(code)).toBe(404);
  expect(
    await write({ action: "remove", review: "demo/x/reviews/1" }).catch(code),
  ).toBe(409);
});
it("shows, answers and clears a demo review without leaving this server", async () => {
  vi.stubGlobal("fetch", () => {
    throw Error("The demo must stay on this computer");
  });
  await as(owner, () =>
    reviews.channelDemo(
      { path: "/v1/workspaces/" + wid + "/reviews/google" } as Request,
      wid,
      { action: "connect", handle: "harbor_tampa", revision: 0 },
    ),
  );
  const desk = await read();
  expect(desk).toMatchObject({
    state: "ready",
    demo: true,
    account: "@harbor_tampa",
    canReply: true,
    total: 5,
  });
  const bad = desk.reviews.find((r) => r.stars === 2)!;
  const text = "We are sorry, Chris. Please call us.";
  const after = await write({ action: "reply", review: bad.id, text });
  expect(after.reviews.find((r) => r.id === bad.id)!.reply).toMatchObject({
    text,
    state: "pending",
  });
  const [saved] = await rows(
    "SELECT actor,body,simulated,sent_at FROM google_replies WHERE workspace_id=$1",
  );
  expect(saved).toMatchObject({ actor: owner, body: text, simulated: true });
  expect(saved.sent_at).toBeInstanceOf(Date);
  const check = (d: typeof after) => d.checks.find((c) => c.id === "answers")!;
  expect(check(desk).title).toBe("Answer 4 reviews");
  expect(check(after).title).toBe("Answer 3 reviews");
  const cleared = await write({ action: "remove", review: bad.id });
  expect(cleared.reviews.find((r) => r.id === bad.id)!.reply).toBeNull();
  // Strangers, other roles, other reviews and broken input change nothing.
  const reply = { action: "reply", review: bad.id, text };
  expect(await write(reply, editor).catch(code)).toBe(403);
  expect(await write(reply, rival).catch(code)).toBe(404);
  expect(await write(reply, rival, foreign).catch(code)).toBe(409);
  expect(await write({ ...reply, review: bad.id + "9" }).catch(code)).toBe(404);
  expect(await write({ ...reply, text: " " }).catch(code)).toBe(400);
  expect(await write({ ...reply, more: 1 }).catch(code)).toBe(400);
  expect(
    await rows("SELECT id FROM google_replies WHERE workspace_id=$1"),
  ).toHaveLength(2);
  expect(
    (
      await rows(
        "SELECT action FROM access_events WHERE workspace_id=$1 AND action LIKE 'ask_answer%' ORDER BY created_at",
      )
    ).map((r) => r.action),
  ).toEqual(["ask_answer", "ask_answer_removed"]);
});
it("keeps the record of answers out of other workspaces", async () => {
  const seen = (actor: string, w: string) =>
    transaction(actor, w, (tx) => tx.google_replies.count());
  expect(await seen(owner, wid)).toBe(2);
  expect(await seen(editor, wid)).toBe(0);
  expect(await seen(rival, foreign)).toBe(0);
  await expect(
    transaction(rival, foreign, (tx) =>
      tx.google_replies.create({
        data: {
          workspace_id: wid,
          actor: rival,
          review: "x",
          body: "x",
          simulated: true,
        },
      }),
    ),
  ).rejects.toThrow();
});
it("compares a finished month with the one before it", async () => {
  const month = (raw?: string) =>
    as(owner, () => google.numbers(req, wid, raw));
  const first = await month("2026-11");
  expect(first).toMatchObject({ state: "ready", demo: true, month: "2026-11" });
  expect(first.current!.calls).toBeGreaterThan(0);
  expect(first.before!.calls).toBeGreaterThan(0);
  expect((await month("2026-12")).before).toEqual(first.current);
  // A month that has not come yet shows the running one.
  expect((await month("2099-01")).month).toBe((await month()).month);
  expect(await month("2026-13").catch(code)).toBe(400);
});
it("stops a workspace that asks Google too often", async () => {
  const answers = await Promise.all(
    Array.from({ length: 24 }, () => read().then(() => 200, code)),
  );
  expect(answers.filter((a) => a === 200)).toHaveLength(20);
  expect(answers.filter((a) => a === 429)).toHaveLength(4);
});
const live = {
  APP_ENV: "production",
  DEMO_ENABLED: "false",
  LIVE_PUBLISH_ENABLED: "true",
  GOOGLE_CLIENT_ID: "client",
  GOOGLE_CLIENT_SECRET: "client-secret",
  GOOGLE_BUSINESS_LIVE: "true",
  TOKEN_KEY: randomBytes(32).toString("base64"),
};
const go = (over: Record<string, string> = {}) => {
  for (const [k, v] of Object.entries({ ...live, ...over })) vi.stubEnv(k, v);
};
type Hit = { method: string; path: string; body: unknown };
// Recorded answers. A request that is not listed fails the test.
function serve(list: object[], over: Record<string, () => Response> = {}) {
  const hits: Hit[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = new URL(input),
        method = init.method ?? "GET";
      const path = url.pathname;
      hits.push({
        method,
        path,
        body: typeof init.body === "string" ? JSON.parse(init.body) : null,
      });
      for (const [key, answer] of Object.entries(over))
        if (method + " " + path === key) return answer();
      if (url.hostname === "oauth2.googleapis.com")
        return Response.json({ access_token: "t" });
      if (method === "GET" && path === "/v4/" + place + "/reviews")
        return Response.json({
          averageRating: 2,
          totalReviewCount: list.length,
          reviews: list,
        });
      if (method === "GET" && path === "/v1/locations/2")
        return Response.json({
          title: "Harbor Wash",
          metadata: { newReviewUri: "https://g.page/r/abc/review" },
        });
      if (method === "GET" && path.endsWith("/localPosts"))
        return Response.json({});
      if (method === "GET" && path.startsWith("/v1/locations/2:fetch"))
        return Response.json({});
      if (["PUT", "DELETE"].includes(method) && path.endsWith("/reply"))
        return Response.json({});
      throw Error("Unexpected request " + method + " " + path);
    }),
  );
  return hits;
}
const entry = (n: number, hours: number, over: object = {}) => ({
  name: place + "/reviews/r" + n,
  starRating: "ONE",
  comment: "Nobody came",
  reviewer: { displayName: "Dana Reed" },
  updateTime: new Date(Date.now() - hours * 3600000).toISOString(),
  ...over,
});
const connect = (w = wid, actor = owner) =>
  transaction(actor, w, (tx) =>
    saveGrant(tx, w, "google", actor, {
      access: "",
      refresh: "refresh-secret",
      expires: null,
      renew: null,
      accounts: [{ id: place, name: "Harbor Wash" }],
    }),
  );
it("reads and answers a real profile through the recorded interface", async () => {
  go({ GOOGLE_BUSINESS_LIVE: "false" });
  expect((await read()).state).toBe("off");
  go();
  expect((await read()).state).toBe("connect");
  await connect();
  const hits = serve([entry(1, 1)]);
  const desk = await read();
  expect(desk).toMatchObject({
    state: "ready",
    demo: false,
    account: "Harbor Wash",
    canReply: true,
    average: 2,
    reviewLink: "https://g.page/r/abc/review",
  });
  expect(JSON.stringify(desk)).not.toContain("refresh-secret");
  hits.length = 0;
  await write({
    action: "reply",
    review: place + "/reviews/r1",
    text: "Please call us, Dana.",
  });
  expect(hits.find((h) => h.method === "PUT")).toEqual({
    method: "PUT",
    path: "/v4/" + place + "/reviews/r1/reply",
    body: { comment: "Please call us, Dana." },
  });
  // A review of another location never reaches Google.
  hits.length = 0;
  expect(
    await write({
      action: "reply",
      review: "accounts/1/locations/3/reviews/r1",
      text: "x",
    }).catch(code),
  ).toBe(404);
  expect(hits).toEqual([]);
  // No number is not zero.
  expect(
    (await as(owner, () => google.numbers(req, wid, "2026-12"))).current,
  ).toEqual({ calls: null, website: null, directions: null, views: null });
});
it("says what happened when Google refuses, and records no answer", async () => {
  go();
  const before = (
    await rows(
      "SELECT id FROM google_replies WHERE workspace_id=$1 AND sent_at IS NOT NULL",
    )
  ).length;
  serve([entry(1, 1)], {
    ["PUT /v4/" + place + "/reviews/r1/reply"]: () =>
      new Response("private detail", { status: 500 }),
  });
  const failed = await write({
    action: "reply",
    review: place + "/reviews/r1",
    text: "Hello",
  }).catch((e) => e);
  expect(failed.status).toBe(503);
  expect(failed.message).toBe(
    "Google did not answer. Try again in a few minutes.",
  );
  expect(
    await rows(
      "SELECT id FROM google_replies WHERE workspace_id=$1 AND sent_at IS NOT NULL",
    ),
  ).toHaveLength(before);
  serve([], {
    ["GET /v4/" + place + "/reviews"]: () => new Response("", { status: 403 }),
  });
  expect(await read()).toMatchObject({
    state: "issue",
    reviews: [],
    canReply: false,
  });
  // Sending is a switch of its own.
  go({ LIVE_PUBLISH_ENABLED: "false" });
  const hits = serve([entry(1, 1)]);
  expect((await read()).canReply).toBe(false);
  expect(
    await write({
      action: "reply",
      review: place + "/reviews/r1",
      text: "Hello",
    }).catch(code),
  ).toBe(409);
  expect(hits.some((h) => h.method === "PUT")).toBe(false);
});
it("tells the owner about a new review once", async () => {
  go();
  const queued = () =>
    rows(
      "SELECT id,next_at FROM automation_queue WHERE workspace_id=$1 AND kind='google'",
    );
  expect(await queued()).toHaveLength(1);
  await admin.query("DELETE FROM notices WHERE workspace_id=$1", [wid]);
  const work = async () => {
    const token = randomUUID();
    const [row] = await rows(
      "UPDATE automation_queue SET lease_token=$2,lease_until=now()+interval '1 minute' WHERE workspace_id=$1 AND kind='google' RETURNING id",
      [wid, token],
    );
    await processTask({
      id: row.id,
      workspace: wid,
      kind: "google",
      subject: "reviews",
      token,
    });
  };
  const told = async () =>
    (
      await rows(
        "SELECT user_id,title FROM notices WHERE workspace_id=$1 AND kind='google_review' ORDER BY title",
      )
    ).map((n) => [n.user_id, n.title]);
  const list = [
    entry(1, 2),
    entry(2, 3, { starRating: "FIVE" }),
    // Old, and already answered: no news.
    entry(3, 90),
    entry(4, 2, { reviewReply: { comment: "Thanks" } }),
  ];
  serve(list);
  await work();
  expect(await told()).toEqual([
    [owner, "1 star"],
    [owner, "5 stars"],
  ]);
  const [next] = await queued();
  expect(next.next_at.getTime()).toBeGreaterThan(Date.now() + 3.9 * 3600000);
  serve(list);
  await work();
  expect(await told()).toHaveLength(2);
  // The person changed the text, so the owner should read it again.
  serve([entry(1, 1)]);
  await work();
  expect(await told()).toHaveLength(3);
  serve([], {
    ["GET /v4/" + place + "/reviews"]: () => new Response("", { status: 500 }),
  });
  await work();
  expect(await queued()).toHaveLength(1);
  // Without a connection the work ends. A new connection starts it again.
  await admin.query(
    "UPDATE channel_connections SET health='Reconnect Google Business' WHERE workspace_id=$1",
    [wid],
  );
  expect((await read()).state).toBe("issue");
  await work();
  expect(await queued()).toHaveLength(0);
  await connect();
  expect(await queued()).toHaveLength(1);
});
