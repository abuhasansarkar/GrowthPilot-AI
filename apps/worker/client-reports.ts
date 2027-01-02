import { planStop } from "../../packages/contracts/billing";
import { ForbiddenException } from "@nestjs/common";
import { nextWeekly } from "../../packages/contracts/agency";
import {
  defaultAccent,
  reportBrand,
  reportContent,
} from "../../packages/contracts/office";
import { day } from "../../packages/contracts/planner";
import { emptyReport, reportEmail } from "../../packages/contracts/report-mail";
import { writable } from "../../packages/db/billing";
import { compose } from "../../packages/db/client-reports";
import { asOwner } from "../../packages/db/delivery";
import { mailDays, shareReport } from "../../packages/db/report-mail";
import { localDay } from "../../packages/db/strategy";
import {
  EmailError,
  sendEmail,
  staysLocal,
} from "../../packages/providers/mail";
import { stopLinks } from "../../packages/providers/mail-stop";
import { done, held, later, type Task } from "./tasks";
const tries = 3;
// Writes the report once, then sends one email to each person. An email is
// marked before it leaves, so a crash can lose one but never repeat one.
export async function clientReportTask(
  t: Task,
  now = Date.now(),
  send: typeof sendEmail = sendEmail,
) {
  const { workspace: workspace_id } = t;
  const people = await asOwner(workspace_id, async (tx, owner) => {
    if (!(await held(tx, t))) return;
    const where = { workspace_id };
    const plan = await tx.client_report_plans.findUnique({ where });
    if (!plan?.next_at) {
      await done(tx, t);
      return;
    }
    const tell = (issue: string) =>
      tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${owner.id}],'automation',${"Weekly client report. " + issue},NULL)`;
    const stop = async (issue: string) => {
      await tx.client_report_plans.update({
        where,
        data: { issue, next_at: null, revision: { increment: 1 } },
      });
      await done(tx, t);
      await tell(issue);
    };
    if (!owner.valid || plan.actor !== owner.id)
      return stop("The owner changed. Turn it on again.");
    try {
      await writable(tx, workspace_id);
    } catch (e) {
      if (e instanceof ForbiddenException)
        return stop(planStop("turn the email on again"));
      throw e;
    }
    if (plan.next_at.getTime() <= now) {
      const { name, timezone } = await tx.workspace.findUniqueOrThrow({
        where: { id: workspace_id },
        select: { name: true, timezone: true },
      });
      const to = day(localDay(now, timezone), -1),
        from = day(to, -6);
      const saved = await tx.report_brands.findUnique({ where });
      const content = await compose(
        tx,
        workspace_id,
        {
          title: "Weekly report",
          from,
          to,
          note: plan.note,
          sales: plan.sales,
        },
        reportBrand.parse({
          name: saved?.name ?? name.slice(0, 80),
          accent: saved?.accent ?? defaultAccent,
          contact: saved?.contact ?? "",
        }),
        now,
      );
      const next_at = new Date(
        nextWeekly(plan.weekday, plan.clock, timezone, now),
      );
      if (emptyReport(content)) {
        const issue =
          "There was nothing to report last week, so no email went out.";
        await tx.client_report_plans.update({
          where,
          data: { issue, next_at, timezone },
        });
        await later(tx, t, next_at.getTime());
        await tell(issue);
        return;
      }
      const { id } = await tx.client_reports.create({
        data: { workspace_id, content, logo: saved?.logo, state: "published" },
      });
      await tx.client_report_people.updateMany({
        where: { workspace_id, stopped_at: null },
        data: { report: id, attempts: 0 },
      });
      await tx.client_report_plans.update({
        where,
        data: { issue: null, next_at, timezone, sent_at: new Date(now) },
      });
      // People with an account see it in the app. Nobody gets two emails.
      const emails = (
        await tx.client_report_people.findMany({
          where: { workspace_id, stopped_at: null },
          select: { email: true },
        })
      ).map((p) => p.email);
      const readers = await tx.memberships.findMany({
        where: {
          workspace_id,
          role: { in: ["reviewer", "viewer"] },
          user: { email: { notIn: emails } },
        },
        select: { user_id: true },
      });
      if (readers.length)
        await tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,${readers.map((r) => r.user_id)}::text[],'client_report','A new report is ready',NULL)`;
    }
    return tx.client_report_people.findMany({
      where: { workspace_id, report: { not: null }, stopped_at: null },
      orderBy: { added_at: "asc" },
      select: { id: true },
    });
  });
  if (!people) return;
  for (const { id } of people) {
    const letter = await asOwner(workspace_id, async (tx) => {
      const person = await tx.client_report_people.findFirst({
        where: {
          workspace_id,
          id,
          stopped_at: null,
          report: { not: null },
          item: { state: "published" },
        },
        include: { item: true },
      });
      // Withdrawn or stopped in the meantime.
      const content = person && reportContent.parse(person.item!.content);
      if (!person || (content!.simulated && !staysLocal(person.email))) {
        await tx.client_report_people.updateMany({
          where: { workspace_id, id },
          data: { report: null },
        });
        if (person)
          await tx.client_report_plans.update({
            where: { workspace_id },
            data: {
              issue:
                "Test data never goes to a real address, so no email went out.",
            },
          });
        return;
      }
      const link = await shareReport(
        tx,
        workspace_id,
        person.report!,
        mailDays,
        process.env.APP_URL!,
      );
      await tx.client_report_people.update({
        where: { id },
        data: {
          report: null,
          attempts: { increment: 1 },
          sent_at: new Date(now),
        },
      });
      const stop = stopLinks({
        kind: "report",
        workspace: workspace_id,
        id,
        token: person.stop_token,
      });
      return {
        ...person,
        share: link.share,
        attempt: person.attempts + 1,
        stop: stop.oneClick,
        mail: reportEmail(content!, link, stop.page),
      };
    });
    if (!letter) continue;
    try {
      await send(
        { to: letter.email, ...letter.mail },
        {
          unsubscribe: letter.stop,
        },
      );
    } catch (e) {
      const again =
        e instanceof EmailError && e.retryable && letter.attempt < tries;
      await asOwner(workspace_id, async (tx) => {
        await tx.report_shares.update({
          where: { id: letter.share },
          data: { revoked_at: new Date() },
        });
        await tx.client_report_people.updateMany({
          where: { workspace_id, id, stopped_at: null },
          data: {
            sent_at: letter.sent_at,
            report: again ? letter.report : null,
          },
        });
        if (!again)
          await tx.client_report_plans.update({
            where: { workspace_id },
            data: {
              issue:
                "The email to " +
                letter.email +
                " did not go out. Check the address.",
            },
          });
      });
    }
  }
  await asOwner(workspace_id, async (tx) => {
    const plan = await tx.client_report_plans.findUnique({
      where: { workspace_id },
    });
    if (!plan?.next_at) {
      await done(tx, t);
      return;
    }
    const open = await tx.client_report_people.count({
      where: { workspace_id, report: { not: null }, stopped_at: null },
    });
    await later(tx, t, open ? now + 600000 : plan.next_at.getTime());
  });
}
