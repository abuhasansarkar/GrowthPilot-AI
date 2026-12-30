import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { db, transaction } from "../packages/db";
import { change } from "../packages/db/billing";
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const roles = ["owner", "editor", "reviewer", "viewer"] as const;
const user = Object.fromEntries(
  [...roles, "stranger"].map((r) => [r, randomUUID()]),
);
const w = randomUUID(),
  other = randomUUID();
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [Object.values(user)],
  );
  for (const [id, payer] of [
    [w, user.owner],
    [other, user.stranger],
  ]) {
    await admin.query(
      "WITH org AS (INSERT INTO organizations(payer) VALUES($2) RETURNING id) INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) SELECT $1,'Tools fixture','UTC','en-US',now(),id FROM org",
      [id, payer],
    );
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,'owner')",
      [id, payer],
    );
  }
  for (const role of roles.slice(1))
    await admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3)",
      [w, user[role], role],
    );
});
afterAll(async () => {
  await admin.end();
  await db.$disconnect();
});
const as = <T>(
  who: string,
  run: Parameters<typeof transaction<T>>[2],
  workspace = w,
) => transaction(user[who]!, workspace, run);
it("keeps ideas inside the workspace and away from reviewers and viewers", async () => {
  const add = (who: string, workspace = w) =>
    as(
      who,
      (tx) =>
        tx.ideas.createMany({
          data: [
            { workspace_id: workspace, author: user[who]!, title: "Spring" },
          ],
        }),
      workspace,
    );
  await add("owner");
  await add("editor");
  for (const who of ["reviewer", "viewer", "stranger"])
    await expect(add(who)).rejects.toThrow(/row-level security/);
  for (const [who, count] of [
    ["owner", 2],
    ["editor", 2],
    ["reviewer", 0],
    ["viewer", 0],
    ["stranger", 0],
  ] as const)
    expect(await as(who, (tx) => tx.ideas.count())).toBe(count);
  // Another workspace cannot be reached by naming its row.
  expect(
    (await as("stranger", (tx) => tx.ideas.deleteMany({}), other)).count,
  ).toBe(0);
  await expect(
    as("owner", (tx) =>
      tx.ideas.updateMany({ data: { author: user.editor! } }),
    ),
  ).rejects.toThrow(/permission denied/);
});
it("lets only the owner edit the business profile", async () => {
  const rename = (who: string) =>
    as(who, (tx) =>
      tx.workspace.updateMany({ where: { id: w }, data: { name: who } }),
    );
  for (const who of ["editor", "reviewer", "viewer", "stranger"])
    expect((await rename(who)).count).toBe(0);
  expect((await rename("owner")).count).toBe(1);
  await expect(
    as("owner", (tx) =>
      tx.workspace.updateMany({
        where: { id: w },
        data: { organization_id: null },
      }),
    ),
  ).rejects.toThrow(/permission denied/);
});
it("records activity for every member and shows it only to the owner", async () => {
  for (const role of roles)
    await as(role, (tx) =>
      tx.access_events.createMany({
        data: [{ workspace_id: w, actor: user[role]!, action: "review_note" }],
      }),
    );
  const seen = (who: string, workspace = w) =>
    as(who, (tx) => tx.access_events.count(), workspace);
  expect(await seen("owner")).toBe(4);
  for (const who of ["editor", "reviewer", "viewer", "stranger"])
    expect(await seen(who)).toBe(0);
  expect(await seen("stranger", other)).toBe(0);
  await expect(
    as("owner", (tx) => tx.access_events.deleteMany({})),
  ).rejects.toThrow(/permission denied/);
});
it("withdraws a deletion request without touching the plan", async () => {
  const run = (action: "delete" | "keep") =>
    as("owner", (tx) =>
      change(tx, w, { action, sequence: 0 }, "key", user.owner!),
    );
  const requested = () =>
    as("owner", async (tx) => {
      const row = await tx.subscriptions.findUniqueOrThrow({
        where: { workspace_id: w },
      });
      return [!!row.deletion_requested, row.sequence];
    });
  await run("delete");
  expect(await requested()).toEqual([true, 0]);
  await run("keep");
  expect(await requested()).toEqual([false, 0]);
});
