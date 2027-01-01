import {
  automationResult,
  automationView,
  portalView,
} from "../../packages/contracts/automation-responses";
import { JsonBody, Creates, Returns } from "./api-body";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiQuery } from "@nestjs/swagger";
import type { Request } from "express";
import {
  conditionColumns,
  conditionsOf,
  evaluateRule,
} from "../../packages/db/rule-conditions";
import type { Prisma } from "@prisma/client";
import * as shape from "../../packages/contracts/responses";
import { z } from "zod";
import { enabled as localFollowups } from "../../packages/db/followups";
import { principal, type Actor } from "./identity";
import { audit, limited, member, parse, scoped } from "./workspaces";
import { demoName } from "../../packages/contracts/demo";
import {
  automation,
  defaults,
  nextWeekly,
  draftWindow,
  type RulePreview,
  preferences,
  type AutomationData,
  type Inbox,
  type PortalData,
  type PortalItem,
  type Preferences,
} from "../../packages/contracts/agency";
import { pending, wall, type Status } from "../../packages/contracts/calendar";
import { day, type Snapshot } from "../../packages/contracts/planner";
import { html, unresolved, type Review } from "../../packages/contracts/review";
import { rulesProblem } from "../../packages/contracts/waiting";
import { deliverable, planned, where } from "../../packages/db/schedule";
import { readRules } from "../../packages/db/waiting";
type Tx = Prisma.TransactionClient;
const paragraphs = (r: Review) =>
  r.snapshot.item.blocks.content.flatMap((p) =>
    p.content[0]!.text.split(/\n+/),
  );
async function owner(tx: Tx, actor: Actor, id: string) {
  const m = await member(tx, actor, id);
  if (m.role !== "owner") throw new ForbiddenException();
  return m;
}
const enqueue = (
  tx: Tx,
  workspace_id: string,
  kind: string,
  subject: string,
  next_at = new Date(),
) =>
  tx.automation_queue.upsert({
    where: {
      workspace_id_kind_subject: { workspace_id, kind, subject },
    },
    create: { workspace_id, kind, subject, next_at },
    update: { next_at, lease_token: null, lease_until: null },
  });
const settleRequest = z.discriminatedUnion("action", [
  // Without a list, everything counts as read.
  z.strictObject({
    action: z.literal("read"),
    ids: z.array(z.uuid()).min(1).max(100).optional(),
  }),
  z.strictObject({ action: z.literal("preferences"), preferences }),
]);
// Names a role instead of a person, so a client learns no team identities.
export async function seatNames(tx: Tx, workspace_id: string, me: string) {
  const roles = new Map(
    (
      await tx.memberships.findMany({
        where: { workspace_id },
        select: { user_id: true, role: true },
      })
    ).map((x) => [x.user_id, x.role]),
  );
  return (id: string) =>
    id === me
      ? "You"
      : ({ owner: "Agency owner", editor: "Editor", reviewer: "Reviewer" }[
          roles.get(id) ?? ""
        ] ?? "Former member");
}
export function portalItem(
  r: Review,
  p: Prisma.publicationsGetPayload<object> | null,
  before: Review | null | undefined,
  by: (id: string) => string,
): PortalItem {
  const { item, facebook, target, article } = r.snapshot;
  const open = new Set(unresolved(r.history).map((e) => e.id));
  return {
    id: r.id,
    version: r.version,
    revision: r.revision,
    state: r.state,
    channel: item.channel,
    title: item.title,
    html: item.channel === "WordPress" ? html(item) : "",
    caption: paragraphs(r).join("\n\n"),
    link: article ? "The published address of: " + article.title : item.cta,
    alt: item.graphic?.alt ?? null,
    destination: demoName(r.snapshot) ?? (where(r) || "Export only"),
    simulated: demoName(r.snapshot)
      ? true
      : (facebook?.simulated ?? target?.site.endsWith(".test") ?? false),
    planned: planned(r),
    timezone: r.snapshot.timezone,
    previous: before
      ? {
          revision: before.revision,
          title: before.snapshot.item.title,
          text: paragraphs(before),
        }
      : null,
    text: paragraphs(r),
    comments: r.history
      .filter((e) => e.action === "comment")
      .map((e) => ({
        id: e.id,
        parent: e.parent,
        by: by(e.actor),
        at: e.at,
        text: e.text,
        open: open.has(e.parent ?? e.id),
      })),
    history: r.history.map((e) => ({
      at: e.at,
      by: by(e.actor),
      action: e.action,
    })),
    delivery: r.delivery?.status ?? null,
    schedule: p
      ? {
          id: p.id,
          revision: p.revision,
          status: p.status as Status,
          local: p.local,
          due: p.due_utc.toISOString(),
        }
      : null,
  };
}
@Controller("v1/workspaces/:wid")
export class Agency {
  // Shows only items assigned to this person, without cost or team identities.
  @Get("portal")
  @Returns(portalView)
  @Header("Cache-Control", "private, no-store")
  async portal(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
  ): Promise<PortalData> {
    const actor = await principal(req);
    return scoped(actor, workspace_id, async (tx) => {
      const m = await member(tx, actor, workspace_id);
      if (!["owner", "reviewer"].includes(m.role))
        throw new ForbiddenException();
      const by = await seatNames(tx, workspace_id, actor.id);
      const rows = await tx.reviews.findMany({
        where: { workspace_id, reviewer: m.id },
        include: { publications: true },
        orderBy: { updated_at: "desc" },
        take: 200,
      });
      const { name } = await tx.workspace.findUniqueOrThrow({
        where: { id: workspace_id },
      });
      const list = rows as unknown as Review[];
      return {
        name,
        role: m.role,
        items: list.map((r, i) =>
          portalItem(
            r,
            rows[i]!.publications,
            list
              .filter(
                (x) =>
                  x.campaign_id === r.campaign_id &&
                  x.slot === r.slot &&
                  x.revision < r.revision,
              )
              .sort((a, b) => b.revision - a.revision)[0],
            by,
          ),
        ),
      };
    });
  }
  @Get("notices")
  @Returns(shape.notices)
  @ApiQuery({
    name: "limit",
    required: false,
    schema: { type: "integer", minimum: 1, maximum: 50, default: 30 },
  })
  @ApiQuery({ name: "cursor", type: String, format: "uuid", required: false })
  @Header("Cache-Control", "private, no-store")
  async notices(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Query() query: unknown,
  ): Promise<Inbox> {
    const actor = await principal(req);
    const { limit, cursor } = parse(
      z.strictObject({ limit: limited, cursor: z.uuid().optional() }),
      query,
    );
    const size = Number(limit ?? 30);
    return scoped(actor, workspace_id, async (tx) => {
      const m = await member(tx, actor, workspace_id);
      const mine = { workspace_id, user_id: actor.id };
      const saved = await tx.notification_preferences.findUnique({
        where: { workspace_id_user_id: mine },
      });
      const { timezone } = await tx.workspace.findUniqueOrThrow({
        where: { id: workspace_id },
      });
      const rows = await tx.notices.findMany({
        where: mine,
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        take: size + 1,
      });
      return {
        role: m.role,
        unread: await tx.notices.count({ where: { ...mine, read_at: null } }),
        nextCursor: rows.length > size ? rows[size - 1]!.id : null,
        items: rows.slice(0, size).map((n) => ({
          id: n.id,
          review: n.review_id,
          kind: n.kind,
          title: n.title,
          at: n.created_at.toISOString(),
          read: !!n.read_at,
        })),
        preferences: saved
          ? {
              mode: saved.mode as Preferences["mode"],
              digest: saved.digest,
              quiet_start: saved.quiet_start,
              quiet_end: saved.quiet_end,
              timezone: saved.timezone,
            }
          : defaults(timezone),
      };
    });
  }
  @Post("notices")
  @Creates(shape.done)
  @JsonBody(settleRequest)
  async settle(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(settleRequest, raw);
    return scoped(actor, workspace_id, async (tx) => {
      await member(tx, actor, workspace_id);
      const mine = { workspace_id, user_id: actor.id };
      if (input.action === "read")
        await tx.notices.updateMany({
          where: {
            ...mine,
            read_at: null,
            ...(input.ids ? { id: { in: input.ids } } : {}),
          },
          data: { read_at: new Date() },
        });
      else {
        const data = { ...input.preferences, updated_at: new Date() };
        await tx.notification_preferences.upsert({
          where: { workspace_id_user_id: mine },
          create: { ...mine, ...data },
          update: data,
        });
        // Waiting mail follows the new times.
        await enqueue(tx, workspace_id, "notify", actor.id);
      }
      return { ok: true };
    });
  }
  @Get("automation")
  @Returns(automationView)
  @Header("Cache-Control", "private, no-store")
  async read(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
  ): Promise<AutomationData> {
    const actor = await principal(req);
    return scoped(actor, workspace_id, async (tx) => {
      await owner(tx, actor, workspace_id);
      const workspace = await tx.workspace.findUniqueOrThrow({
        where: { id: workspace_id },
      });
      const settings = await tx.workspace_settings.findUnique({
        where: { workspace_id },
      });
      const seats = await tx.memberships.findMany({
        where: { workspace_id, role: { in: ["owner", "reviewer"] } },
        include: { user: { select: { email: true } } },
        orderBy: { created_at: "asc" },
      });
      const campaigns = await tx.campaigns.findMany({
        where: { workspace_id },
        orderBy: { updated_at: "desc" },
        take: 50,
      });
      const open = await tx.reviews.findMany({
        where: {
          workspace_id,
          state: { in: ["in_review", "approved"] },
          OR: [
            { publications: null },
            { publications: { status: "cancelled" } },
          ],
          batch_items: { none: { batches: { state: { not: "revoked" } } } },
        },
        orderBy: { updated_at: "desc" },
        take: 100,
      });
      const batches = await tx.batches.findMany({
        where: { workspace_id },
        include: {
          batch_items: {
            include: { reviews: { include: { publications: true } } },
          },
        },
        orderBy: { created_at: "desc" },
        take: 30,
      });
      const rules = await tx.rules.findMany({
        where: { workspace_id },
        include: { rule_runs: { orderBy: { at: "desc" }, take: 50 } },
        orderBy: { created_at: "desc" },
        take: 20,
      });
      const label = (s: Snapshot) =>
        (s.plan?.service ?? "Draft") + " / " + s.brief.start;
      return {
        name: workspace.name,
        timezone: workspace.timezone,
        defaultReviewer: settings?.default_reviewer ?? null,
        waiting: await readRules(tx, workspace_id),
        followups: localFollowups(),
        reviewers: seats.map((s) => ({
          id: s.id,
          email: s.user.email,
          role: s.role,
        })),
        campaigns: campaigns.flatMap((c) => {
          const s = c.snapshot as Snapshot;
          return s.plan && !s.cancelled ? [{ id: c.id, label: label(s) }] : [];
        }),
        candidates: (open as unknown as Review[])
          .filter(
            (r) =>
              deliverable(r) &&
              (!r.delivery || ["paused", "draft"].includes(r.delivery.status)),
          )
          .map((r) => ({
            id: r.id,
            hash: r.hash,
            state: r.state,
            channel: r.snapshot.item.channel,
            title: r.snapshot.item.title,
            destination: where(r),
            planned: planned(r),
            timezone: r.snapshot.timezone,
          })),
        batches: batches.map((b) => ({
          id: b.id,
          name: b.name,
          state: b.state,
          revision: b.revision,
          items: b.batch_items.map((i) => {
            const r = i.reviews as unknown as Review;
            return {
              id: r.id,
              title: r.snapshot.item.title,
              channel: r.snapshot.item.channel,
              planned: i.reviews.publications?.local ?? planned(r),
              state: r.state,
              status: (i.reviews.publications?.status ?? null) as Status | null,
              reason: i.reason,
            };
          }),
        })),
        rules: rules.map((x) => {
          const month = wall(Date.now(), x.timezone).slice(0, 7);
          const c = campaigns.find((c) => c.id === x.campaign_id);
          return {
            id: x.id,
            state: x.state,
            reason: x.reason,
            revision: x.revision,
            campaign: c ? label(c.snapshot as Snapshot) : "Older campaign",
            reviewer:
              seats.find((s) => s.id === x.reviewer)?.user.email ??
              "Removed reviewer",
            weekday: x.weekday,
            time: x.time,
            timezone: x.timezone,
            cap: x.monthly_cap,
            conditions: conditionsOf(x),
            used: x.rule_runs
              .filter((r) => r.month === month)
              .reduce((n, r) => n + r.created, 0),
            next: x.next_run.toISOString(),
            runs: x.rule_runs.slice(0, 5).map((r) => ({
              at: r.at.toISOString(),
              created: r.created,
              reason: r.reason,
            })),
          };
        }),
      };
    });
  }
  @Post("automation")
  @Creates(automationResult)
  @JsonBody(automation)
  async change(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      input = parse(automation, raw);
    return scoped(actor, workspace_id, async (tx) => {
      await owner(tx, actor, workspace_id);
      const seat = async (id: string) => {
        if (
          !(await tx.memberships.count({
            where: {
              workspace_id,
              id,
              role: { in: ["owner", "reviewer"] },
            },
          }))
        )
          throw new BadRequestException("Select a current reviewer.");
      };
      let target = "";
      if (input.action === "reviewer") {
        if (input.reviewer) await seat(input.reviewer);
        const data = {
          default_reviewer: input.reviewer,
          updated_at: new Date(),
        };
        await tx.workspace_settings.upsert({
          where: { workspace_id },
          create: { workspace_id, ...data },
          update: data,
        });
      } else if (input.action === "waiting") {
        const { rules } = input,
          problem = rulesProblem(rules);
        if (problem) throw new BadRequestException(problem);
        if (rules.backup) await seat(rules.backup);
        const data = {
          remind_days: rules.remind,
          backup_reviewer: rules.backup,
          backup_days: rules.handover,
          updated_at: new Date(),
        };
        await tx.workspace_settings.upsert({
          where: { workspace_id },
          create: { workspace_id, ...data },
          update: data,
        });
        // Open posts follow the new rules at the next look.
        if (
          await tx.reviews.count({
            where: { workspace_id, state: "in_review" },
          })
        )
          await enqueue(tx, workspace_id, "waiting", "reviews");
      } else if (input.action === "batch") {
        const batch = await tx.batches.create({
          data: { workspace_id, actor: actor.id, name: input.name },
        });
        target = batch.id;
        for (const { id, hash } of input.items) {
          const r = (await tx.reviews.findFirst({
            where: { workspace_id, id },
          })) as unknown as Review | null;
          if (!r) throw new NotFoundException();
          if (
            r.hash !== hash ||
            !["in_review", "approved"].includes(r.state) ||
            !deliverable(r) ||
            (await tx.batch_items.count({
              where: {
                workspace_id,
                review_id: id,
                batches: { state: { not: "revoked" } },
              },
            })) ||
            (await tx.publications.count({
              where: {
                workspace_id,
                review_id: id,
                status: { not: "cancelled" },
              },
            }))
          )
            throw new ConflictException(
              "An item changed or is already planned. Refresh.",
            );
          await tx.batch_items.create({
            data: { batch_id: batch.id, workspace_id, review_id: id, hash },
          });
          if (r.state === "approved")
            await enqueue(tx, workspace_id, "batch", id);
        }
      } else if (input.action === "batch_state") {
        const b = await tx.batches.findFirst({
          where: { workspace_id, id: input.id },
          include: { batch_items: true },
        });
        if (!b) throw new NotFoundException();
        if (b.revision !== input.revision || b.state === "revoked")
          throw new ConflictException("Batch changed. Refresh.");
        target = b.id;
        await tx.batches.update({
          where: { id: b.id },
          data: {
            state: input.state,
            revision: { increment: 1 },
            updated_at: new Date(),
            // Resuming as the current owner renews the authorization.
            ...(input.state === "active" ? { actor: actor.id } : {}),
          },
        });
        const ids = b.batch_items.map((i) => i.review_id);
        const waiting = await tx.publications.findMany({
          where: {
            workspace_id,
            review_id: { in: ids },
            status: { in: pending },
          },
        });
        if (input.state === "revoked")
          for (const p of waiting) {
            await tx.publications.update({
              where: { id: p.id },
              data: {
                status: "cancelled",
                reason: "Batch revoked.",
                revision: { increment: 1 },
                updated_at: new Date(),
                history: [
                  ...(p.history as Prisma.InputJsonArray),
                  {
                    at: new Date().toISOString(),
                    action: "batch_revoked",
                    text: "",
                  },
                ],
              },
            });
            await tx.outbox.update({
              where: { publication_id: p.id },
              data: { state: "done", lease_token: null, lease_until: null },
            });
          }
        if (input.state === "active") {
          for (const p of waiting)
            await tx.outbox.updateMany({
              where: { publication_id: p.id, state: "ready", attempts: 0 },
              data: { next_attempt: p.due_utc },
            });
          for (const id of ids) await enqueue(tx, workspace_id, "batch", id);
        }
      } else if (input.action === "rule" || input.action === "rule_preview") {
        await seat(input.reviewer);
        const c = await tx.campaigns.findFirst({
          where: { workspace_id, id: input.campaign },
        });
        const s = c?.snapshot as Snapshot | undefined;
        if (!s?.plan || s.cancelled)
          throw new BadRequestException("Choose an active compiled campaign.");
        if (
          await tx.rules.count({
            where: {
              workspace_id,
              campaign_id: input.campaign,
              state: { not: "revoked" },
            },
          })
        )
          throw new ConflictException("This campaign already has a rule.");
        const { timezone } = await tx.workspace.findUniqueOrThrow({
          where: { id: workspace_id },
        });
        const next_run = new Date(
          nextWeekly(input.weekday, input.time, timezone, Date.now()),
        );
        const settings = conditionColumns(input.conditions);
        if (input.action === "rule_preview") {
          const check = await evaluateRule(
            tx,
            workspace_id,
            input.reviewer,
            input.campaign,
            conditionsOf(settings),
          );
          const today = wall(next_run.getTime(), timezone).slice(0, 10);
          const items = s.plan.weeks.flatMap((w) => w.items);
          const existing = await tx.reviews.findMany({
            where: { workspace_id, campaign_id: input.campaign },
            select: { slot: true },
          });
          const selection = draftWindow(
            items,
            new Set(existing.map((r) => r.slot)),
            today,
            input.cap,
          );
          return {
            check,
            next: next_run.toISOString(),
            timezone,
            reviewed: selection.reviewed,
            limited: selection.limited,
            continues:
              !check.reasons.length &&
              day(s.brief.start, 27) < selection.end &&
              selection.due.length < input.cap,
            drafts: check.reasons.length
              ? []
              : selection.due.map((slot) => ({
                  date: items[slot]!.date,
                  channel: items[slot]!.channel,
                })),
          } satisfies RulePreview;
        }
        const rule = await tx.rules.create({
          data: {
            workspace_id,
            actor: actor.id,
            campaign_id: input.campaign,
            reviewer: input.reviewer,
            weekday: input.weekday,
            time: input.time,
            timezone,
            monthly_cap: input.cap,
            ...settings,
            next_run,
          },
        });
        target = rule.id;
        await enqueue(tx, workspace_id, "rule", rule.id, next_run);
      } else {
        const rule = await tx.rules.findFirst({
          where: { workspace_id, id: input.id },
        });
        if (!rule) throw new NotFoundException();
        if (rule.revision !== input.revision || rule.state === "revoked")
          throw new ConflictException("Rule changed. Refresh.");
        if (
          input.action === "rule_check" ||
          input.action === "rule_conditions"
        ) {
          await seat(rule.reviewer);
          if (input.action === "rule_check")
            return evaluateRule(
              tx,
              workspace_id,
              rule.reviewer,
              rule.campaign_id,
              input.conditions,
            );
          await tx.rules.update({
            where: { id: rule.id },
            data: {
              ...conditionColumns(input.conditions),
              updated_at: new Date(),
              revision: { increment: 1 },
            },
          });
          await audit(
            tx,
            actor,
            workspace_id,
            "automation_rule_conditions",
            rule.id,
          );
          return { ok: true };
        }
        if (input.action === "rule_run" && rule.state !== "active")
          throw new ConflictException("Resume the rule first.");
        target = rule.id;
        const state = input.action === "rule_run" ? "active" : input.state;
        const next_run =
          input.action === "rule_run"
            ? new Date()
            : new Date(
                nextWeekly(rule.weekday, rule.time, rule.timezone, Date.now()),
              );
        await tx.rules.update({
          where: { id: rule.id },
          data: {
            state,
            next_run,
            revision: { increment: 1 },
            updated_at: new Date(),
            ...(state === "active" ? { actor: actor.id, reason: null } : {}),
          },
        });
        if (state === "active")
          await enqueue(tx, workspace_id, "rule", rule.id, next_run);
      }
      await audit(
        tx,
        actor,
        workspace_id,
        "automation_" +
          input.action +
          ("state" in input ? ":" + input.state : ""),
        target || undefined,
      );
      return { ok: true };
    });
  }
}
