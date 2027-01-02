import { frozen } from "../../packages/providers/release";
import { ForbiddenException } from "@nestjs/common";
import { asOwner } from "../../packages/db/delivery";
import { writable } from "../../packages/db/billing";
import { enqueueCrm, payload } from "../../packages/db/crm";
import { deliver, receiver, target } from "../../packages/providers/crm";
import { features, rehearsal } from "../../packages/providers/features";
import type { Task } from "./automation";
// Minutes until the next attempt. A receiver may be down for an evening.
const waits = [1, 5, 30, 120];
// The owner looks at a test, so it says at once what went wrong.
const attemptsAllowed = (kind: string) =>
  rehearsal() ? 3 : kind === "test" ? 1 : waits.length + 1;
const pause = (attempts: number) =>
  rehearsal() ? 30000 * attempts : waits[attempts - 1]! * 60000;
export async function crmTask(t: Task, send = deliver) {
  if (!features().crm || t.kind !== "crm") return;
  const workspace_id = t.workspace,
    id = t.subject;
  const lease = {
    id: t.id,
    kind: "crm",
    workspace_id,
    subject: id,
    lease_token: t.token,
  };
  const job = await asOwner(workspace_id, async (tx, owner) => {
    if (
      !(await tx.automation_queue.count({
        where: { ...lease, lease_until: { gt: new Date() } },
      }))
    )
      return;
    const e = await tx.crm_events.findFirst({
      where: {
        id,
        workspace_id,
        status: { in: ["queued", "retry", "sending"] },
      },
      include: { link: true, contact: true },
    });
    const remove = () => tx.automation_queue.deleteMany({ where: lease });
    if (!e) {
      await remove();
      return;
    }
    async function stop(detail: string, status = "failed") {
      await tx.crm_events.update({
        where: { id },
        data: { status, detail, next_at: null },
      });
      await remove();
    }
    if (!owner.valid || owner.id !== e.link.actor)
      return stop("Check workspace access");
    if (e.kind !== "contact.withdraw") {
      try {
        await writable(tx, workspace_id);
      } catch (err) {
        if (err instanceof ForbiddenException)
          return stop("Read-only workspace");
        throw err;
      }
      if (!e.link.active && e.kind !== "test") {
        await enqueueCrm(tx, e, new Date(Date.now() + 60000));
        return;
      }
    }
    if (e.received_at) return stop("Local receipt verified", "delivered");
    if (e.attempts >= attemptsAllowed(e.kind))
      return stop("Check receiver before retrying");
    const body = payload(e.link, e, e.contact);
    if (!body) return stop("No longer eligible", "cancelled");
    let destination;
    try {
      destination = rehearsal()
        ? target(workspace_id, e.link.secret)
        : receiver(e.link);
    } catch {
      return stop("Check receiver settings");
    }
    if (frozen(workspace_id)) {
      await enqueueCrm(tx, e, new Date(Date.now() + 60000));
      return;
    }
    if (destination.id !== e.link.destination) return stop("Receiver changed");
    const updated = await tx.crm_events.update({
      where: { id },
      data: { attempts: { increment: 1 }, status: "sending", next_at: null },
    });
    const token = crypto.randomUUID();
    await tx.automation_queue.update({
      where: { id: t.id },
      data: { lease_token: token },
    });
    return { body, destination, token, attempts: updated.attempts };
  });
  if (!job) return;
  const result = await send(job.body, job.destination);
  await asOwner(workspace_id, async (tx, owner) => {
    const where = { ...lease, lease_token: job.token };
    if (!(await tx.automation_queue.count({ where }))) return;
    const event = await tx.crm_events.findFirst({
      where: { id, workspace_id, status: "sending" },
    });
    if (!event) return;
    const ok = result === "accepted" || !!event.received_at;
    const retry =
      !ok &&
      result === "temporary" &&
      job.attempts < attemptsAllowed(event.kind);
    const next_at = retry ? new Date(Date.now() + pause(job.attempts)) : null;
    const status = ok ? "delivered" : retry ? "retry" : "failed";
    const detail = ok
      ? "Receiver accepted"
      : result === "rejected"
        ? "Receiver rejected"
        : "Receiver unavailable";
    await tx.crm_events.update({
      where: { id },
      data: { status, next_at, detail },
    });
    if (next_at) await enqueueCrm(tx, event, next_at);
    else await tx.automation_queue.deleteMany({ where });
    await tx.access_events.createMany({
      data: [
        { workspace_id, actor: owner.id, action: "crm_" + status, target: id },
      ],
    });
  });
}
