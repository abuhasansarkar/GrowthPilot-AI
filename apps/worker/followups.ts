import { ForbiddenException } from "@nestjs/common";
import { steps } from "../../packages/contracts/followups";
import {
  forgotten,
  history,
  mailUrl,
  oneClick,
  recipient,
  schedule,
  cancel,
  ttl,
} from "../../packages/db/followups";
import { features, rehearsal } from "../../packages/providers/features";
import { frozen } from "../../packages/providers/release";
import { asOwner } from "../../packages/db/delivery";
import { writable } from "../../packages/db/billing";
import type { Task } from "./automation";
import { EmailError, sendMail } from "../../packages/providers/mail";

type Outcome = "ok" | "refused" | "rejected" | "unknown";
// Only an email that was certainly not accepted may be sent again.
function failed(error: unknown): Outcome {
  if (error instanceof EmailError) {
    if (error.retryable || ["login", "settings"].includes(error.code))
      return "refused";
    // The mail server knows that this address does not work.
    return error.code === "unreachable" ? "unknown" : "rejected";
  }
  return error instanceof Error &&
    (error.cause as { code?: string } | undefined)?.code === "ECONNREFUSED"
    ? "refused"
    : "unknown";
}
// Minutes until the next attempt. A mail server may ask to come back later.
const waits = [1, 5, 30, 120];
// Handbook: a provider gets at most five attempts.
const retryAfter = (attempts: number) =>
  rehearsal()
    ? attempts < 3
      ? 30000 * attempts
      : null
    : attempts <= waits.length
      ? waits[attempts - 1]! * 60000
      : null;
export async function followup(t: Task, mail = sendMail, now = Date.now()) {
  if (!features().followups || t.kind !== "followup") return;
  const demo = rehearsal();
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
          // Without an answer there is no permission to keep the address.
          ...(status === "expired" && !demo
            ? forgotten(row, note + ". Address removed.")
            : {}),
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
      !recipient().safeParse(row.email).success
    )
      return close("stopped", "Owner access or destination changed");
    try {
      await writable(tx, w);
    } catch (error) {
      if (error instanceof ForbiddenException)
        return close("stopped", "Workspace is read-only");
      throw error;
    }
    const { reply_to, address } = row.flow;
    if (!row.flow.active || frozen(w) || (!demo && !(reply_to && address))) {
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
      (address ? "\n" + address : "") +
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
    const as = demo
      ? {}
      : {
          from: name + " via GrowthPilot",
          replyTo: reply_to!,
          unsubscribe: oneClick(row),
        };
    return { confirm, subject, text, email: row.email, as };
  });
  if (!message) return;
  let outcome: Outcome = "ok";
  try {
    await mail(message.email, message.subject, message.text, message.as);
  } catch (error) {
    outcome = failed(error);
  }
  await asOwner(w, async (tx) => {
    const row = await tx.followup_contacts.findFirst({
      where: { workspace_id: w, id: t.subject, status: "sending" },
    });
    if (!row) return;
    const list = steps.parse(row.steps);
    const pause = outcome === "refused" ? retryAfter(row.attempts) : null,
      retry = pause !== null;
    const sent = row.sent + Number(!message.confirm && outcome === "ok");
    const status = retry
      ? message.confirm
        ? "pending"
        : "queued"
      : outcome === "unknown"
        ? "uncertain"
        : outcome !== "ok"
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
        ? settledAt + pause
        : message.confirm
          ? row.requested_at.getTime() + ttl
          : settledAt + (list[sent]?.minutes ?? 0) * 60000,
    );
    const place = demo ? " to Mailpit" : "",
      server = demo ? "Local inbox" : "Mail server";
    const event = retry
      ? server + " unavailable. Retry scheduled."
      : outcome === "unknown"
        ? "Delivery uncertain. No automatic resend."
        : outcome === "rejected"
          ? "The mail server refused this address"
          : outcome === "refused"
            ? server + " unavailable after " + row.attempts + " attempts"
            : message.confirm
              ? "Confirmation sent" + place
              : "Email " + sent + " sent" + place;
    const ended = !demo && status === "failed" && !row.confirmed_at;
    await tx.followup_contacts.update({
      where: { id: row.id },
      data: {
        due,
        sent,
        status,
        attempts: retry ? row.attempts : 0,
        history: history(row, event),
        ...(ended ? forgotten(row, event + ". Address removed.") : {}),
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
