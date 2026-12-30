import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma, followup_contacts as Contact } from "@prisma/client";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { choice, steps, consentText, demoEmail } from "../contracts/followups";
import type { z } from "zod";
import { changeCrm } from "./crm";
import { asOwner } from "./delivery";
type Tx = Prisma.TransactionClient;
export const enabled = () =>
  process.env.APP_ENV === "local" &&
  process.env.DEMO_ENABLED === "true" &&
  process.env.LIVE_PUBLISH_ENABLED !== "true";
export const history = (row: Contact, event: string) => [
  ...(row.history as { at: string; event: string }[]),
  { at: new Date().toISOString(), event },
];
export const ttl = 86400000;
export const token = (row: Contact, action: "confirm" | "unsubscribe") =>
  createHmac("sha256", row.secret)
    .update([row.workspace_id, row.id, action].join(":"))
    .digest("hex");
export function mailUrl(row: Contact, action: "confirm" | "unsubscribe") {
  const base = new URL(process.env.APP_URL!);
  if (
    !enabled() ||
    base.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(base.hostname)
  )
    throw Error("Local inbox only");
  return (
    base.origin +
    "/email-preferences#" +
    new URLSearchParams({
      workspace: row.workspace_id,
      id: row.id,
      action,
      token: token(row, action),
    })
  );
}
const job = (row: Contact) => ({
  workspace_id: row.workspace_id,
  kind: "followup",
  subject: row.id,
});
export const cancel = (tx: Tx, row: Contact) =>
  tx.automation_queue.deleteMany({ where: job(row) });
export async function schedule(tx: Tx, row: Contact, next_at: Date) {
  const key = job(row);
  await tx.automation_queue.upsert({
    where: { workspace_id_kind_subject: key },
    create: { ...key, next_at },
    update: { next_at, lease_token: null, lease_until: null },
  });
}
export async function enroll(
  tx: Tx,
  workspace_id: string,
  actor: string,
  source_event_id: string,
  address: string,
) {
  if (!enabled()) throw new NotFoundException();
  const email = demoEmail.parse(address);
  if (
    await tx.sales_customers.findFirst({
      where: { workspace_id, email, blocked: true },
    })
  )
    throw new ConflictException("This address has opted out.");
  const flow = await tx.followup_flows.findUnique({ where: { workspace_id } });
  if (!flow?.active || flow.actor !== actor) return "inactive";
  const event = await tx.conversion_events.findFirst({
    where: {
      workspace_id,
      source_event_id,
      type: "form_success",
      simulated: true,
    },
  });
  if (!event) throw new ConflictException("No local quote request.");
  if (
    await tx.followup_contacts.findFirst({
      where: { workspace_id, OR: [{ email }, { source_event_id }] },
    })
  )
    return "duplicate";
  const row = await tx.followup_contacts.create({
    data: {
      workspace_id,
      email,
      actor,
      source_event_id,
      steps: steps.parse(flow.steps),
      version: flow.revision,
      history: [
        { at: new Date().toISOString(), event: "Requested · " + consentText },
      ],
    },
  });
  await schedule(tx, row, row.due);
  await tx.access_events.createMany({
    data: [
      { workspace_id, actor, action: "followup_requested", target: row.id },
    ],
  });
  return "pending";
}
export async function withdraw(tx: Tx, row: Contact) {
  const id = row.id;
  if (!row.withdrawn_at) {
    const changed = await tx.followup_contacts.update({
      where: { id },
      data: {
        withdrawn_at: new Date(),
        status: "unsubscribed",
        stage: null,
        revision: { increment: 1 },
        history: history(row, "Unsubscribed"),
      },
    });
    await cancel(tx, row);
    await changeCrm(tx, changed);
    const { wake } = await import("./journeys");
    await wake(tx, row.workspace_id);
  }
}
export async function preference(input: z.infer<typeof choice>) {
  if (!enabled()) throw new NotFoundException();
  const { workspace: workspace_id, id, action } = input;
  return asOwner(workspace_id, async (tx, owner) => {
    const row = await tx.followup_contacts.findFirst({
      where: { workspace_id, id },
    });
    if (
      !row ||
      !timingSafeEqual(
        Buffer.from(token(row, action)),
        Buffer.from(input.token),
      )
    )
      throw new NotFoundException("Invalid email link.");
    if (action === "unsubscribe") {
      await withdraw(tx, row);
      return { status: "unsubscribed" };
    }
    if (row.withdrawn_at || row.status === "stopped")
      throw new ConflictException("This subscription has ended.");
    if (row.confirmed_at) return { status: "confirmed" };
    if (
      !owner.valid ||
      row.actor !== owner.id ||
      row.status !== "confirm" ||
      Date.now() >= row.requested_at.getTime() + ttl
    )
      throw new ConflictException("Confirmation unavailable or expired.");
    const due = new Date(
      Date.now() + steps.parse(row.steps)[0]!.minutes * 60000,
    );
    await tx.followup_contacts.update({
      where: { id },
      data: {
        status: "queued",
        confirmed_at: new Date(),
        due,
        attempts: 0,
        revision: { increment: 1 },
        history: history(row, "Email confirmed"),
      },
    });
    await schedule(tx, row, due);
    return { status: "confirmed" };
  });
}
