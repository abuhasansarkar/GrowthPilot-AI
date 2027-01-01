import { ForbiddenException } from "@nestjs/common";
import { demoEmail, steps } from "../../packages/contracts/followups";
import {
  enabled,
  history,
  mailUrl,
  schedule,
  cancel,
  ttl,
} from "../../packages/db/followups";
import { asOwner } from "../../packages/db/delivery";
import { writable } from "../../packages/db/billing";
import type { Task } from "./automation";
import { sendMail } from "../../packages/providers/mail";

// Only a confirmed non-delivery is safe to retry. No SMTP path in this worker.
function refused(error: unknown) {
  return (
    error instanceof Error &&
    (error.cause as { code?: string } | undefined)?.code === "ECONNREFUSED"
  );
}
export async function followup(t: Task, mail = sendMail, now = Date.now()) {
  if (!enabled() || t.kind !== "followup") return;
  const w = t.workspace;
  const message = await asOwner(w, async (tx, owner) => {
    const lease = {
      workspace_id: w,
      id: t.id,
      lease_token: t.token,
      kind: "followup",
      subject: t.subject,
    };
    if (
      !(await tx.automation_queue.count({
        where: { ...lease, lease_until: { gt: new Date() } },
      }))
    )
      return;
    const row = await tx.followup_contacts.findFirst({
      where: { workspace_id: w, id: t.subject },
      include: { flow: true },
    });
    if (!row) {
      await tx.automation_queue.deleteMany({ where: lease });
      return;
    }
    const close = async (status: string, note: string) => {
      await cancel(tx, row);
      await tx.followup_contacts.update({
        where: { id: row.id },
        data: {
          status,
          revision: { increment: 1 },
          history: history(row, note),
        },
      });
    };
    if (
      row.withdrawn_at ||
      !["pending", "confirm", "queued", "sending"].includes(row.status)
    ) {
      await cancel(tx, row);
      return;
    }
    if (row.status === "sending")
      return close(
        "uncertain",
        "Delivery could not be confirmed. Automatic retries stopped.",
      );
    if (!row.confirmed_at && now >= row.requested_at.getTime() + ttl)
      return close("expired", "Confirmation expired");
    if (row.status === "confirm") {
      await schedule(tx, row, new Date(row.requested_at.getTime() + ttl));
      return;
    }
    if (
      !owner.valid ||
      owner.id !== row.actor ||
      owner.id !== row.flow.actor ||
      !demoEmail.safeParse(row.email).success
    )
      return close("stopped", "Owner access or destination changed");
    try {
      await writable(tx, w);
    } catch (error) {
      if (error instanceof ForbiddenException)
        return close("stopped", "Workspace is read-only");
      throw error;
    }
    if (!row.flow.active || process.env.OUTBOUND_PAUSED === "true") {
      await schedule(tx, row, new Date(now + 60000));
      return;
    }
    if (row.due.getTime() > now) {
      await schedule(tx, row, row.due);
      return;
    }
    const confirm = row.status === "pending";
    if (!confirm && !row.confirmed_at)
      return close("stopped", "Missing confirmation");
    const item = steps.parse(row.steps)[row.sent];
    if (!item) return close("complete", "Sequence finished");
    const workspace = await tx.workspace.findUniqueOrThrow({
      where: { id: w },
    });
    const name = workspace.name.replace(/[\r\n]/g, " ");
    const subject = confirm
      ? "Confirm quote emails from " + name
      : item.subject;
    const text =
      (confirm
        ? "Confirm your request for up to " +
          steps.parse(row.steps).length +
          " follow-up emails from " +
          name +
          ". The link expires in 24 hours.\n\nConfirm these emails:\n" +
          mailUrl(row, "confirm")
        : item.body + "\n\n" + name) +
      "\n\nUnsubscribe from quote emails\n" +
      mailUrl(row, "unsubscribe");
    // Consume this lease before I/O. Only a fresh claim after a crash can flag uncertainty.
    await tx.automation_queue.update({
      where: { id: t.id },
      data: { lease_token: crypto.randomUUID() },
    });
    // Commit the send intent before the mailbox call. A lost receipt cannot replay.
    await tx.followup_contacts.update({
      where: { id: row.id },
      data: {
        status: "sending",
        revision: { increment: 1 },
        attempts: { increment: 1 },
      },
    });
    return { confirm, subject, text, email: row.email };
  });
  if (!message) return;
  let outcome: "ok" | "refused" | "unknown" = "ok";
  try {
    await mail(message.email, message.subject, message.text);
  } catch (error) {
    outcome = refused(error) ? "refused" : "unknown";
  }
  await asOwner(w, async (tx) => {
    const row = await tx.followup_contacts.findFirst({
      where: { workspace_id: w, id: t.subject, status: "sending" },
    });
    if (!row) return;
    const list = steps.parse(row.steps);
    const retry = outcome === "refused" && row.attempts < 3;
    const sent = row.sent + Number(!message.confirm && outcome === "ok");
    const status = retry
      ? message.confirm
        ? "pending"
        : "queued"
      : outcome === "unknown"
        ? "uncertain"
        : outcome === "refused"
          ? "failed"
          : message.confirm
            ? "confirm"
            : sent === list.length
              ? "complete"
              : "queued";
    // Keep the full delay even when the mailbox takes time to acknowledge.
    const settledAt = Math.max(now, Date.now());
    const due = new Date(
      retry
        ? settledAt + 30000 * row.attempts
        : message.confirm
          ? row.requested_at.getTime() + ttl
          : settledAt + (list[sent]?.minutes ?? 0) * 60000,
    );
    const event = retry
      ? "Local inbox unavailable. Retry scheduled."
      : outcome === "unknown"
        ? "Delivery uncertain. No automatic resend."
        : outcome === "refused"
          ? "Inbox unavailable after 3 attempts"
          : message.confirm
            ? "Confirmation sent to Mailpit"
            : "Email " + sent + " sent to Mailpit";
    await tx.followup_contacts.update({
      where: { id: row.id },
      data: {
        due,
        sent,
        status,
        attempts: retry ? row.attempts : 0,
        history: history(row, event),
        revision: { increment: 1 },
      },
    });
    if (retry || status === "queued" || status === "confirm")
      await schedule(tx, row, due);
    else await cancel(tx, row);
    await tx.access_events.createMany({
      data: [
        {
          actor: row.actor,
          workspace_id: w,
          target: row.id,
          action: "followup_" + status,
        },
      ],
    });
  });
}
