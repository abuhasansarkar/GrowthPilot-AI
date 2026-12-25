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
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { principal, type Actor } from "./identity";
import { audit, member, parse, scoped } from "./workspaces";
import {
  automation,
  defaults,
  nextWeekly,
  preferences,
  type AutomationData,
  type Inbox,
  type PortalData,
  type Preferences,
} from "../../packages/contracts/agency";
import { pending, wall, type Status } from "../../packages/contracts/calendar";
import type { Snapshot } from "../../packages/contracts/planner";
import { html, unresolved, type Review } from "../../packages/contracts/review";
import { deliverable, planned, where } from "../../packages/db/schedule";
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
@Controller("v1/workspaces/:wid")
export class Agency {
  // Shows only items assigned to this person, without cost or team identities.
  @Get("portal")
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
      const roles = new Map(
        (
          await tx.memberships.findMany({
            where: { workspace_id },
            select: { user_id: true, role: true },
          })
        ).map((x) => [x.user_id, x.role]),
      );
      const by = (id: string) =>
        id === actor.id
          ? "You"
          : ({ owner: "Agency owner", editor: "Editor", reviewer: "Reviewer" }[
              roles.get(id) ?? ""
            ] ?? "Former member");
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
        items: rows.map((row, i) => {
          const r = list[i]!,
            { item, facebook, target, article } = r.snapshot,
            p = row.publications;
          const before = list
            .filter(
              (x) =>
                x.campaign_id === r.campaign_id &&
                x.slot === r.slot &&
                x.revision < r.revision,
            )
            .sort((a, b) => b.revision - a.revision)[0];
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
            link: article
              ? "The published address of: " + article.title
              : item.cta,
            alt: item.graphic?.alt ?? null,
            destination: r.snapshot.linkedin
              ? "LinkedIn demo @" + r.snapshot.linkedin
              : r.snapshot.instagram
                ? "Instagram demo @" + r.snapshot.instagram
                : where(r) || "Export only",
            simulated:
              r.snapshot.linkedin || r.snapshot.instagram
                ? true
                : (facebook?.simulated ??
                  target?.site.endsWith(".test") ??
                  false),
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
        }),
      };
    });
  }
  @Get("notices")
  @Header("Cache-Control", "private, no-store")
  async notices(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
  ): Promise<Inbox> {
    const actor = await principal(req);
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
        orderBy: { created_at: "desc" },
        take: 30,
      });
      return {
        role: m.role,
        unread: await tx.notices.count({ where: { ...mine, read_at: null } }),
        items: rows.map((n) => ({
          id: n.id,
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
  async settle(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(
      z.discriminatedUnion("action", [
        z.strictObject({ action: z.literal("read") }),
        z.strictObject({ action: z.literal("preferences"), preferences }),
      ]),
      raw,
    );
    return scoped(actor, workspace_id, async (tx) => {
      await member(tx, actor, workspace_id);
      const mine = { workspace_id, user_id: actor.id };
      if (input.action === "read")
        await tx.notices.updateMany({
          where: { ...mine, read_at: null },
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
      } else if (input.action === "rule") {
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
