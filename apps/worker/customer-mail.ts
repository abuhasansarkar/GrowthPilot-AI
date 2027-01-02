import { planStop } from "../../packages/contracts/billing";
import { ForbiddenException } from "@nestjs/common";
import {
  letter,
  newsEmail,
  type Setup,
} from "../../packages/contracts/customer-mail";
import { writable } from "../../packages/db/billing";
import { readPeople } from "../../packages/db/customer-mail";
import { asOwner } from "../../packages/db/delivery";
import {
  EmailError,
  newsHourly,
  newsMode,
  sendEmail,
  staysLocal,
} from "../../packages/providers/mail";
import { stopLinks } from "../../packages/providers/mail-stop";
import { done, held, later, type Task } from "./tasks";
const batch = 10,
  minute = 60000;
// A refusal that passes is mostly the limit of the mail service for an hour or a
// day. So the whole letter waits, longer each time the same person is refused.
const pauses = [10, 60, 360, 1440].map((n) => n * minute);
type Tx = Parameters<Parameters<typeof asOwner>[1]>[0];
// Sends one letter in small steps. A person is marked before the email leaves,
// so a crash can lose one email but never repeat one.
export async function newsTask(
  t: Task,
  now = Date.now(),
  send: typeof sendEmail = sendEmail,
) {
  const { workspace: workspace_id, subject: id } = t;
  const key = { workspace_id_id: { workspace_id, id } };
  const pause = async (tx: Tx, owner: string, issue: string) => {
    const { count } = await tx.news_letters.updateMany({
      where: { workspace_id, id, state: "sending" },
      data: { state: "paused", issue, revision: { increment: 1 } },
    });
    await tx.automation_queue.deleteMany({ where: { id: t.id } });
    if (count)
      await tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${owner}],'automation',${"Customer email paused. " + issue},NULL)`;
  };
  const work = await asOwner(workspace_id, async (tx, owner) => {
    if (!(await held(tx, t))) return;
    const row = await tx.news_letters.findUnique({ where: key }),
      from = await tx.news_setup.findUnique({ where: { workspace_id } });
    if (row?.state !== "sending" || !from) {
      await done(tx, t);
      return;
    }
    if (!owner.valid || row.actor !== owner.id)
      return pause(tx, owner.id, "The owner changed. Check it and continue.");
    if (newsMode() === "off")
      return pause(tx, owner.id, "Sending is turned off on this server.");
    try {
      await writable(tx, workspace_id);
    } catch (e) {
      if (e instanceof ForbiddenException)
        return pause(tx, owner.id, planStop("continue the email"));
      throw e;
    }
    const hourly = newsHourly();
    let room = batch;
    if (hourly) {
      const [lately] = await tx.$queryRaw<
        { n: number }[]
      >`SELECT news_sent_lately() AS n`;
      room = Math.min(batch, hourly - (lately?.n ?? 0));
    }
    // One address that is refused again and again does not hold up the others.
    const waiting = await tx.news_sends.findMany({
      where: { workspace_id, letter: id, state: "waiting" },
      orderBy: [{ attempts: "asc" }, { customer: "asc" }],
      take: Math.max(1, room),
    });
    if (waiting.length && room < 1) {
      await later(tx, t, now + 5 * minute);
      return;
    }
    if (!waiting.length) {
      await tx.news_letters.update({
        where: key,
        data: {
          state: "sent",
          finished_at: new Date(now),
          revision: { increment: 1 },
        },
      });
      await done(tx, t);
      return;
    }
    return { content: letter.parse(row.content), from, waiting };
  });
  if (!work) return;
  const { content, waiting } = work;
  const { name, reply, address } = work.from;
  const from: Setup = { name, reply, address };
  for (const { customer } of waiting) {
    const who = { workspace_id, letter: id, customer };
    const mail = await asOwner(workspace_id, async (tx) => {
      // Cancelled or paused in the meantime.
      if (
        !(await tx.news_letters.count({
          where: { workspace_id, id, state: "sending" },
        }))
      )
        return;
      const { count } = await tx.news_sends.updateMany({
        where: { ...who, state: "waiting" },
        data: {
          state: "sent",
          sent_at: new Date(now),
          attempts: { increment: 1 },
        },
      });
      if (!count) return;
      // Somebody may have pressed stop since the list was made.
      const person = (await readPeople(tx, workspace_id)).find(
        (p) => p.customer === customer && p.state === "agreed",
      );
      if (!person || (newsMode() === "local" && !staysLocal(person.email))) {
        await tx.news_sends.updateMany({
          where: who,
          data: { state: "skipped", sent_at: null },
        });
        return;
      }
      const row = await tx.news_sends.findFirstOrThrow({ where: who });
      const consent = await tx.news_consents.findFirstOrThrow({
        where: { workspace_id, customer },
      });
      return {
        person,
        attempt: row.attempts,
        stop: stopLinks({
          kind: "news",
          workspace: workspace_id,
          id: consent.id,
          token: consent.stop_token,
        }),
      };
    });
    if (!mail) continue;
    const { person, stop, attempt } = mail;
    try {
      await send(
        {
          to: person.email,
          ...newsEmail(content, from, { name: person.name, stop: stop.page }),
        },
        {
          from: from.name,
          replyTo: from.reply,
          unsubscribe: stop.oneClick,
        },
      );
    } catch (e) {
      const known = e instanceof EmailError ? e : null;
      // The server refuses everybody, not this one person.
      const everybody = known?.code === "settings" || known?.code === "login";
      const rest = known?.retryable ? pauses[attempt - 1] : undefined;
      const again = everybody || rest;
      await asOwner(workspace_id, async (tx, owner) => {
        await tx.news_sends.updateMany({
          where: who,
          data: { state: again ? "waiting" : "failed", sent_at: null },
        });
        if (everybody)
          await pause(tx, owner.id, "The mail server refused the login.");
        else if (rest) await later(tx, t, now + rest);
      });
      if (again) return;
    }
  }
  await asOwner(workspace_id, (tx) => later(tx, t, now + 5000));
}
