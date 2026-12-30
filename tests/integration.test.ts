import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import "dotenv/config";
import { beforeAll, afterAll, it, expect } from "vitest";
import { NestFactory } from "@nestjs/core";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { Queue, Worker, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { reserveExtraction } from "../apps/api/budget";
import { AppModule } from "../apps/api/app";
import { db, readWorkspace } from "../packages/db";
import { ids } from "../packages/contracts";
import { demos } from "../packages/evals/fixtures";
let app: INestApplication;
beforeAll(async () => {
  app = await NestFactory.create(AppModule, { logger: false });
  await app.init();
});
afterAll(async () => {
  await app.close();
});
it("describes and returns the public JSON contracts", async () => {
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  for (const path of [
    "/health",
    "/ready",
    "/v1/demo/{slug}",
    "/v1/destinations",
  ]) {
    expect(doc.paths[path]?.get?.responses?.["200"]).toHaveProperty(
      "content.application/json.schema",
    );
  }
  const response = await request(app.getHttpServer())
    .get("/v1/destinations")
    .expect(200);
  expect(response.body).toHaveLength(7);
  for (const channel of response.body)
    expect(channel).toEqual({
      name: expect.any(String),
      connected: false,
      mode: "preview only",
    });
});
it("documents every request body, signed input and bodyless command", () => {
  const { paths } = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().build(),
  );
  const empty = new Set([
    "/v1/workspaces/{wid}/sites/{id}/verify",
    "/v1/workspaces/{wid}/reviews/wordpress/disconnect",
    "/v1/workspaces/{wid}/billing/portal",
  ]);
  for (const [url, path] of Object.entries(paths)) {
    for (const op of [path.post, path.patch, path.put]) {
      if (!op) continue;
      if (empty.delete(url)) {
        expect(op.requestBody).toBeUndefined();
        continue;
      }
      const media = /\/(assets|logo)$/.test(url)
        ? "multipart/form-data"
        : "application/json";
      expect(op.requestBody, url).toMatchObject({
        required: true,
        content: { [media]: { schema: expect.any(Object) } },
      });
    }
  }
  expect(empty.size).toBe(0);
  const root = "/v1/workspaces/{wid}/";
  expect(paths[root + "client-pilot"]?.post?.requestBody).toMatchObject({
    content: {
      "application/json": {
        schema: { properties: { people: { minItems: 5, maxItems: 5 } } },
      },
    },
  });
  for (const [url, headers] of [
    [root + "inbox/webhook", ["x-gp-time", "x-gp-signature"]],
    [
      "/v1/billing/webhook",
      ["webhook-id", "webhook-timestamp", "webhook-signature"],
    ],
  ] as const)
    expect(paths[url]?.post?.parameters).toEqual(
      expect.arrayContaining(
        headers.map((name) =>
          expect.objectContaining({ in: "header", required: true, name }),
        ),
      ),
    );
});
it("reports liveness", async () => {
  await request(app.getHttpServer())
    .get("/health")
    .expect(200, { status: "alive" });
});
it("rejects unauthenticated workspace lists", async () => {
  await request(app.getHttpServer()).get("/v1/workspaces").expect(401);
});
it("does not disclose memberships without actor or workspace context", async () => {
  expect(await db.memberships.count()).toBe(0);
  expect(await db.invitations.count()).toBe(0);
});
it("refuses unauthenticated edits from a different origin", async () => {
  await request(app.getHttpServer())
    .post("/v1/workspaces")
    .set("Origin", "https://untrusted.invalid")
    .send({})
    .expect(403);
});
it.each(demos)("reads only %s", async (slug, name, city) => {
  const res = await request(app.getHttpServer())
    .get("/v1/demo/" + slug)
    .expect(200);
  expect(res.body).toMatchObject({ name, city });
  expect(JSON.stringify(res.body)).not.toContain(
    slug === "north" ? "Harbor" : "North Studio",
  );
});
it("denies unknown slugs", async () => {
  await request(app.getHttpServer()).get("/v1/demo/other").expect(404);
});
it("denies unscoped reads and clears pooled context", async () => {
  expect((await readWorkspace(ids.north))?.name).toBe("North Studio");
  expect(await db.workspace.findMany()).toEqual([]);
  expect(
    await db.$queryRaw`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`,
  ).toEqual([{ rolsuper: false, rolbypassrls: false }]);
});
it("enforces RLS on an explicit foreign id", async () => {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.workspace_id',${ids.north},true)`;
    expect(
      await tx.workspace.findUnique({ where: { id: ids.harbor } }),
    ).toBeNull();
    expect(await tx.workspace.count()).toBe(1);
  });
});
it("completes a Redis job", async () => {
  const connection = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: null,
  });
  const name = "test-" + crypto.randomUUID();
  const q = new Queue(name, { connection }),
    events = new QueueEvents(name, { connection }),
    worker = new Worker(name, async () => "pong", { connection });
  try {
    await events.waitUntilReady();
    const job = await q.add("probe", {});
    expect(await job.waitUntilFinished(events, 5000)).toBe("pong");
  } finally {
    await worker.close();
    await events.close();
    await q.obliterate();
    await q.close();
    connection.disconnect();
  }
}, 15000);

it("limits the last global model reservation across workspaces", async () => {
  const scope = "test-budget-" + crypto.randomUUID();
  const pair = await Promise.allSettled(
    ["one", "two"].map((id) => reserveExtraction(id, 2, scope)),
  );
  expect(pair.filter((v) => v.status === "fulfilled")).toHaveLength(1);
  await expect(reserveExtraction("three", 2, scope)).rejects.toThrow(/budget/);
  await expect(reserveExtraction("one", 0, scope)).rejects.toThrow(/budget/);
});
