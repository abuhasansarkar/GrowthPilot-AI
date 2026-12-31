import type { Prisma, journey_runs } from "@prisma/client";
import { ConflictException } from "@nestjs/common";
import { read } from "./sales-book";
import {
  design,
  candidates,
  isBusiness,
  windowFor,
  type Overview,
  type State,
  type Trigger,
} from "../contracts/journeys";
type Tx = Prisma.TransactionClient;
export const pending = ["waiting", "review", "assigned"];
export const key = (workspace_id: string) => ({
  workspace_id,
  kind: "journey",
  subject: workspace_id,
});
export async function wake(tx: Tx, workspace_id: string, next_at = new Date()) {
  const job = key(workspace_id);
  if (!(await tx.journeys.count({ where: { workspace_id, active: true } }))) {
    await tx.automation_queue.deleteMany({ where: job });
    return;
  }
  await tx.automation_queue.upsert({
    where: { workspace_id_kind_subject: job },
    create: { ...job, next_at },
    update: { next_at, lease_token: null, lease_until: null },
  });
}
export async function team(tx: Tx, workspace_id: string) {
  const rows = await tx.memberships.findMany({
    where: {
      workspace_id,
      role: { in: ["owner", "editor"] },
      user: { emailVerified: true },
    },
    select: { id: true, role: true, user: { select: { email: true } } },
  });
  return rows
    .map((m) => ({ id: m.id, label: m.user.email, owner: m.role === "owner" }))
    .sort((a, b) => Number(b.owner) - Number(a.owner));
}
export function releases(runs: journey_runs[]) {
  const recent = new Map<string, number>();
  for (const r of runs)
    if (r.released && !isBusiness(r.trigger as Trigger))
      recent.set(
        r.customer,
        Math.max(r.released.getTime(), recent.get(r.customer) ?? 0),
      );
  return recent;
}
export async function load(tx: Tx, workspace_id: string) {
  const where = { workspace_id };
  const w = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { timezone: true },
  });
  const flows = await tx.journeys.findMany({ where, orderBy: { id: "asc" } });
  const runs = await tx.journey_runs.findMany({
    where,
    orderBy: { due: "asc" },
  });
  const data = await read(tx, workspace_id, false);
  const members = await team(tx, workspace_id);
  return { timezone: w.timezone, flows, runs, data, members };
}
export async function overview(
  tx: Tx,
  workspace_id: string,
): Promise<Overview> {
  const { timezone, flows, runs, data, members } = await load(tx, workspace_id);
  const job = await tx.automation_queue.findFirst({ where: key(workspace_id) });
  const names = new Map(data.customers.map((c) => [c.id, c.name])),
    refs = new Map(data.sales.map((s) => [s.id, s.ref]));
  return {
    timezone,
    team: members,
    next: job?.next_at.toISOString() ?? null,
    flows: flows.map((f) => ({
      id: f.id,
      revision: f.revision,
      active: f.active,
      design: design.parse(f.design),
    })),
    runs: runs.map((r) => ({
      id: r.id,
      revision: r.revision,
      flow: r.flow,
      ref: refs.get(r.sale) ?? "Archived",
      customer: names.get(r.customer) ?? "Removed profile",
      trigger: r.trigger as Trigger,
      due: r.due.toISOString(),
      state: r.state as State,
      note: r.note,
      assignee: r.assignee,
      task: r.task,
    })),
  };
}
export async function stopRuns(
  tx: Tx,
  workspace_id: string,
  flow: string,
  note: string,
) {
  await tx.journey_runs.updateMany({
    where: { workspace_id, flow, state: { in: pending } },
    data: { state: "cancelled", note, revision: { increment: 1 } },
  });
}
export async function checkRun(
  tx: Tx,
  workspace_id: string,
  r: journey_runs,
  actor: string,
) {
  const f = await tx.journeys.findFirst({
    where: { workspace_id, id: r.flow, active: true, actor },
  });
  if (!f)
    throw new ConflictException("Workflow is paused or ownership changed.");
  const d = design.parse(f.design);
  const w = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { timezone: true },
  });
  const c = candidates(await read(tx, workspace_id, false), d, w.timezone).find(
    (v) => v.sale === r.sale,
  );
  if (
    !c ||
    c.reason ||
    c.task !== r.task ||
    c.due > Date.now() ||
    !(await team(tx, workspace_id)).some((m) => m.id === r.assignee)
  )
    throw new ConflictException(
      "Eligibility changed. Refresh or run checks again.",
    );
}
export async function evaluate(
  tx: Tx,
  workspace_id: string,
  actor: string,
  now: number,
) {
  const { timezone, flows, runs, data, members } = await load(tx, workspace_id);
  const recent = releases(runs),
    release = windowFor(timezone, now);
  const inserts: Prisma.journey_runsCreateManyInput[] = [];
  const cancelled: string[] = [];
  const updates: Pick<
    journey_runs,
    "id" | "due" | "released" | "note" | "state"
  >[] = [];
  let next = Infinity,
    changed = 0;
  for (const flow of flows) {
    if (!flow.active) continue;
    const d = design.parse(flow.design);
    if (flow.actor !== actor || !members.some((m) => m.id === d.assignee)) {
      await tx.journeys.update({
        where: { id: flow.id },
        data: { active: false, revision: { increment: 1 } },
      });
      await stopRuns(tx, workspace_id, flow.id, "Owner or assignee changed");
      changed++;
      continue;
    }
    const matches = candidates(data, d, timezone).filter((c) => !c.reason);
    // Never deliver stale instructions if a refund changes the selected branch.
    const valid = new Map(matches.map((c) => [c.sale, c.task])),
      existing = new Map(
        runs.filter((r) => r.flow === flow.id).map((r) => [r.sale, r]),
      );
    for (const r of existing.values()) {
      if (pending.includes(r.state) && valid.get(r.sale) !== r.task) {
        cancelled.push(r.id);
        changed++;
      }
    }
    for (const c of matches) {
      const old = existing.get(c.sale);
      if (old && (old.state !== "waiting" || old.task !== c.task)) continue;
      const business = isBusiness(d.trigger);
      const time = business ? c.due : release(c.due, recent.get(c.customer));
      const waiting = time > now;
      if (waiting) next = Math.min(next, time);
      else if (!business) recent.set(c.customer, now);
      const state = waiting ? "waiting" : d.approval ? "review" : "assigned";
      const note = waiting
        ? time > c.due
          ? "Quiet hours or weekly limit"
          : "Scheduled"
        : d.approval
          ? "Owner approval required"
          : "Ready for internal review";
      const fields = {
        state,
        note,
        due: new Date(waiting ? time : c.due),
        released: waiting ? null : new Date(now),
      };
      if (old) {
        if (waiting && old.due.getTime() === time && old.note === note)
          continue;
        updates.push({ id: old.id, ...fields });
      } else
        inserts.push({
          workspace_id,
          flow: flow.id,
          customer: c.customer,
          sale: c.sale,
          trigger: d.trigger,
          task: c.task,
          assignee: d.assignee,
          ...fields,
        });
      changed++;
    }
  }
  // Persist decisions together under the same workspace lock as the lease.
  for (let i = 0; i < inserts.length; i += 500)
    await tx.journey_runs.createMany({ data: inserts.slice(i, i + 500) });
  for (let i = 0; i < cancelled.length; i += 500)
    await tx.journey_runs.updateMany({
      where: {
        workspace_id,
        id: { in: cancelled.slice(i, i + 500) },
        state: { in: pending },
      },
      data: {
        state: "cancelled",
        note: "No longer eligible",
        revision: { increment: 1 },
      },
    });
  for (let i = 0; i < updates.length; i += 500) {
    const chunk = JSON.stringify(updates.slice(i, i + 500));
    await tx.$executeRaw`UPDATE journey_runs AS r
      SET state=u.state,note=u.note,due=u.due,released=u.released,revision=r.revision+1
      FROM jsonb_to_recordset(${chunk}::jsonb)
        AS u(id uuid,state text,note text,due timestamptz,released timestamptz)
      WHERE r.workspace_id=${workspace_id}::uuid AND r.id=u.id AND r.state='waiting'`;
  }
  if (changed)
    await tx.access_events.createMany({
      data: [{ workspace_id, actor, action: "journey_evaluated" }],
    });
  if (Number.isFinite(next)) await wake(tx, workspace_id, new Date(next));
  else await tx.automation_queue.deleteMany({ where: key(workspace_id) });
}
