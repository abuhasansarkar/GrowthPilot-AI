import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Pool } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { redis } from "../apps/api/limits";
import { PhotoPosts } from "../apps/api/photo-posts";
import type { PhotoPost } from "../packages/contracts/photo-post";
import { day, type Snapshot } from "../packages/contracts/planner";
import { pack } from "../packages/contracts/studio";
import { db } from "../packages/db";
import { documented } from "./documented";
import { website } from "./helpers";
const fixture = vi.hoisted(() => ({ actor: "" }));
vi.mock("../apps/api/identity", () => ({
  origin: "http://127.0.0.1:3000",
  visitor: () => "1",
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
const req = {} as Request,
  today = new Date().toISOString().slice(0, 10),
  wid = randomUUID(),
  owner = randomUUID(),
  editor = randomUUID(),
  viewer = randomUUID(),
  stranger = randomUUID();
const api = documented(new PhotoPosts());
const code = (e: { status?: number }) => e.status ?? e;
let source: string;
const as = <T>(who: string, run: () => T) => {
  fixture.actor = who;
  return run();
};
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [[owner, editor, viewer, stranger]],
  );
  const org = (
    await admin.query(
      "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
      [owner],
    )
  ).rows[0].id;
  await admin.query(
    "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id,cta,service) VALUES($1,'Harbor Wash','UTC','en-US',now(),$2,'/quote','Driveways')",
    [wid, org],
  );
  for (const [id, role] of [
    [owner, "owner"],
    [editor, "editor"],
    [viewer, "viewer"],
  ])
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3)",
      [wid, id, role],
    );
  await website(admin, wid);
  source = (
    await admin.query("SELECT id FROM brand_facts WHERE workspace_id=$1", [wid])
  ).rows[0].id;
});
afterAll(async () => {
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
});
const photo = (background: string) =>
  sharp({ create: { width: 1200, height: 900, channels: 3, background } })
    .withExif({ IFD3: { GPSLatitude: "51/1 30/1 0/1", GPSLatitudeRef: "N" } })
    .jpeg()
    .toBuffer()
    .then((buffer) => ({ buffer }));
const make = async (
  part: Partial<Record<keyof PhotoPost, unknown>> = {},
  files?: { buffer: Buffer }[],
) =>
  api.make(req, wid, files ?? [await photo("#456")], {
    post: JSON.stringify({
      source,
      cta: "/quote",
      channels: ["Google Business", "Facebook"],
      date: day(today, 1),
      time: "10:00",
      title: "Before and after: Driveway cleaning",
      text: "Before and after.\n\nSend a photo with your request.",
      alt: "A clean driveway",
      rights: true,
      ...part,
    }),
  });
const campaigns = async () =>
  (
    await admin.query(
      "SELECT count(*)::int AS n FROM campaigns WHERE workspace_id=$1",
      [wid],
    )
  ).rows[0].n as number;
it("offers only confirmed services and pages", async () => {
  expect(await as(editor, () => api.read(req, wid))).toEqual({
    sources: [{ id: source, value: "Driveway cleaning" }],
    ctas: ["/quote"],
    service: "Driveways",
    today,
  });
  expect(await as(viewer, () => api.read(req, wid)).catch(code)).toBe(403);
  expect(await as(stranger, () => api.read(req, wid)).catch(code)).toBe(404);
  expect(await as(viewer, () => make()).catch(code)).toBe(403);
});
it("makes one draft for each channel from two photos", async () => {
  const { id } = await as(owner, async () =>
    make({}, [await photo("#a02020"), await photo("#2040a0")]),
  );
  const { snapshot } = (
    await admin.query("SELECT snapshot FROM campaigns WHERE id=$1", [id])
  ).rows[0] as { snapshot: Snapshot };
  expect(
    snapshot
      .plan!.weeks.flatMap((w) => w.items)
      .map((i) => [i.channel, i.date]),
  ).toEqual([
    ["Facebook", day(today, 1)],
    ["Google Business", day(today, 2)],
  ]);
  const version = (
    await admin.query(
      "SELECT snapshot FROM studio_versions WHERE campaign_id=$1",
      [id],
    )
  ).rows[0];
  const { items, folder } = pack.parse(version.snapshot);
  expect(folder).toBe("Photos");
  for (const item of items)
    expect(item).toMatchObject({
      title: "Before and after: Driveway cleaning",
      cta: "https://harbor-wash.test/quote",
      graphic: { layout: "square", alt: "A clean driveway" },
    });
  const assets = (
    await admin.query(
      "SELECT id,rights,image FROM studio_assets WHERE campaign_id=$1",
      [id],
    )
  ).rows;
  expect(assets).toHaveLength(1);
  expect(assets[0]).toMatchObject({
    id: items[0]!.graphic!.photo,
    rights: true,
  });
  const meta = await sharp(assets[0].image).metadata();
  expect(meta).toMatchObject({ width: 1800, height: 1620 });
  expect(meta.exif).toBeUndefined();
  const ledger = (
    await admin.query(
      "SELECT units,reason FROM usage_ledger WHERE workspace_id=$1",
      [wid],
    )
  ).rows;
  expect(ledger).toEqual([{ units: 2, reason: "studio" }]);
});
it("saves nothing and charges nothing when something is wrong", async () => {
  const before = await campaigns();
  for (const [part, status] of [
    [{ text: "Only 99 dollars today" }, 400],
    [{ text: "We guarantee the result" }, 400],
    [{ title: "Visit www.other.test" }, 400],
    [{ source: randomUUID() }, 400],
    [{ cta: "/elsewhere" }, 400],
    [{ date: day(today, -1) }, 400],
    [{ date: day(today, 400) }, 400],
    [{ rights: false }, 400],
    [{ channels: ["Threads"], text: "x ".repeat(400) }, 400],
  ] as const)
    expect(
      await as(owner, () => make(part)).catch(code),
      JSON.stringify(part).slice(0, 60),
    ).toBe(status);
  expect(await as(owner, () => make({}, [])).catch(code)).toBe(400);
  expect(
    await as(owner, () => make({}, [{ buffer: Buffer.from("text") }])).catch(
      code,
    ),
  ).toBe(400);
  expect(
    await as(owner, () => api.make(req, wid, [], { post: "{" })).catch(code),
  ).toBe(400);
  expect(await campaigns()).toBe(before);
  const { rows } = await admin.query(
    "SELECT sum(units)::int AS n FROM usage_ledger WHERE workspace_id=$1",
    [wid],
  );
  expect(rows[0].n).toBe(2);
});
it("stops at the credit limit of the plan", async () => {
  let made = 0;
  for (let i = 0; i < 12; i++) {
    const status = await as(editor, () =>
      make({ channels: ["Facebook"] }),
    ).then(() => 201, code);
    if (status !== 201) {
      expect(status).toBe(403);
      break;
    }
    made++;
  }
  expect(made).toBe(10);
});
