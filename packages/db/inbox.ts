import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  classify,
  suggest,
  replies,
  type InboxAction,
  type Desk,
} from "../contracts/inbox";
import { features } from "../providers/features";
type Tx = Prisma.TransactionClient;
type Seat = { id: string; user_id: string; role: string; workspace_id: string };
function guard(seat: Seat) {
  if (!features().inbox) throw new NotFoundException();
  if (!["owner", "editor"].includes(seat.role)) throw new ForbiddenException();
}
const roster = async (tx: Tx, workspace_id: string) =>
  tx.memberships.findMany({
    where: { workspace_id, role: { in: ["editor", "owner"] } },
    select: { id: true, user: { select: { email: true } } },
    orderBy: { created_at: "asc" },
  });
export async function desk(tx: Tx, seat: Seat): Promise<Desk> {
  guard(seat);
  const { workspace_id } = seat,
    owner = seat.role === "owner";
  const config = await tx.inbox_settings.findUnique({
    where: { workspace_id },
  });
  const seats = owner
    ? (await roster(tx, workspace_id)).map((r) => ({
        id: r.id,
        name: r.id === seat.id ? "Me" : r.user.email,
      }))
    : [{ id: seat.id, name: "Me" }];
  const valid = (id: string | null | undefined) =>
    id && seats.some((s) => s.id === id) ? id : null;
  const suggestions = config?.suggestions ?? true;
  const rows = await tx.inbox_threads.findMany({
    where: { workspace_id, ...(!owner ? { assigned_to: seat.id } : {}) },
    include: { messages: { orderBy: { created_at: "desc" }, take: 25 } },
    orderBy: { updated_at: "desc" },
    take: 100,
  });
  return {
    owner,
    me: seat.id,
    seats,
    config: {
      revision: config?.revision ?? 0,
      autoAssign: valid(config?.auto_assign),
      suggestions,
      replies: replies.parse(config?.replies ?? []),
    },
    threads: rows.map((row) => ({
      id: row.id,
      revision: row.revision,
      assigned: valid(row.assigned_to),
      draft: row.draft,
      sender: row.sender,
      channel: row.channel,
      conversation: row.external_id,
      state: row.state,
      topic: row.topic,
      tone: row.tone,
      updated: row.updated_at.toISOString(),
      suggestion:
        row.state === "open" && suggestions
          ? suggest(
              row.topic,
              row.messages.find((m) => !m.simulated_reply)?.body ?? "",
            )
          : null,
      messages: row.messages.reverse().map((m) => ({
        id: m.id,
        body: m.body,
        reply: m.simulated_reply,
        at: m.created_at.toISOString(),
      })),
    })),
  };
}
export async function actInbox(
  tx: Tx,
  seat: Seat,
  input: InboxAction,
  webhook = false,
) {
  guard(seat);
  const { workspace_id, user_id: actor } = seat;
  if (seat.role !== "owner" && input.action !== "draft")
    throw new ForbiddenException();
  const stale = new ConflictException(
    "This conversation or rule changed. Refresh before continuing.",
  );
  const audit = async (target: string, action: string) => {
    await tx.access_events.createMany({
      data: [
        {
          actor,
          workspace_id,
          target,
          action: (webhook ? "inbox_hook_" : "inbox_") + action,
        },
      ],
    });
    return { id: target, duplicate: false };
  };
  const valid = async (id: string) =>
    !!(await tx.memberships.count({
      where: { workspace_id, id, role: { in: ["owner", "editor"] } },
    }));
  const config = await tx.inbox_settings.findUnique({
    where: { workspace_id },
  });
  if (input.action === "settings") {
    if (input.revision !== (config?.revision ?? 0)) throw stale;
    if (input.autoAssign && !(await valid(input.autoAssign)))
      throw new ForbiddenException();
    const data = {
      suggestions: input.suggestions,
      auto_assign: input.autoAssign,
      replies: input.replies,
    };
    await tx.inbox_settings.upsert({
      where: { workspace_id },
      create: { workspace_id, ...data },
      update: { ...data, revision: { increment: 1 } },
    });
    return audit(workspace_id, "settings");
  }
  if (input.action === "receive") {
    const {
      event: event_id,
      conversation: external_id,
      body,
      sender,
      channel,
    } = input;
    const old = await tx.inbox_messages.findFirst({
      where: { workspace_id, event_id },
      include: { thread: true },
    });
    if (old) {
      if (
        old.simulated_reply ||
        old.body !== body ||
        old.thread.external_id !== external_id ||
        old.thread.channel !== channel ||
        old.thread.sender !== sender
      )
        throw new ConflictException("Event ID already used.");
      return { id: old.thread_id, duplicate: true };
    }
    const key = { workspace_id, external_id, channel };
    const prior = await tx.inbox_threads.findFirst({ where: key });
    if (prior && prior.sender !== sender)
      throw new ConflictException("Sender mismatch.");
    const { review, tone, topic } = classify(body);
    const hold = review || prior?.state === "review";
    const assigned_to =
      config?.auto_assign && (await valid(config.auto_assign))
        ? config.auto_assign
        : null;
    const data = { tone, topic, state: hold ? "review" : "open" };
    const row = prior
      ? await tx.inbox_threads.update({
          where: { id: prior.id },
          data: {
            ...data,
            revision: { increment: 1 },
            updated_at: new Date(),
            ...(hold ? { assigned_to: null } : {}),
          },
        })
      : await tx.inbox_threads.create({
          data: {
            ...key,
            ...data,
            sender,
            assigned_to: hold ? null : assigned_to,
          },
        });
    await tx.inbox_messages.create({
      data: { workspace_id, event_id, thread_id: row.id, body },
    });
    return audit(row.id, hold ? "held" : "received");
  }
  const { id, revision } = input;
  const row = await tx.inbox_threads.findFirst({ where: { workspace_id, id } });
  if (!row) throw new NotFoundException();
  if (row.revision !== revision) throw stale;
  if (seat.role !== "owner" && row.assigned_to !== seat.id)
    throw new ForbiddenException();
  const changes: Prisma.inbox_threadsUncheckedUpdateInput = {
    updated_at: new Date(),
    revision: { increment: 1 },
  };
  if (input.action === "status") {
    if (row.state === "review" && input.state !== "open")
      throw new ConflictException("Review this conversation first.");
    changes.state = input.state;
    if (input.state === "review") changes.assigned_to = null;
  } else if (input.action === "assign") {
    if (row.state === "review" || (input.seat && !(await valid(input.seat))))
      throw new ForbiddenException();
    changes.assigned_to = input.seat;
  } else {
    if (row.state !== "open")
      throw new ConflictException("Review or reopen the conversation first.");
    if (input.action === "draft") changes.draft = input.body;
    else {
      if (!row.draft.trim()) throw new ConflictException("Save a reply first.");
      await tx.inbox_messages.create({
        data: {
          workspace_id,
          thread_id: id,
          event_id: crypto.randomUUID(),
          body: row.draft,
          simulated_reply: true,
        },
      });
      changes.draft = "";
      changes.state = "resolved";
    }
  }
  await tx.inbox_threads.update({ where: { id }, data: changes });
  return audit(id, input.action === "status" ? input.state : input.action);
}
