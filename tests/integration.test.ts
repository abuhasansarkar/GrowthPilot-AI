import { apiDocument } from "../apps/api/openapi";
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
it("documents the authentication and replay policy without duplicate headers", () => {
  const { paths } = apiDocument(app);
  const header = (path: string) =>
    paths[path]?.post?.parameters?.filter(
      (p) =>
        "in" in p &&
        p.in === "header" &&
        p.name.toLowerCase() === "idempotency-key",
    ) ?? [];
  expect(header("/v1/crm-receiver")).toEqual([
    expect.objectContaining({ required: true }),
  ]);
  for (const path of [
    "/v1/sessions",
    "/v1/sessions/verify",
    "/v1/sessions/browser",
    "/v1/shared-reports",
    "/v1/billing/webhook",
    "/v1/billing/stripe",
    "/v1/workspaces/{wid}/inbox/webhook",
  ])
    expect(header(path), path).toEqual([]);
  expect(header("/v1/workspaces")).toEqual([
    expect.objectContaining({ required: false }),
  ]);
  expect(paths["/v1/workspaces"]?.post?.security).toEqual([{ bearer: [] }]);
  expect(paths["/v1/sessions"]?.post?.security).toBeUndefined();
  expect(paths["/v1/billing/stripe"]?.post?.security).toBeUndefined();
});
it("documents every HTTP success with its actual status and media type", () => {
  const { paths } = apiDocument(app);
  const gaps: string[] = [];
  let total = 0;
  for (const [path, methods] of Object.entries(paths)) {
    for (const method of ["get", "post", "patch", "delete", "put"] as const) {
      const op = methods[method];
      if (!op) continue;
      total++;
      const names = (op.parameters ?? []).flatMap((p) =>
        "in" in p
          ? [p.in + ":" + (p.in === "header" ? p.name.toLowerCase() : p.name)]
          : [],
      );
      if (names.length !== new Set(names).size)
        gaps.push(method + " " + path + " duplicate parameters");
      expect(op.responses.default).toHaveProperty(
        "$ref",
        "#/components/responses/ApiError",
      );
      for (const [, name] of path.matchAll(/\{(\w+)\}/g))
        if (
          !op.parameters?.some(
            (p) =>
              "in" in p && p.in === "path" && p.name === name && p.required,
          )
        )
          gaps.push(method + " " + path + " missing " + name);

      // The same address is a page in a browser and a button in a mail program.
      const button = path === "/v1/email-choice/{workspace}/{id}/{token}";
      const redirect =
        path.endsWith("/callback") || (button && method === "get");
      const code = redirect
        ? "303"
        : path.endsWith("/scans")
          ? "202"
          : method === "post" &&
              ![
                "/v1/billing/webhook",
                "/v1/billing/stripe",
                "/v1/emails",
                "/v1/events/{wid}",
                "/v1/forms/{wid}/{key}",
                "/v1/quote/{key}",
                "/v1/stop-emails",
                "/v1/workspaces/{wid}/insights/demo",
                "/v1/email-choice/{workspace}/{id}/{token}",
              ].includes(path)
            ? "201"
            : "200";
      const response = op.responses[code];
      const mime = /\/(image\.jpg|leads\/\{id\}\/photo)$/.test(path)
        ? "image/jpeg"
        : path.endsWith("/image") || path.endsWith("/studio/render")
          ? "image/png"
          : /\/(insights|leads)\/export$/.test(path)
            ? "text/csv"
            : path.endsWith("/studio/demo/{kind}")
              ? "text/plain"
              : "application/json";
      const label = method + " " + path + " " + code;
      if (!response || !("description" in response)) {
        gaps.push(label);
        continue;
      }
      if (redirect) {
        if (!response.headers?.Location || response.content) gaps.push(label);
        continue;
      }
      const schema = response.content?.[mime]?.schema;
      if (!schema || !Object.keys(schema).length) gaps.push(label + " " + mime);
      if (mime.startsWith("image/"))
        expect(schema, label).toMatchObject({
          type: "string",
          format: "binary",
        });
    }
  }
  expect(total).toBeGreaterThanOrEqual(149);
  expect(gaps).toEqual([]);
});
it("documents successful private workflow, inbox, follow-up and CRM responses", () => {
  const { paths } = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().build(),
  );
  expect(
    paths["/v1/workspaces/{wid}/portal"]?.get?.responses?.["200"],
  ).toHaveProperty("content.application/json.schema");
  for (const name of [
    "journeys",
    "journeys/mine",
    "automation",
    "inbox",
    "followups",
    "crm",
  ]) {
    const path = paths["/v1/workspaces/{wid}/" + name];
    expect(path?.get?.responses?.["200"], name).toHaveProperty(
      "content.application/json.schema",
    );
    expect(path?.post?.responses?.["201"], name).toHaveProperty(
      "content.application/json.schema",
    );
  }
  for (const path of [
    "/v1/email-choice",
    "/v1/crm-receiver",
    "/v1/workspaces/{wid}/inbox/webhook",
  ])
    expect(paths[path]?.post?.responses?.["201"], path).toHaveProperty(
      "content.application/json.schema",
    );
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
    "/v1/workspaces/{wid}/billing/start",
  ]);
  for (const [url, path] of Object.entries(paths)) {
    for (const op of [path.post, path.patch, path.put]) {
      if (!op) continue;
      if (empty.delete(url)) {
        expect(op.requestBody).toBeUndefined();
        continue;
      }
      const media = /\/(assets|logo|photo-posts)$/.test(url)
        ? ["multipart/form-data"]
        : url.startsWith("/v1/email-choice/")
          ? ["multipart/form-data", "application/x-www-form-urlencoded"]
          : ["application/json"];
      expect(op.requestBody, url).toMatchObject({
        required: true,
        content: Object.fromEntries(
          media.map((type) => [type, { schema: expect.any(Object) }]),
        ),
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
    ["/v1/billing/stripe", ["stripe-signature"]],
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
