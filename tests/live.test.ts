import "dotenv/config";
import { finishChannelFixture } from "./finish-demo";
let uncertainFixture: string | undefined;
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { RawBodyRequest } from "@nestjs/common";
import type { Request, Response } from "express";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { Billing } from "../apps/api/billing";
import { Channels, Media } from "../apps/api/channels";
import { FormLink, Insights } from "../apps/api/insights";
import { redis } from "../apps/api/limits";
import { claim, processDelivery } from "../apps/worker/delivery";
import { openAfterEnd } from "../packages/contracts/billing";
import type { Network } from "../packages/contracts/demo";
import { db, transaction } from "../packages/db";
import {
  channelAccounts,
  channelStates,
  readGrant,
  renewChannels,
  saveGrant,
} from "../packages/db/channels";
import {
  channels,
  ChannelError,
  type Grant,
} from "../packages/providers/channels";
import sharp from "sharp";
import { mediaLink } from "../packages/providers/media";
import { digestOf } from "../packages/providers/storage";
import { compile } from "../packages/providers/planner";
import type { Item } from "../packages/contracts/studio";
import { Calendar } from "../apps/api/calendar";
import { Reviews } from "../apps/api/reviews";
import { StudioApi } from "../apps/api/studio";
import { shop, site as store } from "./fakes";
import { documented } from "./documented";
import { website } from "./helpers";
// Live settings with recorded answers. No request leaves this computer.
const fixture = vi.hoisted(() => ({ actor: "", opens: false }));
// The worker asks here whether visitors can open a page. Names never resolve.
vi.mock("../packages/providers/cms/base", async (load) => ({
  ...(await load<object>()),
  opens: async () => fixture.opens,
}));
vi.mock("node:dns/promises", async (load) => {
  const missing = async () => {
    throw Error("No names in tests");
  };
  return { ...(await load<object>()), resolve4: missing };
});
vi.mock("../apps/api/identity", () => ({
  origin: "https://app.growthpilot-fixture.com",
  visitor: () => "1",
  principal: async (req: { path?: string; method?: string }) => ({
    id: fixture.actor,
    email: fixture.actor + "@example.test",
    sessionId: "session",
    createdAt: new Date(),
    twoFactorEnabled: true,
    // The same rule as in the real sign-in check.
    checkWrite: req.method !== "GET" && !openAfterEnd(req.path ?? ""),
  }),
}));
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const owner = randomUUID(),
  editor = randomUUID(),
  rival = randomUUID(),
  w = randomUUID(),
  other = randomUUID(),
  site = "https://shop.growthpilot-fixture.test";
let fact = "",
  reviewer = "",
  campaign = "";
const one = async (sql: string, values: unknown[] = []) =>
  (await admin.query(sql, values)).rows[0];
const as = <T>(
  actor: string,
  workspace: string,
  run: Parameters<typeof transaction<T>>[2],
) => transaction(actor, workspace, run);
const flags = {
  APP_ENV: "production",
  DEMO_ENABLED: "false",
  LIVE_PUBLISH_ENABLED: "true",
  APP_URL: "https://app.growthpilot-fixture.com",
  TOKEN_KEY: randomBytes(32).toString("base64"),
  THREADS_APP_ID: "app",
  THREADS_APP_SECRET: "app-secret",
  THREADS_LIVE: "true",
  PINTEREST_APP_ID: "app",
  PINTEREST_APP_SECRET: "app-secret",
  BILLING_LIVE: "true",
  BILLING_PROVIDER: "polar",
  POLAR_ACCESS_TOKEN: "token",
  POLAR_WEBHOOK_SECRET: "webhook-secret",
  POLAR_PRODUCT_SOLO: "solo-id",
  POLAR_PRODUCT_AGENCY: "agency-id",
};
const live = (over: Record<string, string> = {}) => {
  for (const [k, v] of Object.entries({ ...flags, ...over })) vi.stubEnv(k, v);
};
const grant = (over: Partial<Grant> = {}): Grant => ({
  access: "access-1",
  expires: Date.now() + 60 * 86400000,
  renew: Date.now() + 40 * 86400000,
  accounts: [{ id: "55", name: "@harbor" }],
  ...over,
});
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [[owner, editor, rival]],
  );
  for (const [id, payer] of [
    [w, owner],
    [other, rival],
  ]) {
    const org = await one(
      "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
      [payer],
    );
    await admin.query(
      "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Live fixture','UTC','en-US',now(),$2)",
      [id, org.id],
    );
    const seat = await one(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner') RETURNING id",
      [id, payer],
    );
    if (id === w) reviewer = seat.id;
  }
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'editor')",
    [w, editor],
  );
  const run = await one(
    "INSERT INTO crawl_runs(workspace_id,actor,source,status) VALUES($1,$2,'fixture','completed') RETURNING id",
    [w, owner],
  );
  const page = await one(
    "INSERT INTO pages(workspace_id,run_id,url,depth) VALUES($1,$2,'fixture',0) RETURNING id",
    [w, run.id],
  );
  fact = (
    await one(
      "INSERT INTO brand_facts(workspace_id,page_id,field,value,original,state) VALUES($1,$2,'offer','Cleaning','Cleaning','approved') RETURNING id",
      [w, page.id],
    )
  ).id;
  campaign = (
    await one(
      "INSERT INTO campaigns(workspace_id,snapshot) VALUES($1,'{\"brief\":{}}') RETURNING id",
      [w],
    )
  ).id;
  await admin.query(
    "INSERT INTO studio_versions(workspace_id,campaign_id,revision,campaign_revision,author,snapshot,hash) VALUES($1,$2,1,1,$3,'{}','fixture')",
    [w, campaign, owner],
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => {
  await admin.query(
    "UPDATE outbox SET state='done' WHERE workspace_id=ANY($1::uuid[])",
    [[w, other]],
  );
  if (uncertainFixture) {
    expect(await finishChannelFixture(admin, other, uncertainFixture)).toBe(0);
    expect(await finishChannelFixture(admin, w, uncertainFixture)).toBe(1);
    expect(await finishChannelFixture(admin, w, uncertainFixture)).toBe(0);
  }
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
});
it("keeps an encrypted channel login that only its owner can read", async () => {
  live();
  await as(owner, w, (tx) => saveGrant(tx, w, "threads", owner, grant()));
  const row = await one(
    "SELECT * FROM channel_connections WHERE workspace_id=$1",
    [w],
  );
  expect(row).toMatchObject({ account_id: "55", health: "Healthy" });
  expect(JSON.stringify(row)).not.toContain("access-1");
  expect(
    (await as(owner, w, (tx) => readGrant(tx, w, "threads", owner)))!.grant
      .access,
  ).toBe("access-1");
  // An editor and another customer see no row at all.
  for (const [actor, scope] of [
    [editor, w],
    [rival, other],
    [rival, w],
  ] as const)
    expect(
      await as(actor, scope, (tx) => tx.channel_connections.findMany()),
    ).toEqual([]);
  await expect(
    as(rival, other, (tx) => saveGrant(tx, w, "threads", rival, grant())),
  ).rejects.toThrow();
  // The encrypted text is bound to its workspace and its network.
  await admin.query(
    "INSERT INTO channel_connections(workspace_id,network,actor,account_id,account_name,secret,health) VALUES($1,'threads',$2,'55','@harbor',$3,'Healthy'),($1,'pinterest',$2,'55','@harbor',$3,'Healthy')",
    [other, rival, row.secret],
  );
  for (const n of ["threads", "pinterest"] as Network[])
    await expect(
      as(rival, other, (tx) => readGrant(tx, other, n, rival)),
    ).rejects.toThrow();
  await admin.query("DELETE FROM channel_connections WHERE workspace_id=$1", [
    other,
  ]);
});
it("opens a network for customers only after its approval", async () => {
  const ready = () =>
    as(owner, w, async (tx) => (await channelStates(tx, w, owner)).threads);
  live({ THREADS_LIVE: "false" });
  expect(await ready()).toMatchObject({ ready: false, enabled: false });
  expect(await as(owner, w, (tx) => channelAccounts(tx, w, owner))).toEqual({});
  live({ THREADS_LIVE: "false", CHANNEL_TEST_WORKSPACE: w });
  expect(await ready()).toMatchObject({ ready: true, enabled: true });
  live({ LIVE_PUBLISH_ENABLED: "false", CHANNEL_TEST_WORKSPACE: "" });
  expect(await ready()).toMatchObject({ ready: true, enabled: false });
  live({ THREADS_APP_SECRET: "" });
  expect((await ready()).ready).toBe(false);
  // Local fixtures never open a real network.
  live({
    APP_ENV: "local",
    DEMO_ENABLED: "true",
    LIVE_PUBLISH_ENABLED: "false",
  });
  expect((await ready()).ready).toBe(false);
  live();
  expect(await as(owner, w, (tx) => channelAccounts(tx, w, owner))).toEqual({
    threads: { network: "threads", id: "55", name: "@harbor" },
  });
});
it("signs in, asks for an account, checks it and disconnects", async () => {
  live({ PINTEREST_LIVE: "true" });
  const api = documented(new Channels()),
    req = {} as Request;
  fixture.actor = editor;
  await expect(api.start(req, w, "pinterest", {})).rejects.toMatchObject({
    status: 403,
  });
  fixture.actor = owner;
  const begin = async () => {
    const { url } = await api.start(req, w, "pinterest", {
      campaign,
      slot: 2,
    });
    expect(url).toMatch(/^https:\/\/www\.pinterest\.com\/oauth\//);
    return new URL(url).searchParams.get("state")!;
  };
  const finish = async (query: object) => {
    const redirect = vi.fn();
    await api.callback(
      { query } as unknown as Request,
      { redirect } as unknown as Response,
    );
    expect(redirect).toHaveBeenCalledWith(303, expect.any(String));
    return redirect.mock.calls[0]![1] as string;
  };
  const exchange = vi.spyOn(channels.pinterest, "exchange").mockResolvedValue(
    grant({
      refresh: "r",
      accounts: [
        { id: "1", name: "Driveways" },
        { id: "2", name: "Patios" },
      ],
    }),
  );
  // A cancelled sign-in explains itself once and stores nothing.
  await finish({ state: await begin(), error: "access_denied" });
  expect(exchange).not.toHaveBeenCalled();
  expect((await api.read(req, w)).pinterest).toMatchObject({
    account: null,
    notice: "Pinterest access was not allowed.",
  });
  const state = await begin();
  expect(await finish({ state, code: "code" })).toBe(
    "https://app.growthpilot-fixture.com/workspace/reviews/" +
      w +
      "?campaign=" +
      campaign +
      "&slot=2&view=channels",
  );
  expect(exchange).toHaveBeenCalledWith(
    "code",
    "https://app.growthpilot-fixture.com/v1/channels/callback",
  );
  await expect(finish({ state, code: "code" })).rejects.toThrow(/used/);
  let now = (await api.read(req, w)).pinterest;
  expect(now).toMatchObject({ health: "Healthy", account: null });
  expect(now.options).toHaveLength(2);
  const act = (action: string, account?: string, revision = now.revision) =>
    api.change(req, w, "pinterest", { action, account, revision });
  await expect(act("select", "9")).rejects.toMatchObject({ status: 400 });
  await act("select", "2");
  await expect(act("select", "1")).rejects.toMatchObject({ status: 409 });
  now = (await api.read(req, w)).pinterest;
  expect(now.account).toEqual({ id: "2", name: "Patios" });
  const check = vi.spyOn(channels.pinterest, "check");
  check.mockRejectedValueOnce(new ChannelError("Unknown outcome"));
  await expect(act("check")).rejects.toThrow(/did not answer/);
  check.mockRejectedValueOnce(new ChannelError("Expired or revoked token"));
  expect(await act("check")).toMatchObject({ health: "Reconnect Pinterest" });
  now = (await api.read(req, w)).pinterest;
  expect(now.health).toBe("Reconnect Pinterest");
  vi.spyOn(channels.pinterest, "revoke").mockRejectedValue(Error("offline"));
  expect((await act("disconnect")).warning).toMatch(/Also remove this app/);
  expect((await api.read(req, w)).pinterest).toMatchObject({
    health: "Disconnected",
    account: null,
    options: [],
  });
  expect(
    await one(
      "SELECT secret FROM channel_connections WHERE workspace_id=$1 AND network='pinterest'",
      [w],
    ),
  ).toEqual({ secret: null });
  vi.restoreAllMocks();
});
let slot = 0;
async function post(extra = {}, item = {}, delivery?: object) {
  const snapshot = {
    item: {
      channel: "Threads",
      title: "Item",
      excerpt: "",
      blocks: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Ask us." }] },
        ],
      },
      claimSourceMap: { service: fact },
      sourceVersion: 1,
      assetIds: [],
      cta: site + "/quote",
      graphic: null,
      ...item,
    },
    target: null,
    channel: { network: "threads", id: "55", name: "@harbor" },
    time: "10:00",
    timezone: "UTC",
    ...extra,
  };
  return (
    await one(
      "INSERT INTO reviews(workspace_id,campaign_id,revision,slot,reviewer,hash,snapshot,history,state,delivery) VALUES($1,$2,1,$3,$4,'fixture',$5,'[]','approved',$6) RETURNING id",
      [
        w,
        campaign,
        slot++,
        reviewer,
        snapshot,
        delivery ? JSON.stringify(delivery) : null,
      ],
    )
  ).id as string;
}
async function deliver(review: string) {
  const { id } = await one(
    "INSERT INTO publications(workspace_id,review_id,actor,status,local,timezone,due_utc) VALUES($1,$2,$3,'scheduled','2030-01-08T10:00','UTC',now()-interval '1 second') RETURNING id",
    [w, review, owner],
  );
  await admin.query(
    "INSERT INTO outbox(publication_id,workspace_id,state,next_attempt) VALUES($1,$2,'ready',now()-interval '1 second')",
    [id, w],
  );
  for (const job of await claim(w)) await processDelivery(job);
  return one(
    "SELECT p.*,o.state,o.attempts,r.delivery FROM publications p JOIN outbox o ON o.publication_id=p.id JOIN reviews r ON r.id=p.review_id WHERE p.id=$1",
    [id],
  );
}
let posted = "";
function network(last: () => Response | object) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const { pathname } = new URL(input);
    calls.push(pathname);
    if (init.body instanceof URLSearchParams && init.body.has("text"))
      posted = init.body.get("text")!;
    if (pathname.endsWith("/threads_publish")) {
      const answer = last();
      return answer instanceof Response ? answer : Response.json(answer);
    }
    return Response.json({
      id: pathname.split("/").pop() === "threads" ? "c1" : "p1",
      status: "FINISHED",
      permalink: "https://www.threads.com/@harbor/post/p1",
    });
  });
  return calls;
}
const health = async () =>
  (
    await one(
      "SELECT health FROM channel_connections WHERE workspace_id=$1 AND network='threads'",
      [w],
    )
  ).health;
it("posts an approved item to the approved account and keeps the receipt", async () => {
  live();
  const calls = network(() => ({ id: "p1" }));
  expect(await deliver(await post())).toMatchObject({
    status: "confirmed",
    state: "done",
    receipt: {
      page: { id: "55", name: "@harbor", simulated: false },
      remoteId: "p1",
      permalink: "https://www.threads.com/@harbor/post/p1",
      state: "live",
    },
    delivery: { status: "published" },
  });
  expect(calls.filter((c) => c.endsWith("/threads_publish"))).toHaveLength(1);
});
it("stops before sending when the account, the switch or the text is wrong", async () => {
  live();
  const calls = network(() => ({ id: "p1" }));
  const blocked = async (review: Promise<string>, reason: RegExp) => {
    const row = await deliver(await review);
    expect(row).toMatchObject({ status: "blocked", attempts: 0 });
    expect(row.reason).toMatch(reason);
  };
  await blocked(
    post({ channel: { network: "threads", id: "56", name: "@else" } }),
    /Wrong account/,
  );
  await blocked(
    post({ channel: { network: "linkedin", id: "55", name: "x" } }),
    /Missing channel approval/,
  );
  await blocked(
    post(
      {},
      {
        blocks: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "x".repeat(600) }],
            },
          ],
        },
      },
    ),
    /500/,
  );
  live({ LIVE_PUBLISH_ENABLED: "false" });
  await blocked(post(), /turned off/);
  expect(calls).toEqual([]);
});
it("waits with a post until its article opens for visitors", async () => {
  live();
  const calls = network(() => ({ id: "p1" }));
  const article = slot;
  await post(
    { channel: undefined, target: { site } },
    { channel: "WordPress" },
    {
      status: "published",
      remote: { id: 1, link: site + "/wash", hidden: true },
    },
  );
  const row = await deliver(
    await post({ article: { slot: article, title: "Wash" } }),
  );
  expect(row).toMatchObject({ status: "scheduled", state: "ready" });
  expect(row.reason).toMatch(/does not open/);
  expect(calls).toEqual([]);
  await admin.query("UPDATE outbox SET state='done' WHERE workspace_id=$1", [
    w,
  ]);
});
it("asks to reconnect after a refused login and never repeats a lost answer", async () => {
  live();
  network(() => new Response("{}", { status: 401 }));
  expect(await deliver(await post())).toMatchObject({ status: "blocked" });
  expect(await health()).toBe("Reconnect Threads");
  // The next post does not even try.
  const calls = network(() => ({ id: "p1" }));
  expect((await deliver(await post())).reason).toMatch(/Reconnect Threads/);
  expect(calls).toEqual([]);
  await as(owner, w, (tx) => saveGrant(tx, w, "threads", owner, grant()));
  let tries = 0;
  network(() => {
    tries++;
    throw new TypeError("fetch failed");
  });
  const lost = await deliver(await post());
  expect(lost).toMatchObject({ status: "uncertain", state: "done" });
  uncertainFixture = lost.id;
  expect(await claim(w)).toEqual([]);
  expect(tries).toBe(1);
  const control = await one(
    "SELECT paused FROM delivery_controls WHERE workspace_id=$1",
    [w],
  );
  expect(control.paused).toBe(true);
  await admin.query("DELETE FROM delivery_controls WHERE workspace_id=$1", [w]);
});
it("renews access before it ends and reports a refusal", async () => {
  live();
  const due = grant({ renew: Date.now() - 1000 });
  await as(owner, w, (tx) => saveGrant(tx, w, "threads", owner, due));
  const using = (renew: (g: Grant) => Promise<Grant>) => ({
    ...channels,
    threads: { ...channels.threads, renew },
  });
  expect(
    await renewChannels(
      using(async (g) => ({
        ...g,
        access: "access-2",
        renew: Date.now() - 1000,
      })),
    ),
  ).toBe(1);
  const access = async () =>
    (await as(owner, w, (tx) => readGrant(tx, w, "threads", owner)))!.grant
      .access;
  expect(await access()).toBe("access-2");
  // A short outage changes nothing for the customer. The worker asks again later.
  const offline = using(async () => {
    throw new TypeError("fetch failed");
  });
  expect(await renewChannels(offline)).toBe(0);
  expect(await health()).toBe("Healthy");
  const asked = vi.fn();
  await renewChannels(using(asked));
  expect(asked).not.toHaveBeenCalled();
  await admin.query(
    "UPDATE channel_connections SET renew_at=now()-interval '1 minute' WHERE workspace_id=$1 AND network='threads'",
    [w],
  );
  await renewChannels(
    using(async () => {
      throw new ChannelError("Expired or revoked token (Threads, HTTP 401)");
    }),
  );
  expect(await health()).toBe("Reconnect Threads");
  expect(await access()).toBe("access-2");
  // A sign-in that happens during the renewal wins.
  await as(owner, w, (tx) => saveGrant(tx, w, "threads", owner, due));
  await renewChannels(
    using(async (g) => {
      await as(owner, w, (tx) =>
        saveGrant(tx, w, "threads", owner, grant({ access: "access-3" })),
      );
      return { ...g, access: "late" };
    }),
  );
  expect(await access()).toBe("access-3");
});
it("serves only the approved image of a valid address", async () => {
  live();
  const id = await post();
  const api = documented(new Media());
  const token = (hash: string) =>
    mediaLink(w, { id, hash })!.split("/").at(-2)!;
  // This item has no image and the other addresses are wrong.
  for (const t of [token("fixture"), token("changed"), "x", "a".repeat(2000)])
    await expect(api.image(t)).rejects.toMatchObject({ status: 404 });
  const png = await sharp({
    create: { width: 1300, height: 1300, channels: 3, background: "#185a43" },
  })
    .png()
    .toBuffer();
  const asset = await one(
    "INSERT INTO studio_assets(workspace_id,campaign_id,author,rights,image) VALUES($1,$2,$3,true,$4) RETURNING id",
    [w, campaign, owner, png],
  );
  const linked = await post(
    {},
    {
      assetIds: [asset.id],
      graphic: {
        photo: asset.id,
        logo: null,
        color: "#185a43",
        alt: "Green square",
        x: 50,
        y: 50,
        zoom: 1,
        layout: "square",
      },
    },
  );
  const address = mediaLink(w, { id: linked, hash: "fixture" })!;
  const file = await api.image(address.split("/").at(-2)!);
  expect(file.getHeaders().type).toBe("image/jpeg");
  const parts: Buffer[] = [];
  for await (const part of file.getStream()) parts.push(part);
  expect((await sharp(Buffer.concat(parts)).metadata()).format).toBe("jpeg");
});
it("holds a post while the picture storage is away and then sends it once", async () => {
  live({
    MEDIA_STORE: "r2",
    S3_ENDPOINT: `https://${"a".repeat(32)}.r2.cloudflarestorage.com`,
    S3_BUCKET: "pictures",
    S3_ACCESS_KEY_ID: "id",
    S3_SECRET_ACCESS_KEY: "secret",
  });
  const png = await sharp({
    create: { width: 1300, height: 1300, channels: 3, background: "#185a43" },
  })
    .png()
    .toBuffer();
  const key = `media/${w}/${randomUUID()}`;
  await admin.query(
    "INSERT INTO media_removals(object_key,due) VALUES($1,now()+interval '1 day')",
    [key],
  );
  const asset = await one(
    "INSERT INTO studio_assets(workspace_id,campaign_id,author,rights,object_key,digest) VALUES($1,$2,$3,true,$4,$5) RETURNING id",
    [w, campaign, owner, key, digestOf(png)],
  );
  const calls = network(() => ({ id: "p1" }));
  const outside = globalThis.fetch;
  let answer = () => new Response("", { status: 503 });
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) =>
    new URL(input).hostname.endsWith(".r2.cloudflarestorage.com")
      ? answer()
      : outside(input, init),
  );
  const graphic = {
    photo: asset.id,
    logo: null,
    color: "#185a43",
    alt: "Green square",
    x: 50,
    y: 50,
    zoom: 1,
    layout: "square",
  };
  const id = await post({}, { assetIds: [asset.id], graphic });
  const held = await deliver(id);
  expect(held).toMatchObject({ status: "scheduled", state: "ready" });
  expect(held.reason).toMatch(/^The picture storage did not answer/);
  expect(calls).toEqual([]);
  const again = async (review: string) => {
    await admin.query(
      "UPDATE outbox o SET next_attempt=now()-interval '1 second' FROM publications p WHERE p.id=o.publication_id AND p.review_id=$1",
      [review],
    );
    for (const job of await claim(w)) await processDelivery(job);
    return one("SELECT * FROM publications WHERE review_id=$1", [review]);
  };
  answer = () => new Response(new Uint8Array(png));
  expect(await again(id)).toMatchObject({
    status: "confirmed",
    receipt: { kind: "photo", remoteId: "p1" },
  });
  expect(calls.filter((c) => c.endsWith("/threads_publish"))).toHaveLength(1);
  // A file that differs from the approved picture is never sent.
  answer = () => new Response("exchanged");
  calls.length = 0;
  const wrong = await deliver(
    await post({}, { assetIds: [asset.id], graphic }),
  );
  expect(wrong).toMatchObject({ status: "failed" });
  expect(wrong.reason).toMatch(/differs from the uploaded one/);
  expect(calls).toEqual([]);
});
it("takes an article and a post from draft to receipt", async () => {
  live();
  fixture.actor = owner;
  const { campaign: cid, brief } = await website(admin, w, "WordPress");
  // The fixture plan gets a public website and two channels.
  const page = store + "/driveways";
  const plan = compile(
    { ...brief, WordPress: 2, Threads: 2 },
    [
      {
        id: brief.source,
        value: "Driveway cleaning",
        revision: 1,
        url: page,
        audit: [],
      },
    ],
    ["/quote"],
  );
  await admin.query(
    "UPDATE campaigns SET snapshot=replace(jsonb_set(snapshot,'{plan}',$2)::text,'https://harbor-wash.test',$3)::jsonb WHERE id=$1",
    [cid, JSON.stringify(plan), store],
  );
  for (const table of ["sites", "pages"])
    await admin.query(
      `UPDATE ${table} SET url=replace(url,'https://harbor-wash.test',$2) WHERE workspace_id=$1`,
      [w, store],
    );
  const req = { params: { wid: w, cid }, method: "POST", path: "/x" };
  const call = req as unknown as Request;
  const { snapshot } = await documented(new StudioApi()).save(call, {
    revision: 0,
    campaignRevision: 1,
  });
  const { items } = snapshot as unknown as { items: Item[] };
  const at = (channel: string) => items.findIndex((i) => i.channel === channel);
  const reviews = documented(new Reviews()),
    calendar = documented(new Calendar());
  // Connect both destinations the way an owner does.
  await as(owner, w, (tx) => saveGrant(tx, w, "threads", owner, grant()));
  const s = shop();
  const shopFetch = globalThis.fetch;
  const connected = await reviews.website(call, w, {
    platform: "shopify",
    site: store,
    login: s.login,
  });
  const row = async (id: string) =>
    one("SELECT * FROM reviews WHERE id=$1", [id]);
  const approve = async (id: string) => {
    await reviews.act(call, w, { id, action: "approve", version: 1 });
    return id;
  };
  const base = { campaign: cid, revision: 1, target: null };
  const target = {
    platform: "shopify",
    site: store,
    author: connected.author,
    category: connected.categories[0],
    tag: null,
  };
  await expect(
    reviews.start(call, w, {
      ...base,
      slot: at("WordPress"),
      target: { ...target, category: null },
    }),
  ).rejects.toMatchObject({ status: 403 });
  const article = await approve(
    (
      await reviews.start(call, w, {
        ...base,
        slot: at("WordPress"),
        target,
      })
    ).id,
  );
  const account = { network: "threads", id: "55", name: "@harbor" };
  await expect(
    reviews.start(call, w, {
      ...base,
      slot: at("Threads"),
      channel: { ...account, id: "56" },
    }),
  ).rejects.toThrow(/Select the connected Threads account/);
  const post = await approve(
    (
      await reviews.start(call, w, {
        ...base,
        slot: at("Threads"),
        channel: account,
        article: at("WordPress"),
      })
    ).id,
  );
  // The article exists on the store as a draft before it can get a time.
  await reviews.act(call, w, {
    id: article,
    action: "draft",
    version: 2,
    auth: { mode: "site", user: "", password: "" },
  });
  expect((await row(article)).delivery).toMatchObject({ status: "draft" });
  expect(s.articles).toHaveLength(1);
  expect(s.articles[0].isPublished).toBe(false);
  const plans = [];
  for (const id of [article, post])
    plans.push({ id, revision: (await row(id)).version });
  await calendar.change(call, w, { action: "schedule", items: plans });
  const today = new Date();
  const seen = await calendar.read(call, w, {
    from: today.toISOString().slice(0, 10),
    to: new Date(today.getTime() + 40 * 86400000).toISOString().slice(0, 10),
  });
  expect(seen.items.filter((i) => [article, post].includes(i.review))).toEqual([
    expect.objectContaining({ destination: expect.any(String) }),
    expect.objectContaining({ destination: expect.any(String) }),
  ]);
  const now = async (review: string) =>
    one(
      "SELECT p.*,o.next_attempt FROM publications p JOIN outbox o ON o.publication_id=p.id WHERE p.review_id=$1",
      [review],
    );
  const tick = async (review: string) => {
    await admin.query(
      "UPDATE publications SET due_utc=now()-interval '1 second' WHERE review_id=$1",
      [review],
    );
    await admin.query(
      "UPDATE outbox o SET next_attempt=now()-interval '1 second' FROM publications p WHERE p.id=o.publication_id AND p.review_id=$1",
      [review],
    );
    for (const job of await claim(w)) await processDelivery(job);
    return now(review);
  };
  // The post waits for the article, then for its page.
  expect((await tick(post)).status).toBe("waiting_dependency");
  vi.stubGlobal("fetch", shopFetch);
  expect(await tick(article)).toMatchObject({ status: "confirmed" });
  expect(s.articles[0].isPublished).toBe(true);
  const { remote } = (await row(article)).delivery;
  expect(remote).toMatchObject({ hidden: true });
  const calls = network(() => ({ id: "p1" }));
  fixture.opens = false;
  expect((await tick(post)).reason).toMatch(/does not open/);
  expect(calls).toEqual([]);
  fixture.opens = true;
  expect(await tick(post)).toMatchObject({
    status: "confirmed",
    receipt: {
      page: { id: "55", name: "@harbor", simulated: false },
      permalink: "https://www.threads.com/@harbor/post/p1",
    },
  });
  expect(calls.filter((c) => c.endsWith("/threads_publish"))).toHaveLength(1);
  // The link leads to the article and carries the tracking code of this post.
  const { code } = await one(
    "SELECT code FROM tracking_links WHERE review_id=$1",
    [post],
  );
  const link = new URL(posted.split(/\s/).at(-1)!);
  expect(link.origin + link.pathname).toBe(remote.link);
  expect(link.searchParams.get("utm_content")).toBe(code);
  const checked = await reviews.verifyChannel(call, w, {
    id: post,
    version: (await row(post)).version,
  });
  expect(checked).toBeTruthy();
  expect(calls.filter((c) => c.endsWith("/threads_publish"))).toHaveLength(1);
}, 60000);
const start = Date.now() - 86400000,
  iso = (at: number) => new Date(at).toISOString();
function message(type: string, data: object, at: number, key?: string) {
  const raw = Buffer.from(
    JSON.stringify({
      type,
      timestamp: iso(at),
      data: { customer: { external_id: w }, ...data },
    }),
  );
  const id = "msg_" + randomUUID(),
    sent = String(Math.floor(Date.now() / 1000));
  const head: Record<string, string> = {
    "webhook-id": id,
    "webhook-timestamp": sent,
    "webhook-signature":
      "v1," +
      createHmac("sha256", Buffer.from(key ?? flags.POLAR_WEBHOOK_SECRET))
        .update(id + "." + sent + ".")
        .update(raw)
        .digest("base64"),
  };
  return {
    rawBody: raw,
    get: (name: string) => head[name],
  } as unknown as RawBodyRequest<Request>;
}
it("activates a paid plan once from a signed message", async () => {
  live();
  fixture.actor = owner;
  const api = documented(new Billing()),
    req = {} as Request;
  const sub = {
    id: "sub-1",
    status: "active",
    created_at: iso(start),
    modified_at: iso(start),
    current_period_start: iso(start),
    current_period_end: iso(start + 31 * 86400000),
    cancel_at_period_end: false,
    product_id: "agency-id",
  };
  const order = {
    id: randomUUID(),
    created_at: iso(start),
    total_amount: 14900,
    currency: "usd",
    invoice_number: "GP-7",
    billing_reason: "subscription_create",
    subscription: sub,
  };
  const paid = message("order.paid", order, start);
  await expect(api.polar(message("order.paid", order, start, "wrong")))
    .rejects // a stranger
    .toMatchObject({ status: 403 });
  expect(await api.read(req, w)).toMatchObject({
    online: true,
    sandbox: false,
    subscribed: false,
  });
  expect(await api.polar(paid)).toEqual({ result: "applied" });
  expect(await api.polar(paid)).toEqual({ result: "duplicate" });
  expect(await api.read(req, w)).toMatchObject({
    subscribed: true,
    state: { plan: "agency", status: "active" },
  });
  const { events } = await one(
    "SELECT count(*)::int AS events FROM billing_events WHERE workspace_id=$1",
    [w],
  );
  expect(events).toBe(1);
  // A second plan next to the first one would charge twice.
  await expect(api.buy(req, w, { plan: "solo" })).rejects.toThrow(/already/);
  // The local test actions stay closed on a live server.
  await expect(
    api.update(req, w, { action: "checkout", plan: "solo", sequence: 1 }),
  ).rejects.toMatchObject({ status: 403 });
  fixture.actor = editor;
  await expect(api.manage(req, w)).rejects.toMatchObject({ status: 403 });
  fixture.actor = owner;
  vi.stubGlobal("fetch", async () =>
    Response.json({ customer_portal_url: "https://polar.sh/p/1" }),
  );
  expect(await api.manage(req, w)).toEqual({ url: "https://polar.sh/p/1" });
  live({ BILLING_LIVE: "false" });
  await expect(api.polar(paid)).rejects.toMatchObject({ status: 404 });
});
it("lets an owner pay and disconnect after the plan has ended", async () => {
  live();
  await admin.query(
    "UPDATE workspaces SET created_at=now()-interval '60 days' WHERE workspace_id=$1",
    [other],
  );
  await as(rival, other, (tx) =>
    saveGrant(tx, other, "threads", rival, grant()),
  );
  fixture.actor = rival;
  const billing = documented(new Billing()),
    api = documented(new Channels());
  const at = (path: string, method = "POST") => ({ path, method }) as Request;
  const root = "/v1/workspaces/" + other + "/billing",
    channel = "/v1/channels/" + other + "/threads";
  expect((await billing.read(at(root), other)).readonly).toBe(true);
  vi.stubGlobal("fetch", async () =>
    Response.json({ url: "https://polar.sh/checkout/1" }, { status: 201 }),
  );
  expect(
    await billing.buy(at(root + "/checkout"), other, { plan: "solo" }),
  ).toEqual({ url: "https://polar.sh/checkout/1" });
  // Without a subscription there is nothing to manage, but no closed door.
  await expect(billing.manage(at(root + "/portal"), other)).rejects.toThrow(
    /no subscription yet/,
  );
  await expect(
    api.start(at(channel + "/start"), other, "threads", {}),
  ).rejects.toThrow(/Read-only/);
  const state = async () => (await api.read(at(channel, "GET"), other)).threads;
  const { revision } = await state();
  await expect(
    api.change(at(channel), other, "threads", { action: "check", revision }),
  ).rejects.toThrow(/Read-only/);
  await api.change(at(channel), other, "threads", {
    action: "disconnect",
    revision,
  });
  expect((await state()).health).toBe("Disconnected");
});
it("counts a lead from a form tool once", async () => {
  live();
  fixture.actor = owner;
  const { form } = await documented(new Insights()).key({} as Request, w, {
    replace: false,
  });
  const [, scope, key] = /\/v1\/forms\/([^/]+)\/([^/]+)$/.exec(form)!;
  expect(scope).toBe(w);
  const link = documented(new FormLink());
  const send = (body: string, k = key!, at: string = w) =>
    link.receive(
      { rawBody: Buffer.from(body) } as RawBodyRequest<Request>,
      at,
      k,
      { name: body.slice(5) },
    );
  const first = await send("name=Ana");
  expect(first.status).not.toBe("duplicate");
  expect(await send("name=Ana")).toEqual({ status: "duplicate" });
  expect((await send("name=Ben")).status).not.toBe("duplicate");
  for (const [k, at] of [
    ["wrong", w],
    [key!, other],
    [key!, "nonsense"],
  ] as [string, string][])
    await expect(send("x", k, at)).rejects.toMatchObject({ status: 404 });
  const rows = (
    await admin.query("SELECT * FROM conversion_events WHERE workspace_id=$1", [
      w,
    ])
  ).rows;
  expect(rows).toHaveLength(2);
  expect(JSON.stringify(rows)).not.toContain("Ana");
});
