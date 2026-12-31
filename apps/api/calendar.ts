import { ApiQuery } from "@nestjs/swagger";
import * as reply from "../../packages/contracts/publishing-responses";
import { JsonBody, Returns, Creates } from "./api-body";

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
import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { principal, type Actor } from "./identity";
import { audit, member, parse, scoped } from "./workspaces";
import {
  attention,
  command,
  pending,
  TimeError,
  type CalendarData,
  type Publication,
  type Status,
} from "../../packages/contracts/calendar";
import { Held, permalink } from "../../packages/db/delivery";
import { settings } from "../../packages/providers";
import {
  deliverable,
  isSimulated,
  entry,
  place as schedule,
  planned,
  where,
} from "../../packages/db/schedule";
import type { Review } from "../../packages/contracts/review";
import type { Snapshot } from "../../packages/contracts/planner";
type Tx = Prisma.TransactionClient;
const live = (status: string) => (pending as string[]).includes(status);
async function place(
  tx: Tx,
  actor: Actor,
  membership: string,
  workspace_id: string,
  r: Review,
  value: string,
  fold: "earlier" | "later" | undefined,
  action: string,
) {
  try {
    const id = await schedule(
      tx,
      actor.id,
      membership,
      workspace_id,
      r,
      value,
      fold,
      action,
    );
    await audit(tx, actor, workspace_id, "calendar_" + action, id);
  } catch (e) {
    if (e instanceof TimeError) throw new BadRequestException(e.message);
    if (e instanceof Held) throw new ConflictException(e.message);
    throw e;
  }
}
@Controller("v1/workspaces/:wid/calendar")
export class Calendar {
  @Get()
  @Returns(reply.calendar)
  @ApiQuery({ name: "from", type: String, format: "date" })
  @ApiQuery({ name: "to", type: String, format: "date" })
  @Header("Cache-Control", "private, no-store")
  async read(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Query() query: unknown,
  ): Promise<CalendarData> {
    const actor = await principal(req);
    const { from, to } = parse(
      z.strictObject({ from: z.iso.date(), to: z.iso.date() }),
      query,
    );
    const start = Date.parse(from) - 86400000,
      end = Date.parse(to) + 2 * 86400000;
    if (end < start || end - start > 70 * 86400000)
      throw new BadRequestException("Choose a range of up to two months.");
    return scoped(actor, workspace_id, async (tx) => {
      const m = await member(tx, actor, workspace_id);
      if (m.role === "viewer") throw new ForbiddenException();
      const [workspace, controls, rows, approved, overdue] = [
        await tx.workspace.findUniqueOrThrow({ where: { id: workspace_id } }),
        await tx.delivery_controls.findUnique({ where: { workspace_id } }),
        await tx.publications.findMany({
          where: {
            workspace_id,
            OR: [
              { due_utc: { gte: new Date(start), lt: new Date(end) } },
              { status: { in: attention } },
            ],
          },
          include: {
            reviews: true,
            outbox: {
              select: { attempts: true, next_attempt: true, state: true },
            },
          },
          orderBy: { due_utc: "asc" },
          take: 500,
        }),
        await tx.reviews.findMany({
          where: {
            workspace_id,
            state: "approved",
            OR: [
              { publications: null },
              { publications: { status: "cancelled" } },
            ],
          },
          orderBy: { updated_at: "desc" },
          take: 100,
        }),
        await tx.publications.count({
          where: {
            workspace_id,
            status: "scheduled",
            due_utc: { lt: new Date(Date.now() - 120000) },
            outbox: { next_attempt: { lt: new Date(Date.now() - 120000) } },
          },
        }),
      ];
      // A reviewer cannot read campaigns, so the default days apply there.
      const briefs = await tx.campaigns.findMany({
        where: {
          workspace_id,
          id: { in: [...new Set(approved.map((r) => r.campaign_id))] },
        },
        select: { id: true, snapshot: true },
      });
      const days = new Map(
        briefs.map((c) => [c.id, (c.snapshot as Snapshot).brief.days]),
      );
      return {
        role: m.role,
        name: workspace.name,
        timezone: workspace.timezone,
        paused: controls?.paused ?? false,
        pauseReason: controls?.reason ?? null,
        overdue,
        demo: settings().DEMO_ENABLED,
        items: rows.map((p) => {
          const r = p.reviews as unknown as Review;
          return {
            id: p.id,
            review: r.id,
            revision: p.revision,
            status: p.status as Status,
            local: p.local,
            timezone: p.timezone,
            due: p.due_utc.toISOString(),
            reason: p.reason,
            receipt: p.receipt as Publication["receipt"],
            attempts: p.outbox?.attempts ?? 0,
            nextAttempt:
              p.status === "scheduled" &&
              p.outbox?.state === "ready" &&
              p.outbox.attempts > 0
                ? p.outbox.next_attempt.toISOString()
                : null,
            articlePost:
              p.status === "confirmed" &&
              r.delivery?.status === "published" &&
              r.delivery.remote
                ? { id: r.delivery.remote.id, link: r.delivery.remote.link }
                : null,
            channel: r.snapshot.item.channel,
            title: r.snapshot.item.title,
            destination: where(r),
            simulated: isSimulated(r),
            article: r.snapshot.article?.title ?? null,
            mine: r.reviewer === m.id,
            history: p.history as Publication["history"],
          };
        }),
        ready: (approved as unknown as Review[])
          .filter(
            (r) =>
              deliverable(r) &&
              (!r.delivery || ["paused", "draft"].includes(r.delivery.status)),
          )
          .map((r) => ({
            id: r.id,
            version: r.version,
            channel: r.snapshot.item.channel,
            title: r.snapshot.item.title,
            destination: where(r),
            planned: planned(r),
            simulated: isSimulated(r),
            article: r.snapshot.article?.title ?? null,
            timezone: r.snapshot.timezone,
            days: days.get(r.campaign_id),
          })),
      };
    });
  }
  @Post()
  @Creates(reply.changed)
  @JsonBody(command)
  async change(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req),
      input = parse(command, raw);
    return scoped(actor, workspace_id, async (tx) => {
      const m = await member(tx, actor, workspace_id);
      if (
        input.action === "confirm_time"
          ? !["owner", "reviewer"].includes(m.role)
          : m.role !== "owner"
      )
        throw new ForbiddenException();
      if (input.action === "pause" || input.action === "resume") {
        const data = {
          paused: input.action === "pause",
          reason: input.action === "pause" ? "Paused by the owner." : null,
          actor: actor.id,
          updated_at: new Date(),
        };
        await tx.delivery_controls.upsert({
          where: { workspace_id },
          create: { workspace_id, ...data },
          update: data,
        });
        // Paused items were deferred. Put first attempts back on their own time.
        if (input.action === "resume")
          await tx.$executeRaw`UPDATE outbox o SET next_attempt=p.due_utc FROM publications p
            WHERE p.id=o.publication_id AND o.workspace_id=${workspace_id}::uuid AND o.state='ready' AND o.attempts=0`;
        await audit(tx, actor, workspace_id, "calendar_" + input.action);
        return { ok: true };
      }
      // One invalid item rejects the whole batch.
      for (const { id, revision } of input.items) {
        if (input.action === "schedule") {
          const r = (await tx.reviews.findFirst({
            where: { workspace_id, id },
          })) as unknown as Review | null;
          if (!r) throw new NotFoundException();
          if (r.version !== revision)
            throw new ConflictException("Review changed. Refresh.");
          const prior = await tx.publications.findUnique({
            where: { workspace_id_review_id: { workspace_id, review_id: id } },
          });
          if (prior && prior.status !== "cancelled")
            throw new ConflictException("Already scheduled.");
          await place(
            tx,
            actor,
            m.id,
            workspace_id,
            r,
            input.local ?? planned(r),
            input.fold,
            "scheduled",
          );
          continue;
        }
        const p = await tx.publications.findFirst({
          where: { workspace_id, id },
          include: { reviews: true },
        });
        if (!p) throw new NotFoundException();
        if (p.revision !== revision)
          throw new ConflictException("Schedule changed. Refresh.");
        const r = p.reviews as unknown as Review;
        if (input.action === "move") {
          await place(
            tx,
            actor,
            m.id,
            workspace_id,
            r,
            input.local,
            input.fold,
            "moved",
          );
          continue;
        }
        let status = "cancelled",
          state = "done",
          reason: string | null = null;
        if (input.action === "cancel") {
          if (!live(p.status) && !["failed", "blocked"].includes(p.status))
            throw new ConflictException(
              "Sending already started or finished. It cannot be cancelled.",
            );
        } else {
          if (p.status !== "waiting_approval" || r.reviewer !== m.id)
            throw new ConflictException(
              "Only the assigned reviewer can confirm a waiting time.",
            );
          const link = await permalink(tx, workspace_id, r);
          status = link ? "scheduled" : "waiting_dependency";
          reason = link ? null : "Waiting for the linked website article.";
          state = "ready";
        }
        await tx.publications.update({
          where: { id },
          data: {
            status,
            reason,
            revision: { increment: 1 },
            updated_at: new Date(),
            history: [
              ...(p.history as Prisma.InputJsonArray),
              entry(input.action),
            ],
          },
        });
        await tx.outbox.update({
          where: { publication_id: id },
          data: { state, lease_token: null, lease_until: null },
        });
        await audit(tx, actor, workspace_id, "calendar_" + input.action, id);
      }
      return { ok: true };
    });
  }
}
