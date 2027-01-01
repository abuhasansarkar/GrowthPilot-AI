import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { AppModule } from "../apps/api/app";
import { redis } from "../apps/api/limits";
import { configure } from "../apps/api/setup";
import { processScan } from "../apps/worker/scan";
import { costRef } from "../packages/contracts/economics";
import { day, type Snapshot } from "../packages/contracts/planner";
import {
  blocks,
  body,
  generate,
  lengthOf,
  limits,
  validatePack,
  type Pack,
} from "../packages/contracts/studio";
import { compile } from "../packages/providers/planner";
import { website } from "./helpers";
const fixture = vi.hoisted(() => ({
  actor: "",
  address: vi.fn(),
  records: vi.fn(),
}));
vi.mock("../apps/api/identity", async (load) => ({
  ...(await load<object>()),
  principal: async (req: { method?: string }) => ({
    id: fixture.actor,
    email: fixture.actor + "@example.test",
    sessionId: "session",
    createdAt: new Date(),
    twoFactorEnabled: true,
    checkWrite: req.method !== "GET",
    headers: new Headers(),
  }),
}));
// Names are answered here, so no test depends on the network.
vi.mock("node:dns/promises", async (load) => ({
  ...(await load<object>()),
  resolve4: fixture.address,
  Resolver: class {
    resolveTxt = fixture.records;
  },
}));
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const w = randomUUID(),
  owner = randomUUID(),
  root = "/v1/workspaces/" + w;
let app: NestExpressApplication, campaign: string, snapshot: Snapshot;
const http = () => request(app.getHttpServer());
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  fixture.actor = owner;
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") VALUES($1,'Demo',$2,true,true)`,
    [owner, owner + "@example.test"],
  );
  await admin.query(
    "WITH o AS (INSERT INTO organizations(payer) VALUES($2) RETURNING id) INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id,cta) SELECT $1,'Resilience','UTC','en-US',now(),id,'/quote' FROM o",
    [w, owner],
  );
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
    [w, owner],
  );
  // The largest plan: 28 posts, four of them articles.
  const made = await website(admin, w, "WordPress");
  campaign = made.campaign;
  const brief = {
    ...made.brief,
    WordPress: 4,
    Facebook: 12,
    LinkedIn: 12,
    frequency: 7,
    budget: 28,
    days: [0, 1, 2, 3, 4, 5, 6],
  };
  const { rows } = await admin.query(
    "SELECT snapshot FROM campaigns WHERE id=$1",
    [campaign],
  );
  snapshot = {
    ...rows[0].snapshot,
    brief,
    plan: compile(
      brief,
      [
        {
          id: brief.source,
          value: "Driveway cleaning",
          revision: 1,
          url: "https://harbor-wash.test/driveways",
          audit: [],
        },
      ],
      ["/quote"],
    ),
  };
  await admin.query("UPDATE campaigns SET snapshot=$2 WHERE id=$1", [
    campaign,
    snapshot,
  ]);
  app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    rawBody: true,
  });
  configure(app);
  await app.init();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await app.close();
  await admin.end();
});
// A Bangla letter needs three bytes, so this is the largest pack that people write.
const sentence =
  "কাজ শুরুর আগে প্রতিটি ধাপ বুঝিয়ে বলা হয় এবং শেষে জায়গাটি পরিষ্কার রাখা হয়।";
function fullPack(): Pack {
  return {
    items: snapshot
      .plan!.weeks.flatMap((x) => x.items)
      .map((_, i) => {
        const item = generate(snapshot, i);
        let text = body(item);
        const fits = (t: string) =>
          lengthOf({ ...item, blocks: blocks(t) }) <= limits[item.channel];
        while (fits(text + " " + sentence)) text += " " + sentence;
        return { ...item, blocks: blocks(text) };
      }),
    tags: "",
    folder: "Drafts",
    ideas: "",
  };
}
it("saves a content pack that is as long as its own rules allow", async () => {
  const studio = root + "/campaigns/" + campaign + "/studio";
  const pack = fullPack();
  expect(validatePack(pack, snapshot)).toBe("");
  const data = { revision: 0, campaignRevision: 1, snapshot: pack };
  expect(Buffer.byteLength(JSON.stringify(data))).toBeGreaterThan(250000);
  const saved = await http().post(studio).send(data).expect(201);
  expect(saved.body.snapshot).toEqual(pack);
  // A limit stays, and it says what to do.
  const { body: refused } = await http()
    .post(studio)
    .send({ ...data, ideas: "x".repeat(1100000) })
    .expect(413);
  expect(refused).toMatchObject({ code: "too_large", retryable: false });
  expect(refused.message).toContain("too large");
});
it("imports 300 ad costs with long campaign names", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const rows = Array.from({ length: 300 }, (_, i) => {
    const date = day(today, -1 - Math.floor(i / 10)),
      label = ("Campaign " + (i % 10) + " ").padEnd(160, "homeowners ").trim();
    return {
      ref: costRef("Google Ads", date, label),
      day: date,
      platform: "Google Ads",
      market: "B2C",
      campaign,
      label,
      currency: "USD",
      amount: 12345,
      impressions: 12345,
      clicks: 321,
    };
  });
  const { body: checked } = await http()
    .post(root + "/economics/preview")
    .send(rows)
    .expect(201);
  await http()
    .post(root + "/economics")
    .send({ rows, expires: checked.expires, signature: checked.signature })
    .expect(201);
});
it.each([
  ["demo", "true"],
  ["live", "false"],
])("keeps every page readable without Redis in %s mode", async (_, demo) => {
  vi.stubEnv("DEMO_ENABLED", demo);
  vi.stubEnv("TOKEN_KEY", randomBytes(32).toString("base64"));
  vi.spyOn(redis, "get").mockRejectedValue(
    Error("Stream isn't writeable and enableOfflineQueue options is false"),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
  const seen = [];
  for (const path of [
    root + "/overview",
    root + "/reviews",
    root + "/calendar?from=2026-12-01&to=2026-12-31",
    "/v1/facebook/" + w,
    "/v1/channels/" + w,
    "/v1/google-search/" + w,
  ])
    seen.push([path, (await http().get(path)).status]);
  expect(seen.filter(([, status]) => status !== 200)).toEqual([]);
});
const fault = (code: string) => Object.assign(Error(code), { code });
async function verifiedSite(verified = true) {
  const { rows } = await admin.query(
    "INSERT INTO sites(workspace_id,url,locale,challenge,verified_at) VALUES($1,$2,'en-US','x',CASE WHEN $3 THEN now() END) RETURNING id",
    [w, "https://" + randomUUID() + ".growthpilot-fixture.com/", verified],
  );
  const id = rows[0].id as string;
  return {
    id,
    read: async () =>
      (
        await admin.query(
          "SELECT verified_at IS NOT NULL AS verified,reason FROM sites WHERE id=$1",
          [id],
        )
      ).rows[0] as { verified: boolean; reason: string | null },
    scan: async () => {
      const { rows } = await admin.query(
        "INSERT INTO crawl_runs(workspace_id,site_id,actor,source,consent_at,status) VALUES($1,$2,$3,'x',now(),'queued') RETURNING id",
        [w, id, owner],
      );
      await processScan({ workspace: w, run: rows[0].id, actor: owner });
      return (
        await admin.query("SELECT status,reason FROM crawl_runs WHERE id=$1", [
          rows[0].id,
        ])
      ).rows[0];
    },
    verify: () => http().post(root + "/sites/" + id + "/verify"),
  };
}
it("keeps a verified website while it does not answer", async () => {
  vi.stubEnv("DEMO_ENABLED", "false");
  fixture.address.mockRejectedValue(fault("ETIMEOUT"));
  fixture.records.mockRejectedValue(fault("ETIMEOUT"));
  const site = await verifiedSite();
  expect(await site.scan()).toMatchObject({
    status: "failed",
    reason: expect.stringContaining("Connection failed"),
  });
  expect(await site.read()).toMatchObject({ verified: true });
  const { body: answer } = await site.verify().expect(400);
  expect(answer.message).toContain("still verified");
  expect(await site.read()).toMatchObject({ verified: true });
  // Without an earlier proof an outage proves nothing either.
  const fresh = await verifiedSite(false);
  const refused = await fresh.verify().expect(400);
  expect(refused.body.message).not.toContain("still verified");
  expect(await fresh.read()).toMatchObject({ verified: false });
});
it("ends the verification when the proof is really gone", async () => {
  vi.stubEnv("DEMO_ENABLED", "false");
  // The domain now leads to a private address, and its DNS record is gone.
  fixture.address.mockResolvedValue(["10.0.0.5"]);
  fixture.records.mockRejectedValue(fault("ENODATA"));
  const scanned = await verifiedSite(),
    checked = await verifiedSite();
  await scanned.scan();
  expect(await scanned.read()).toMatchObject({
    verified: false,
    reason: expect.stringContaining("Private or reserved address"),
  });
  await checked.verify().expect(400);
  expect(await checked.read()).toMatchObject({ verified: false });
});
