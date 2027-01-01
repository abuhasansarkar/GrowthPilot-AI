import type { Prisma } from "@prisma/client";
import { conditionsOf, evaluateRule } from "../../packages/db/rule-conditions";
import { briefingTask } from "./briefing";
import { clientReportTask } from "./client-reports";
import { journeyTask } from "./journeys";
import { askTask, leadTask } from "./leads";
import { reportTask } from "./weekly-reports";
import { newsTask } from "./customer-mail";
import { googleTask } from "./google";
import { waitingTask } from "./waiting";
import { crmTask } from "./crm";
import { planTask } from "./plan";
import { followup } from "./followups";
import { expo, pushTask } from "./push";
import { done, held, later, type Task } from "./tasks";
import { db } from "../../packages/db";
import { asOwner, connected, Held } from "../../packages/db/delivery";
import {
  checkSource,
  context,
  packHash,
  reviewData,
} from "../../packages/db/planner";
import { place, planned } from "../../packages/db/schedule";
import { channelAccounts } from "../../packages/db/channels";
import { networkFor } from "../../packages/contracts/demo";
import { siteTarget } from "../../packages/db/wordpress";
import {
  defaults,
  emailAt,
  quietUntil,
  urgentNotices,
  nextWeekly,
  draftWindow,
  noticePages,
  noticeText,
  type Preferences,
} from "../../packages/contracts/agency";
import { TimeError, wall } from "../../packages/contracts/calendar";
import {
  Correction,
  day,
  type Snapshot,
} from "../../packages/contracts/planner";
import type { Review } from "../../packages/contracts/review";
import { generate, validatePack } from "../../packages/contracts/studio";
import { sendEmail, sendMail } from "../../packages/providers/mail";
import { compile } from "../../packages/providers/planner";
type Tx = Prisma.TransactionClient;
export type { Task };
// Provider imports are claimed apart, so a slow answer never delays notices.
export function claimTasks(
  workspace?: string,
  imports = false,
): Promise<Task[]> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.dispatcher','on',true)`;
    return tx.$queryRaw<Task[]>`
      UPDATE automation_queue SET lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
      WHERE id IN (SELECT id FROM automation_queue WHERE next_at<=now() AND (lease_until IS NULL OR lease_until<now())
        AND (kind='insights')=${imports}
        AND (${workspace ?? null}::uuid IS NULL OR workspace_id=${workspace ?? null}::uuid)
        ORDER BY next_at LIMIT ${imports ? 1 : 20} FOR UPDATE SKIP LOCKED)
      RETURNING id,workspace_id AS workspace,kind,subject,lease_token AS token`;
  });
}
const tell = (tx: Tx, workspace: string, user: string, text: string) =>
  tx.$executeRaw`SELECT notify_members(${workspace}::uuid,ARRAY[${user}],'automation',${text},NULL)`;
async function notify(t: Task, mail: typeof sendMail, now: number) {
  const { workspace: workspace_id, subject: user_id } = t;
  const batch = await asOwner(workspace_id, async (tx) => {
    if (!(await held(tx, t))) return;
    const seat = await tx.memberships.findFirst({
      where: { workspace_id, user_id, user: { emailVerified: true } },
      include: { user: true, workspaces: true },
    });
    const unsent = {
      workspace_id,
      user_id,
      emailed_at: null,
      read_at: null,
    };
    const waiting = seat
      ? await tx.notices.findMany({
          where: unsent,
          orderBy: { created_at: "asc" },
          take: 50,
        })
      : [];
    const prefs = ((await tx.notification_preferences.findUnique({
      where: { workspace_id_user_id: { workspace_id, user_id } },
    })) ?? defaults(seat?.workspaces.timezone ?? "UTC")) as Preferences;
    // A customer who waits for a quote does not wait for the daily email.
    const hurry =
      seat && prefs.mode === "daily"
        ? await tx.notices.findMany({
            where: { ...unsent, kind: { in: urgentNotices } },
            orderBy: { created_at: "asc" },
            take: 50,
          })
        : [];
    const soon = !!hurry.length && quietUntil(prefs, now) <= now;
    const rows = soon ? hurry : waiting;
    const first = rows[0]?.created_at.getTime();
    const due = !first
      ? undefined
      : soon
        ? now
        : hurry.length
          ? Math.min(emailAt(prefs, first, now)!, quietUntil(prefs, now))
          : emailAt(prefs, first, now);
    if (!seat || !due) {
      await done(tx, t);
      return;
    }
    if (due > now) {
      await later(tx, t, due);
      return;
    }
    const ids = rows.map((r) => r.id);
    await tx.notices.updateMany({
      where: { id: { in: ids } },
      data: { emailed_at: new Date() },
    });
    if (rows.length === 50 || waiting.length > rows.length)
      await later(tx, t, now);
    else await done(tx, t);
    const pages = new Set(rows.map((r) => noticePages[r.kind] ?? "reviews"));
    const path =
      seat.role === "reviewer"
        ? "portal"
        : pages.size === 1
          ? [...pages][0]
          : "reviews";
    return {
      ids,
      to: seat.user.email,
      subject:
        rows.length +
        (rows.length === 1 ? " update from " : " updates from ") +
        seat.workspaces.name,
      text:
        rows
          .map((r) => (noticeText[r.kind] ?? "Update") + ": " + r.title)
          .join("\n") +
        "\n\nOpen it in GrowthPilot: " +
        process.env.APP_URL +
        "/workspace/" +
        path +
        "/" +
        workspace_id,
    };
  });
  if (!batch) return;
  try {
    await mail(batch.to, batch.subject, batch.text);
  } catch {
    await asOwner(workspace_id, async (tx) => {
      await tx.notices.updateMany({
        where: { id: { in: batch.ids } },
        data: { emailed_at: null },
      });
      const next_at = new Date(now + 300000);
      await tx.automation_queue.upsert({
        where: {
          workspace_id_kind_subject: {
            workspace_id,
            kind: "notify",
            subject: user_id,
          },
        },
        create: { workspace_id, kind: "notify", subject: user_id, next_at },
        update: { next_at, lease_token: null, lease_until: null },
      });
    });
  }
}
async function scheduleItem(t: Task) {
  const { workspace: workspace_id, subject: review_id } = t;
  await asOwner(workspace_id, async (tx, owner) => {
    if (!(await held(tx, t))) return;
    const item = await tx.batch_items.findFirst({
      where: { workspace_id, review_id, batches: { state: "active" } },
      include: { batches: true, reviews: { include: { publications: true } } },
    });
    await done(tx, t);
    const r = item?.reviews as unknown as Review | undefined;
    const existing = item?.reviews.publications;
    if (
      !item ||
      !r ||
      r.state !== "approved" ||
      (existing && existing.status !== "cancelled")
    )
      return;
    const where = {
      batch_id_review_id: { batch_id: item.batch_id, review_id },
    };
    try {
      if (!owner.valid || item.batches.actor !== owner.id)
        throw new Held("Owner access changed. Authorize a new batch.");
      if (item.hash !== r.hash)
        throw new Held("The item differs from the authorized one.");
      await place(
        tx,
        owner.id,
        owner.member,
        workspace_id,
        r,
        planned(r),
        undefined,
        "batch_scheduled",
      );
      await tx.batch_items.update({ where, data: { reason: null } });
    } catch (e) {
      if (!(e instanceof Held || e instanceof TimeError)) throw e;
      await tx.batch_items.update({ where, data: { reason: e.message } });
      await tell(tx, workspace_id, owner.id, "Not scheduled. " + e.message);
    }
  });
}
import { reserve, writable } from "../../packages/db/billing";
import { ForbiddenException } from "@nestjs/common";
async function runRule(t: Task, now: number) {
  const { workspace: workspace_id, subject: id } = t;
  try {
    await asOwner(workspace_id, async (tx, owner) => {
      if (!(await held(tx, t))) return;
      const rule = await tx.rules.findFirst({ where: { workspace_id, id } });
      if (rule?.state !== "active") {
        await done(tx, t);
        return;
      }
      if (rule.next_run.getTime() > now) {
        await later(tx, t, rule.next_run.getTime());
        return;
      }
      if (!owner.valid || rule.actor !== owner.id)
        throw new Held("Owner access changed. Resume the rule to take over.");
      if (
        !(await tx.memberships.count({
          where: {
            workspace_id,
            id: rule.reviewer,
            role: { in: ["owner", "reviewer"] },
          },
        }))
      )
        throw new Held("The reviewer no longer has access. Create a new rule.");
      await writable(tx, workspace_id);
      const today = wall(now, rule.timezone).slice(0, 10),
        month = today.slice(0, 7),
        end = day(today, 7);
      const used = await tx.rule_runs.aggregate({
        where: { workspace_id, rule_id: id, month },
        _sum: { created: true },
      });
      const left = rule.monthly_cap - (used._sum.created ?? 0);
      const check = await evaluateRule(
        tx,
        workspace_id,
        rule.reviewer,
        rule.campaign_id,
        conditionsOf(rule),
      );
      const skipped = check.reasons.length > 0;
      const eligible = !skipped && left > 0;
      const facebook = eligible
        ? ((await connected(tx, workspace_id, owner.id)) ?? undefined)
        : undefined;
      const site = eligible ? await siteTarget(tx, workspace_id) : null;
      const accounts = eligible
        ? await channelAccounts(tx, workspace_id, owner.id)
        : {};
      let campaign_id = rule.campaign_id,
        created = 0,
        capped = left <= 0;
      for (let turn = 0; turn < 3 && !skipped && !capped; turn++) {
        const row = await tx.campaigns.findFirstOrThrow({
          where: { workspace_id, id: campaign_id },
        });
        const s = row.snapshot as Snapshot;
        if (s.cancelled || !s.plan)
          throw new Held("The campaign was cancelled or is not compiled.");
        const last = day(s.brief.start, 27);
        const reviewed = new Set(
          (
            await tx.reviews.findMany({
              where: { workspace_id, campaign_id },
              select: { slot: true },
            })
          ).map((r) => r.slot),
        );
        const { due, limited } = draftWindow(
          s.plan.weeks.flatMap((w) => w.items),
          reviewed,
          today,
          left - created,
        );
        capped = limited > 0;
        if (due.length) {
          await checkSource(tx, workspace_id, s);
          let version = await tx.studio_versions.findFirst({
            where: { workspace_id, campaign_id },
            orderBy: { revision: "desc" },
          });
          if (version && version.campaign_revision !== row.revision)
            throw new Held("The plan changed. Open Content Studio first.");
          if (!version) {
            await reserve(
              tx,
              workspace_id,
              s.plan.weeks.flatMap((w) => w.items).length,
              "automation",
            );
            const snapshot = {
              items: s.plan.weeks
                .flatMap((w) => w.items)
                .map((_, i) => generate(s, i)),
              tags: "",
              folder: "Drafts",
              ideas: "",
            };
            const problem = validatePack(snapshot, s);
            if (problem) throw new Held(problem);
            version = await tx.studio_versions.create({
              data: {
                workspace_id,
                campaign_id,
                revision: 1,
                campaign_revision: row.revision,
                author: rule.actor,
                snapshot,
                hash: packHash(snapshot, s),
              },
            });
          }
          for (const slot of due) {
            const item = generate(s, slot);
            const page =
              item.channel === "Facebook" &&
              (facebook?.simulated ||
                !new URL(item.cta).hostname.endsWith(".test"))
                ? facebook
                : undefined;
            const network = networkFor(item.channel);
            await tx.reviews.create({
              data: {
                workspace_id,
                campaign_id,
                revision: version.revision,
                slot,
                reviewer: rule.reviewer,
                ...reviewData(version, slot, s, {
                  target: item.channel === "WordPress" ? site : null,
                  facebook: page,
                  channel: network && accounts[network],
                }),
                history: [
                  {
                    id: crypto.randomUUID(),
                    actor: rule.actor,
                    action: "submitted",
                    text: "Weekly rule",
                    parent: null,
                    at: new Date().toISOString(),
                  },
                ],
              },
            });
            created++;
          }
        }
        if (last < end && created >= left) capped = true;
        if (last >= end || capped) break;
        // Continue with the same brief in the next four weeks.
        let start = day(s.brief.start, 28);
        while (day(start, 27) <= today) start = day(start, 28);
        const brief = { ...s.brief, start };
        await reserve(tx, workspace_id, 1, "planner");
        const { sources, ctas } = await context(tx, workspace_id);
        const snapshot: Snapshot = {
          ...s,
          brief,
          plan: compile(brief, sources, ctas),
        };
        campaign_id = (
          await tx.campaigns.create({ data: { workspace_id, snapshot } })
        ).id;
      }
      const reason = skipped
        ? "Skipped. " + check.reasons.join(" ")
        : capped
          ? "Monthly cap reached. Remaining drafts were not created."
          : created
            ? null
            : "No new items to draft in the next seven days.";
      await tx.rule_runs.create({
        data: {
          workspace_id,
          rule_id: id,
          occurrence: rule.next_run,
          month,
          created,
          reason,
        },
      });
      const next = nextWeekly(rule.weekday, rule.time, rule.timezone, now);
      await tx.rules.update({
        where: { id },
        data: {
          campaign_id,
          next_run: new Date(next),
          updated_at: new Date(),
          revision: { increment: 1 },
        },
      });
      await later(tx, t, next);
      await tx.access_events.createMany({
        data: [
          {
            workspace_id,
            actor: rule.actor,
            action: skipped ? "rule_skipped" : "rule_run",
            target: id,
          },
        ],
      });
      if (capped && !skipped) await tell(tx, workspace_id, owner.id, reason!);
    });
  } catch (e) {
    if (!(
      e instanceof Held ||
      e instanceof Correction ||
      e instanceof ForbiddenException
    ))
      throw e;
    await asOwner(workspace_id, async (tx, owner) => {
      await tx.rules.update({
        where: { id },
        data: {
          state: "paused",
          reason: e.message,
          updated_at: new Date(),
          revision: { increment: 1 },
        },
      });
      await done(tx, t);
      await tell(tx, workspace_id, owner.id, "Rule paused. " + e.message);
    });
  }
}
export async function processTask(
  t: Task,
  mail = sendMail,
  now = Date.now(),
  phones = expo,
  letters = sendEmail,
) {
  if (t.kind === "journey") await journeyTask(t, now);
  else if (t.kind === "briefing") await briefingTask(t, now);
  else if (t.kind === "lead") await leadTask(t, now);
  else if (t.kind === "ask") await askTask(t);
  else if (t.kind === "waiting") await waitingTask(t, now);
  else if (t.kind === "google") await googleTask(t, now);
  else if (t.kind === "plan") await planTask(t, now);
  else if (t.kind === "news") await newsTask(t, now, letters);
  else if (t.kind === "client_report") await clientReportTask(t, now, letters);
  else if (t.kind === "report") await reportTask(t, now);
  else if (t.kind === "crm") await crmTask(t);
  else if (t.kind === "followup") await followup(t, mail, now);
  else if (t.kind === "notify") await notify(t, mail, now);
  else if (t.kind === "push") await pushTask(t, phones, now);
  else if (t.kind === "batch") await scheduleItem(t);
  else if (t.kind === "rule") await runRule(t, now);
  console.info(JSON.stringify({ event: "automation", kind: t.kind, id: t.id }));
}
