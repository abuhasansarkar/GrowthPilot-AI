import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Pool } from "pg";
import { it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { db } from "../packages/db";
import { redis } from "../apps/api/limits";
import { assistCampaign } from "../apps/api/engine";
import { website } from "./helpers";
const fixture = vi.hoisted(() => ({ actor: "", quota: vi.fn() }));
vi.mock("../apps/api/identity", () => ({
  principal: async () => ({
    id: fixture.actor,
    createdAt: new Date(),
    twoFactorEnabled: true,
    checkWrite: true,
  }),
}));
vi.mock("../apps/api/budget", () => ({
  dailyCap: () => 20,
  reserveExtraction: fixture.quota,
}));
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const wid = randomUUID(),
  owner = randomUUID(),
  editor = randomUUID(),
  viewer = randomUUID();
let cid: string;
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [[owner, editor, viewer]],
  );
  await admin.query(
    "WITH org AS (INSERT INTO organizations(payer) VALUES($2) RETURNING id) INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id,cta) SELECT $1,'Assistant','UTC','en-US',now(),id,'/quote' FROM org",
    [wid, owner],
  );
  await admin.query(
    "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner'),($1,$3,'editor'),($1,$4,'viewer')",
    [wid, owner, editor, viewer],
  );
  cid = (await website(admin, wid)).campaign;
});
afterAll(async () => {
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fixture.quota.mockReset();
});
const invoke = (mode = "model", focus = "educate") =>
  assistCampaign({} as Request, wid, cid, {
    revision: 1,
    task: { kind: "strategy" },
    focus,
    mode,
  });
const stub = () => {
  fixture.actor = owner;
  const fetch = vi.fn(async () =>
    Response.json({
      status: "completed",
      usage: { input_tokens: 42, output_tokens: 16 },
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({
                goals: ["Learn", "Consider", "Compare", "Contact"],
                rationale: "Help the reader decide.",
              }),
            },
          ],
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("MARKETING_AI_LIVE", "true");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  return fetch;
};
it("uses one provider call and quota reservation for an identical request", async () => {
  const fetch = stub();
  expect(await invoke()).toMatchObject({
    mode: "model",
    cached: false,
    result: { kind: "strategy" },
  });
  expect(await invoke()).toMatchObject({ cached: true });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fixture.quota).toHaveBeenCalledTimes(1);
  const logs = await admin.query(
    "SELECT target FROM access_events WHERE workspace_id=$1 AND action='campaign_assistant'",
    [wid],
  );
  expect(logs.rows).toHaveLength(2);
  expect(JSON.stringify(logs.rows)).not.toContain("Driveway cleaning");
});
it("allows editors only local suggestions and blocks viewers entirely", async () => {
  const fetch = stub();
  fixture.actor = editor;
  await expect(invoke()).rejects.toMatchObject({ status: 403 });
  expect((await invoke("local")).mode).toBe("local");
  fixture.actor = viewer;
  await expect(invoke("local")).rejects.toMatchObject({ status: 403 });
  expect(fetch).not.toHaveBeenCalled();
});
it("uses approved locked memory, drops rejected facts and separates edited cache keys", async () => {
  const fetch = stub();
  for (const [value, state, locked] of [
    ["Local families", "approved", true],
    ["Other buyers", "approved", false],
    ["Rejected", "rejected", false],
  ]) {
    await admin.query(
      "INSERT INTO brand_facts(workspace_id,page_id,field,value,original,state,locked) SELECT workspace_id,page_id,'audience',$2,$2,$3,$4 FROM brand_facts WHERE workspace_id=$1 AND field='offer' LIMIT 1",
      [wid, value, state, locked],
    );
  }
  expect((await invoke("local")).memory.brandAudience).toBe("Local families");
  const edit = (request: string) =>
    assistCampaign({} as Request, wid, cid, {
      revision: 1,
      task: { kind: "strategy" },
      focus: "educate",
      mode: "model",
      turns: [{ request, previous: "Prior suggestion" }],
    });
  await edit("Make it shorter");
  await edit("Make it shorter");
  await edit("More detail");
  expect(fetch).toHaveBeenCalledTimes(2);
  await expect(edit("Send to owner@example.test")).rejects.toMatchObject({
    status: 400,
  });
  expect(fixture.quota).toHaveBeenCalledTimes(2);
  await admin.query(
    "UPDATE brand_facts SET state='rejected',locked=false WHERE workspace_id=$1 AND field='audience' AND locked",
    [wid],
  );
  expect((await invoke("local")).memory.brandAudience).toBe("Other buyers");
});
it("rejects a stale model reply after the campaign changes", async () => {
  const fetch = stub();
  const send = fetch.getMockImplementation()!;
  fetch.mockImplementationOnce(async () => {
    await admin.query(
      "UPDATE campaigns SET revision=revision+1 WHERE id=$1 AND workspace_id=$2",
      [cid, wid],
    );
    return send();
  });
  await expect(invoke("model", "compare")).rejects.toMatchObject({
    status: 409,
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});
