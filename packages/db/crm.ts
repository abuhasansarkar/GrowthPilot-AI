import { ConflictException } from "@nestjs/common";
import type {
  Prisma,
  followup_contacts as Contact,
  crm_events as Event,
  crm_links as Link,
} from "@prisma/client";
import { envelope } from "../contracts/crm";

type Tx = Prisma.TransactionClient;
const open = ["queued", "retry", "sending", "failed"];
export async function enqueueCrm(tx: Tx, event: Event, when = new Date()) {
  const key = {
    workspace_id: event.workspace_id,
    kind: "crm",
    subject: event.id,
  };
  await tx.automation_queue.upsert({
    where: { workspace_id_kind_subject: key },
    create: { ...key, next_at: when },
    update: { next_at: when, lease_until: null, lease_token: null },
  });
}
// Another receiver knows nothing about what went to the one before.
export const sinceConnected = (link: Link | null) =>
  link?.connected_at ? { created_at: { gte: link.connected_at } } : {};
export async function changeCrm(tx: Tx, row: Contact, manual = false) {
  const { workspace_id, id: contact_id } = row,
    withdraw = !!row.withdrawn_at;
  let version = row.revision;
  if (!row.confirmed_at || (!withdraw && !row.stage)) return;
  const link = await tx.crm_links.findUnique({ where: { workspace_id } });
  if (!link || link.actor !== row.actor) return;
  const same = { workspace_id, contact_id };
  const newest = await tx.crm_events.findFirst({
    where: same,
    orderBy: { version: "desc" },
  });
  const last =
    newest && (!link.connected_at || newest.created_at >= link.connected_at)
      ? newest
      : null;
  if (!last && (withdraw || !link.active)) return;
  // Each version of a contact goes out once, also to a new receiver.
  if (newest && !last && newest.version >= version) {
    version = newest.version + 1;
    await tx.followup_contacts.update({
      where: { id: contact_id },
      data: { revision: version },
    });
  }
  if (
    last &&
    (last.version >= version ||
      (!withdraw && last.stage === row.stage && last.status !== "cancelled"))
  ) {
    if (manual)
      throw new ConflictException(
        "Already queued or synced. Check the delivery log.",
      );
    return;
  }
  const older = await tx.crm_events.findMany({
    where: { ...same, status: { in: open } },
    select: { id: true },
  });
  if (older.length) {
    const ids = older.map((x) => x.id);
    await tx.crm_events.updateMany({
      where: { workspace_id, id: { in: ids } },
      data: { status: "cancelled", detail: "Superseded", next_at: null },
    });
    await tx.automation_queue.deleteMany({
      where: { workspace_id, kind: "crm", subject: { in: ids } },
    });
  }
  const event = await tx.crm_events.create({
    data: {
      ...same,
      version,
      kind: withdraw ? "contact.withdraw" : "contact.upsert",
      stage: row.stage,
    },
  });
  await enqueueCrm(tx, event);
}
export function payload(link: Link, event: Event, row: Contact | null) {
  if (event.workspace_id !== link.workspace_id) return;
  const base = {
    schema: 1,
    workspace: event.workspace_id,
    eventId: event.id,
    version: event.version,
    occurredAt: event.created_at.toISOString(),
    type: event.kind,
  };
  if (event.kind === "test") return envelope.parse(base);
  if (
    !row ||
    row.id !== event.contact_id ||
    row.workspace_id !== link.workspace_id ||
    row.actor !== link.actor ||
    !row.confirmed_at
  )
    return;
  const contactId = row.id;
  if (event.kind === "contact.withdraw")
    return row.withdrawn_at
      ? envelope.parse({ ...base, contactId })
      : undefined;
  if (row.withdrawn_at || row.stage !== event.stage || !link.active) return;
  return envelope.parse({
    ...base,
    contactId,
    email: row.email,
    stage: row.stage,
  });
}
