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
  movable,
  pending,
  resolve,
  TimeError,
  type CalendarData,
  type Publication,
  type Status,
} from "../../packages/contracts/calendar";
import { currentApproval, Held, permalink } from "../../packages/db/delivery";
import { demoSite } from "../../packages/providers/wordpress";
import { settings } from "../../packages/providers";
import type { Review } from "../../packages/contracts/review";
type Tx = Prisma.TransactionClient;
const planned = (r: Review) => r.snapshot.item.date + "T" + r.snapshot.time;
const where = (r: Review) =>
  r.snapshot.facebook?.name ?? r.snapshot.target?.site ?? "";
const live = (status: string) => (pending as string[]).includes(status);
// Credentials for staging WordPress are never stored, so only the simulation can run unattended.
const deliverable = (r: Review) =>
  !!r.snapshot.facebook ||
  (r.snapshot.target?.site === demoSite &&
    settings().DEMO_ENABLED &&
    !!r.delivery?.remote);
const entry = (action: string, text = "") => ({
  at: new Date().toISOString(),
  action,
  text,
});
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
  if (!deliverable(r))
    throw new ConflictException(
      "Only an approved Facebook post or a simulated WordPress draft can be scheduled.",
    );
  if (r.delivery && !["paused", "draft"].includes(r.delivery.status))
    throw new ConflictException("Already attempted. Check the review.");
  const { timezone, item } = r.snapshot;
  let due: number, link: string | undefined;
  try {
    due = resolve(value, timezone, fold);
    await currentApproval(tx, workspace_id, r);
    link = await permalink(tx, workspace_id, r);
  } catch (e) {
    if (e instanceof TimeError) throw new BadRequestException(e.message);
    if (e instanceof Held) throw new ConflictException(e.message);
    throw e;
  }
  if (due < Date.now() + 30000 || due > Date.now() + 5 * 366 * 86400000)
    throw new BadRequestException("Choose a future time within five years.");
  const close = await tx.publications.findFirst({
    where: {
      workspace_id,
      review_id: { not: r.id },
      status: { in: pending },
      due_utc: { gt: new Date(due - 900000), lt: new Date(due + 900000) },
      reviews: {
        snapshot: { path: ["item", "channel"], equals: item.channel },
      },
    },
  });
  if (close)
    throw new ConflictException(
      "Another " +
        item.channel +
        " post is within 15 minutes, at " +
        close.local.replace("T", " ") +
        ".",
    );
  const status: Status =
    value !== planned(r) && r.reviewer !== membership
      ? "waiting_approval"
      : link
        ? "scheduled"
        : "waiting_dependency";
  const reason = {
    waiting_approval: "The reviewer must confirm this new time.",
    waiting_dependency: "Waiting for the linked WordPress article.",
  }[status as string];
  const prior = await tx.publications.findUnique({
    where: { workspace_id_review_id: { workspace_id, review_id: r.id } },
  });
  if (prior && !(movable as string[]).includes(prior.status))
    throw new ConflictException("This delivery can no longer be changed.");
  const data = {
    actor: actor.id,
    status,
    local: value,
    timezone,
    due_utc: new Date(due),
    reason: reason ?? null,
    attempt: null,
    updated_at: new Date(),
    history: [
      ...((prior?.history ?? []) as Prisma.InputJsonArray),
      entry(action, value.replace("T", " ") + " " + timezone),
    ],
  };
  const row = prior
    ? await tx.publications.update({
        where: { id: prior.id },
        data: { ...data, revision: { increment: 1 } },
      })
    : await tx.publications.create({
        data: { workspace_id, review_id: r.id, ...data },
      });
  const out = {
    state: status === "waiting_approval" ? "held" : "ready",
    next_attempt: new Date(due),
    attempts: 0,
    lease_token: null,
    lease_until: null,
  };
  await tx.outbox.upsert({
    where: { publication_id: row.id },
    create: { publication_id: row.id, workspace_id, ...out },
    update: out,
  });
  await audit(tx, actor, workspace_id, "calendar_" + action, row.id);
}
@Controller("v1/workspaces/:wid/calendar")
export class Calendar {
  @Get()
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
          include: { reviews: true },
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
      return {
        role: m.role,
        name: workspace.name,
        timezone: workspace.timezone,
        paused: controls?.paused ?? false,
        pauseReason: controls?.reason ?? null,
        overdue,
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
            channel: r.snapshot.item.channel,
            title: r.snapshot.item.title,
            destination: where(r),
            simulated: r.snapshot.facebook?.simulated ?? true,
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
            timezone: r.snapshot.timezone,
          })),
      };
    });
  }
  @Post()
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
          reason = link ? null : "Waiting for the linked WordPress article.";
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
