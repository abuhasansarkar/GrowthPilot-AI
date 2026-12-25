import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { day } from "../../packages/contracts/planner";
import { asOwner } from "../../packages/db/delivery";
import { queueInsights, weekly } from "../../packages/db/insights";
import { settings } from "../../packages/providers";
import { unseal } from "../../packages/providers/facebook";
import {
  google,
  SearchError,
  searchToday,
  simulated,
  type Metric,
  type Source,
} from "../../packages/providers/search";
import type { Task } from "./automation";
type Tx = Prisma.TransactionClient;
type Row = NonNullable<
  Awaited<ReturnType<Tx["search_connections"]["findUnique"]>>
>;
const text = (value: Date) => value.toISOString().slice(0, 10);
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
// Each task imports at most a week, well inside its lease.
const chunk = 7;
export async function open(row: Row): Promise<Source> {
  if (row.simulated) {
    if (!settings().DEMO_ENABLED)
      throw new SearchError("revoked", "Simulation is disabled.");
    return simulated(row.property);
  }
  if (
    settings().DEMO_ENABLED ||
    process.env.GSC_TEST_WORKSPACE !== row.workspace_id
  )
    throw new SearchError("revoked", "Live Search Console is disabled.");
  return google(
    row.property,
    unseal<string>(
      row.secret!,
      "gsc:" + row.workspace_id + ":" + row.actor,
      Buffer.from(process.env.GSC_TOKEN_KEY ?? "", "base64"),
    ),
    AbortSignal.timeout(80000),
  );
}
const holds = (tx: Tx, t: Task) =>
  tx.automation_queue.count({
    where: { id: t.id, lease_token: t.token, lease_until: { gt: new Date() } },
  });
export async function runInsights(t: Task, connect = open, now = Date.now()) {
  const workspace_id = t.workspace;
  const start = await asOwner(workspace_id, async (tx, owner) => {
    if (!(await holds(tx, t))) return;
    await tx.conversion_events.updateMany({
      where: {
        workspace_id,
        visitor: { not: null },
        occurred_at: { lt: new Date(now - 8 * 86400000) },
      },
      data: { visitor: null },
    });
    const row = await tx.search_connections.findUnique({
      where: { workspace_id },
    });
    if (row?.status !== "connected") {
      await weekly(tx, workspace_id, owner.id, now);
      await queueInsights(tx, workspace_id, new Date(now + 86400000));
      return;
    }
    const last = day(searchToday(now), -1);
    return {
      row,
      valid: owner.valid && owner.id === row.actor,
      // Google can revise recent days, so the daily run repeats the last ten.
      from: row.cursor ? text(row.cursor) : day(last, -9),
      until: row.until ? text(row.until) : last,
    };
  });
  if (!start) return;
  const { row, from, until } = start;
  const same = async (tx: Tx) =>
    (await holds(tx, t)) &&
    (await tx.search_connections.count({
      where: { workspace_id, revision: row.revision, status: "connected" },
    }));
  try {
    if (!start.valid)
      throw new SearchError("revoked", "Owner access changed. Reconnect.");
    const source = await connect(row);
    const to = day(from, chunk - 1) < until ? day(from, chunk - 1) : until;
    const days = await source.days(from, to);
    for (const total of days) {
      const pages = await source.rows(total.key, "page"),
        queries = await source.rows(total.key, "query");
      const saved = await asOwner(workspace_id, async (tx) => {
        if (!(await same(tx))) return false;
        const date = new Date(total.key),
          key = { workspace_id, property: row.property, date };
        await tx.metric_daily.deleteMany({ where: key });
        const data = (grain: string, list: Metric[]) =>
          [...new Map(list.map((m) => [m.key, m])).values()].map((m) => ({
            ...key,
            grain,
            ...m,
            key: m.key.slice(0, 2000),
            key_hash: hash(m.key),
          }));
        await tx.metric_daily.createMany({
          data: [
            ...data("total", [{ ...total, key: "" }]),
            ...data("page", pages),
            ...data("query", queries),
          ],
        });
        return true;
      });
      // Disconnected or changed while Google was answering.
      if (!saved) return;
    }
    await asOwner(workspace_id, async (tx, owner) => {
      if (!(await same(tx))) return;
      const next = day(to, 1),
        more = next <= until;
      const newest = days.at(-1)?.key;
      const known = row.last_date && text(row.last_date);
      const last = [newest, known]
        .filter((d) => !!d)
        .sort()
        .at(-1);
      await tx.search_connections.update({
        where: { workspace_id },
        data: {
          cursor: more ? new Date(next) : null,
          until: more ? new Date(until) : null,
          last_sync_at: new Date(now),
          last_date: last ? new Date(last) : null,
          reason: null,
          updated_at: new Date(),
        },
      });
      if (!more) await weekly(tx, workspace_id, owner.id, now);
      await queueInsights(
        tx,
        workspace_id,
        new Date(more ? now : now + 86400000),
      );
    });
  } catch (e) {
    if (!(e instanceof SearchError)) throw e;
    await asOwner(workspace_id, async (tx, owner) => {
      if (!(await same(tx))) return;
      const revoked = e.kind === "revoked";
      await tx.search_connections.update({
        where: { workspace_id },
        data: {
          reason: e.message,
          updated_at: new Date(),
          ...(revoked
            ? { status: "revoked", secret: null, revision: { increment: 1 } }
            : { cursor: new Date(from), until: new Date(until) }),
        },
      });
      if (revoked)
        await tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${owner.id}],'search',${e.message},NULL)`;
      const wait = revoked ? 24 : e.kind === "limited" ? 6 : 1;
      await queueInsights(tx, workspace_id, new Date(now + wait * 3600000));
    });
  }
  console.info(
    JSON.stringify({ event: "insights", id: t.id, from, ms: Date.now() - now }),
  );
}
