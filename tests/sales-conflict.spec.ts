import { test, expect } from "@playwright/test";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import {
  create,
  register,
  email,
  headers,
  root,
  origin,
  website,
} from "./helpers";
import { book, summarize } from "../packages/contracts/sales";
test("owner changes are versioned, campaigns are scoped and lost sales cannot receive payments", async ({
  page: p,
}) => {
  test.setTimeout(80000);
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  await register(p, email(), randomUUID());
  const wid = await create(p, "Hillside Studio", "London");
  const other = await create(p, "Nearby Studio", "London");
  const pool = new Pool({
    connectionString: process.env.MIGRATION_DATABASE_URL,
  });
  const { campaign } = await website(pool, wid).finally(() => pool.end());
  const path = root + "/" + wid + "/sales",
    foreign = root + "/" + other + "/sales";
  const post = (data: object, url = path) =>
    p.request.post(url, { headers, data });
  const read = async () => book.parse(await (await p.request.get(path)).json());
  expect((await read()).campaigns.some((c) => c.id === campaign)).toBe(true);
  const profile = {
    action: "create",
    segment: "B2B",
    id: randomUUID(),
    name: "Hilltop",
    decision: "Buyer",
    email: null,
    due: null,
    blocked: false,
  };
  expect((await post(profile)).status()).toBe(201);
  const edit = {
    name: "Cedar",
    decision: "Operations",
    email: null,
    due: null,
    blocked: false,
    action: "edit",
    id: profile.id,
    revision: 1,
  };
  const edits = await Promise.all([post(edit), post({ ...edit, name: "Bay" })]);
  expect(edits.map((r) => r.status()).sort()).toEqual([201, 409]);
  expect(
    (await post({ action: "erase", id: profile.id, revision: 1 })).status(),
  ).toBe(409);
  const day = "2026-01-01",
    sale = {
      action: "open",
      customer: profile.id,
      ref: "BIZ",
      title: "Example",
      campaign,
      day,
      currency: "USD",
      value: 12000,
    };
  const foreignId = randomUUID();
  expect((await post({ ...profile, id: foreignId }, foreign)).status()).toBe(
    201,
  );
  expect((await post({ ...sale, customer: foreignId }, foreign)).status()).toBe(
    400,
  );
  expect((await post(sale)).status()).toBe(201);
  const deal = (await read()).sales[0]!;
  const close = {
    action: "advance",
    id: deal.id,
    revision: 1,
    stage: "Lost",
    day,
    reason: "Timing",
  };
  expect((await post({ ...close, reason: null })).status()).toBe(409);
  expect((await post(close)).status()).toBe(201);
  expect(
    (await post({ ...close, stage: "Qualified", reason: null })).status(),
  ).toBe(409);
  expect(
    (
      await post({
        action: "record",
        sale: sale.ref,
        ref: "P1",
        kind: "payment",
        amount: 100,
        day,
        currency: "USD",
      })
    ).status(),
  ).toBe(409);
  const result = await read();
  expect(result.sales[0]).toMatchObject({
    revision: 2,
    campaign,
    history: [{ stage: "New" }, { stage: "Lost", reason: "Timing" }],
  });
  expect(summarize(result, "B2B", "2026-01").month.net).toBe(0);
});
