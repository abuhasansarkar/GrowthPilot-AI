import { Prisma } from "@prisma/client";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { isDeepStrictEqual } from "node:util";
import {
  type State,
  type Event,
  type Checkout,
  type Action,
  type Link,
  type View,
  type Allowance,
  allowance,
  plans,
  expired,
  noPlan,
  dayMs,
  eraseDays,
} from "../contracts/billing";
import {
  authentic,
  sign,
  trial,
  noTrial,
  quote,
  transition,
} from "../providers/billing";
type Tx = Prisma.TransactionClient;
export async function entitlement(tx: Tx, workspace_id: string) {
  const result = await tx.$queryRaw<
    { state: State | null }[]
  >`SELECT workspace_entitlement() AS state`;
  if (result[0]?.state) return result[0].state;
  const w = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { createdAt: true },
  });
  return trial(w.createdAt.getTime());
}
export async function writable(tx: Tx, id: string) {
  const s = await entitlement(tx, id);
  if (expired(s))
    throw new ForbiddenException({
      code: "plan_ended",
      message: noPlan(s)
        ? "Read-only workspace. It has no plan yet. The owner can choose one in Billing."
        : "Read-only workspace. Its plan has ended. The owner can choose a plan in Billing.",
    });
  return s;
}
// What the signed-in account may create next.
export async function nextWorkspace(tx: Tx, user_id: string) {
  const owned = await tx.$queryRaw<
    { id: string; name: string; state: State | null }[]
  >`SELECT * FROM owned_plans()`;
  return allowance(!!(await tx.trials.count({ where: { user_id } })), owned);
}
// Called once for a new workspace, in the same transaction.
export async function firstPlan(
  tx: Tx,
  workspace_id: string,
  user_id: string,
  next: Allowance["next"],
) {
  if (next === "trial") {
    await tx.trials.create({ data: { user_id } });
    return;
  }
  const state = noTrial(Date.now());
  await tx.subscriptions.create({
    data: { workspace_id, entitlement: state, provider_state: { state } },
  });
}
export async function usage(tx: Tx, workspace_id: string, cycle: string) {
  return (
    (
      await tx.usage_ledger.aggregate({
        where: { workspace_id, cycle },
        _sum: { units: true },
      })
    )._sum.units ?? 0
  );
}
// Run inside the workspace transaction. Failure rolls back the reservation with the generated rows.
export async function reserve(
  tx: Tx,
  workspace_id: string,
  units: number,
  reason: string,
) {
  const state = await writable(tx, workspace_id);
  if (
    !Number.isSafeInteger(units) ||
    units <= 0 ||
    (await usage(tx, workspace_id, state.cycle)) + units >
      plans[state.plan].credits
  )
    throw new ForbiddenException(
      "Credit limit reached. Review your plan in Billing.",
    );
  await tx.usage_ledger.create({
    data: { workspace_id, units, reason, cycle: state.cycle },
  });
}
async function subscription(tx: Tx, workspace_id: string) {
  const existing = await tx.subscriptions.findUnique({
    where: { workspace_id },
  });
  if (existing) return existing;
  // Two tabs can open Billing at once. Only one of them adds the row.
  const state = await entitlement(tx, workspace_id);
  await tx.subscriptions.createMany({
    data: [{ workspace_id, entitlement: state, provider_state: { state } }],
    skipDuplicates: true,
  });
  return tx.subscriptions.findUniqueOrThrow({ where: { workspace_id } });
}
type Row = { entitlement: unknown; provider_state: unknown };
export const linked = (row: Row) =>
  (row.provider_state as Partial<Event>).link ?? null;
// The subscription that renews by itself. During the trial it has a next plan.
export function subscribed(row: Row) {
  const { status, next } = row.entitlement as State;
  return ["active", "grace"].includes(status) || (status === "trial" && next)
    ? linked(row)
    : null;
}
export const billingRow = (tx: Tx, workspace_id: string) =>
  subscription(tx, workspace_id);
// Records one confirmed change of the payment service, once. The caller reads the
// service before this transaction, so it names the state that it knew.
export async function applyPaid(
  tx: Tx,
  workspace_id: string,
  id: string,
  settle: (
    old: State,
    link: Link | undefined,
    recorded: ReadonlySet<string>,
  ) => Event | null,
  known?: number,
) {
  const row = await subscription(tx, workspace_id);
  if (
    await tx.billing_events.findFirst({ where: { workspace_id, event_id: id } })
  )
    return "duplicate";
  if (known !== undefined && row.sequence !== known) return "stale";
  const past = await tx.billing_events.findMany({
    where: { workspace_id },
    select: { payload: true },
  });
  const event = settle(
    row.entitlement as State,
    linked(row) ?? undefined,
    new Set(past.flatMap((e) => (e.payload as Event).invoice?.number ?? [])),
  );
  if (!event) return "ignored";
  await tx.billing_events.create({
    data: {
      workspace_id,
      event_id: id,
      sequence: event.state.sequence,
      payload: event,
      outcome: "applied",
    },
  });
  await tx.subscriptions.update({
    where: { workspace_id },
    data: {
      entitlement: event.state,
      provider_state: event,
      sequence: event.state.sequence,
      updated_at: new Date(),
      checkout: Prisma.DbNull,
    },
  });
  return "applied";
}
export async function view(tx: Tx, workspace_id: string): Promise<View> {
  const row = await subscription(tx, workspace_id);
  const state = row.entitlement as State;
  const events = await tx.billing_events.findMany({
    where: { workspace_id },
    orderBy: { sequence: "desc" },
  });
  const used = await usage(tx, workspace_id, state.cycle);
  return {
    state,
    used,
    readonly: expired(state),
    subscribed: !!subscribed(row),
    linked: !!linked(row),
    checkout: row.checkout as Checkout | null,
    deletion: row.deletion_requested?.toISOString() ?? null,
    erases: row.erase_after?.toISOString() ?? null,
    cost: used * 25,
    invoices: events.flatMap((e) => {
      const i = (e.payload as Event).invoice;
      return i ? [i] : [];
    }),
    events: events.map((e) => ({
      id: e.event_id,
      sequence: e.sequence,
      action: (e.payload as Event).action,
      outcome: e.outcome,
    })),
  };
}
export async function accept(
  tx: Tx,
  workspace_id: string,
  raw: Buffer,
  signature: string,
  key: string,
) {
  if (!authentic(raw, signature, key))
    throw new ForbiddenException("Invalid signature");
  const event = JSON.parse(raw.toString()) as Event;
  if (event.workspace !== workspace_id) throw new ForbiddenException();
  const row = await subscription(tx, workspace_id);
  if (
    await tx.billing_events.findFirst({
      where: { workspace_id, event_id: event.id },
    })
  )
    return "duplicate";
  if (
    !isDeepStrictEqual(event, row.provider_state) ||
    event.state.sequence !== row.sequence + 1
  )
    throw new ConflictException("Unconfirmed or out-of-order event");
  await tx.billing_events.create({
    data: {
      workspace_id,
      event_id: event.id,
      sequence: event.state.sequence,
      payload: event,
      outcome: "applied",
    },
  });
  await tx.subscriptions.update({
    where: { workspace_id },
    data: {
      entitlement: event.state,
      sequence: event.state.sequence,
      updated_at: new Date(),
      checkout: Prisma.DbNull,
    },
  });
  return "applied";
}
export async function change(
  tx: Tx,
  workspace_id: string,
  input: Action,
  key: string,
  actor: string,
) {
  const row = await subscription(tx, workspace_id);
  const state = row.entitlement as State;
  if (row.sequence !== input.sequence)
    throw new ConflictException("Refresh billing and try again.");
  const deliver = (event: Event) => {
    const bytes = Buffer.from(JSON.stringify(event));
    return accept(tx, workspace_id, bytes, sign(bytes, key), key);
  };
  if (input.action === "support") {
    const v = await view(tx, workspace_id);
    return {
      workspace: workspace_id.slice(0, 6) + "...",
      status: v.state.status,
      usage: v.used,
      cost: v.cost,
      events: v.events.slice(0, 10).map((e) => ({ ...e, id: e.id.slice(-6) })),
    };
  }
  if (input.action === "keep") {
    await tx.subscriptions.update({
      where: { workspace_id },
      data: {
        deletion_requested: null,
        erase_after: null,
        updated_at: new Date(),
      },
    });
    return {
      result:
        "Deletion request withdrawn. Deliveries stay paused until you resume them in the calendar.",
    };
  }
  if (input.action === "delete") {
    const now = Date.now();
    await tx.subscriptions.update({
      where: { workspace_id },
      data: {
        deletion_requested: row.deletion_requested ?? new Date(now),
        erase_after: row.erase_after ?? new Date(now + eraseDays * dayMs),
        updated_at: new Date(),
      },
    });
    // Nothing should go out for a workspace that is about to disappear.
    const pause = {
      paused: true,
      actor,
      reason: "The workspace is waiting to be deleted.",
      updated_at: new Date(),
    };
    await tx.delivery_controls.upsert({
      where: { workspace_id },
      create: { workspace_id, ...pause },
      update: pause,
    });
    return {
      result:
        "Deletion scheduled in " +
        eraseDays +
        " days. Until then you can withdraw it.",
    };
  }
  if (input.action === "replay") {
    if (!input.event) throw new ConflictException();
    const old = await tx.billing_events.findFirstOrThrow({
      where: { workspace_id, event_id: input.event },
    });
    return { result: await deliver(old.payload as Event) };
  }
  const current = row.provider_state as Event;
  if (input.action === "reconcile") {
    if (current.state.sequence === row.sequence)
      return { result: "Already synchronized" };
    return { result: await deliver(current) };
  }
  if (current.state.sequence !== row.sequence)
    throw new ConflictException("Reconcile the pending provider event first.");
  if (input.action === "checkout") {
    if (!input.plan) throw new ConflictException("Choose a plan.");
    await tx.subscriptions.update({
      where: { workspace_id },
      data: {
        checkout: quote(state, input.plan, Date.now()),
        updated_at: new Date(),
      },
    });
    return { result: "Preview only. Confirm sandbox checkout to continue." };
  }
  const event = transition(
    workspace_id,
    state,
    input,
    row.checkout as Checkout | null,
  );
  if (input.action === "refund") {
    const previous = await tx.billing_events.findMany({
      where: { workspace_id },
      orderBy: { sequence: "desc" },
    });
    const invoice = previous
      .map((e) => (e.payload as Event).invoice)
      .find((i) => i && i.amount > 0);
    if (!invoice) throw new ConflictException("No paid invoice.");
    event.invoice = {
      number: "REF-" + event.state.sequence,
      amount: -invoice.amount,
      at: Date.now() + state.offset,
      description: "Refund " + invoice.number,
    };
  }
  await tx.subscriptions.update({
    where: { workspace_id },
    data: { provider_state: event, updated_at: new Date() },
  });
  if (input.delay)
    return { result: "Provider event delayed. Reconcile to sync." };
  return { result: await deliver(event) };
}
