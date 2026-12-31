import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  Query,
  Req,
} from "@nestjs/common";
import { ApiQuery } from "@nestjs/swagger";
import { Prisma } from "@prisma/client";
import type { Request } from "express";
import { z } from "zod";
import * as shape from "../../packages/contracts/app";
import { expired } from "../../packages/contracts/billing";
import { pending } from "../../packages/contracts/calendar";
import {
  unresolved,
  type Entry,
  type Review,
} from "../../packages/contracts/review";
import { entitlement } from "../../packages/db/billing";
import { localDay } from "../../packages/db/strategy";
import { portalItem, seatNames } from "./agency";
import { Returns } from "./api-body";
import { principal } from "./identity";
import { overviewOf } from "./tools";
import { limited, member, parse, scoped } from "./workspaces";
type Tx = Prisma.TransactionClient;
const range = { due_utc: "asc" } as const;
async function planned(
  tx: Tx,
  where: Prisma.publicationsWhereInput,
  take: number,
) {
  const rows = await tx.publications.findMany({
    where,
    orderBy: [range, { id: "asc" }],
    take,
    select: {
      id: true,
      review_id: true,
      status: true,
      local: true,
      timezone: true,
      due_utc: true,
      reviews: { select: { snapshot: true } },
    },
  });
  return rows.map((p) => {
    const { item } = p.reviews.snapshot as unknown as Review["snapshot"];
    return {
      id: p.id,
      review: p.review_id,
      title: item.title,
      channel: item.channel,
      status: p.status,
      local: p.local,
      timezone: p.timezone,
      due: p.due_utc.toISOString(),
    };
  });
}
// One request for the first screen, and short lists for the rest.
@Controller("v1/workspaces/:wid")
export class Phone {
  @Get("home")
  @Returns(shape.home)
  @Header("Cache-Control", "private, no-store")
  async home(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
  ): Promise<shape.Home> {
    const actor = await principal(req);
    return scoped(actor, workspace_id, async (tx) => {
      const m = await member(tx, actor, workspace_id),
        w = await tx.workspace.findUniqueOrThrow({
          where: { id: workspace_id },
          select: { name: true, timezone: true },
        }),
        view = await overviewOf(tx, actor, workspace_id),
        today = localDay(Date.now(), w.timezone);
      const open = {
        workspace_id,
        done_at: null,
        ...(m.role === "owner" ? {} : { assignee: m.id }),
      };
      return {
        ...w,
        role: m.role,
        readOnly: expired(await entitlement(tx, workspace_id)),
        waiting: view.awaiting,
        unread: await tx.notices.count({
          where: { workspace_id, user_id: actor.id, read_at: null },
        }),
        tasks:
          m.role === "owner" || m.role === "editor"
            ? {
                today: await tx.office_tasks.count({
                  where: { ...open, due: today },
                }),
                overdue: await tx.office_tasks.count({
                  where: { ...open, due: { lt: today } },
                }),
              }
            : null,
        leads: view.leads,
        next:
          m.role === "viewer"
            ? []
            : await planned(
                tx,
                {
                  workspace_id,
                  status: { in: pending },
                  due_utc: { gte: new Date() },
                },
                3,
              ),
        last: view.last,
        issues: view.issues,
      };
    });
  }
  @Get("schedule")
  @Returns(shape.schedule)
  @ApiQuery({ name: "from", type: String, format: "date" })
  @ApiQuery({ name: "to", type: String, format: "date" })
  @Header("Cache-Control", "private, no-store")
  async schedule(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Query() raw: unknown,
  ): Promise<shape.Schedule> {
    const actor = await principal(req);
    const { from, to } = parse(
      z
        .strictObject({ from: z.iso.date(), to: z.iso.date() })
        .refine(({ from, to }) => {
          const days = (Date.parse(to) - Date.parse(from)) / 86400000;
          return days >= 0 && days <= 62;
        }, "Choose a range of up to two months."),
      raw,
    );
    return scoped(actor, workspace_id, async (tx) => {
      if ((await member(tx, actor, workspace_id)).role === "viewer")
        throw new ForbiddenException();
      // The local time is text such as 2027-01-31T09:00.
      return {
        items: await planned(
          tx,
          { workspace_id, local: { gte: from, lte: to + "T99" } },
          500,
        ),
      };
    });
  }
  @Get("approvals")
  @Returns(shape.approvals)
  @ApiQuery({ name: "view", enum: ["waiting", "decided"], required: false })
  @ApiQuery({
    name: "limit",
    required: false,
    schema: { type: "integer", minimum: 1, maximum: 50, default: 20 },
  })
  @ApiQuery({
    name: "cursor",
    required: false,
    type: String,
    description: "Use nextCursor from the preceding page.",
  })
  @Header("Cache-Control", "private, no-store")
  async approvals(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Query() raw: unknown,
  ): Promise<shape.Approvals> {
    const actor = await principal(req);
    const { view, limit, cursor } = parse(
      z.strictObject({
        view: z.enum(["waiting", "decided"]).default("waiting"),
        limit: limited,
        cursor: z
          .string()
          .regex(/^\d{10,20}\.[0-9a-f-]{36}$/)
          .optional(),
      }),
      raw,
    );
    const size = Number(limit ?? 20),
      [at, last] = cursor?.split(".") ?? [];
    return scoped(actor, workspace_id, async (tx) => {
      const m = await member(tx, actor, workspace_id);
      if (m.role !== "owner" && m.role !== "reviewer")
        throw new ForbiddenException();
      // The time in microseconds keeps its place when an item before it changes.
      const rows = await tx.$queryRaw<
        {
          id: string;
          at: bigint;
          version: number;
          state: string;
          title: string;
          channel: string;
          excerpt: string;
          image: boolean;
          history: Entry[];
          planned: string;
          timezone: string;
          updated_at: Date;
        }[]
      >`SELECT id::text, (extract(epoch FROM updated_at)*1000000)::bigint AS at, version, state, history, updated_at,
          snapshot->'item'->>'title' AS title, snapshot->'item'->>'channel' AS channel, left(snapshot->'item'->>'excerpt',200) AS excerpt,
          coalesce(jsonb_typeof(snapshot->'item'->'graphic')='object',false) AS image,
          (snapshot->'item'->>'date')||'T'||(snapshot->>'time') AS planned, snapshot->>'timezone' AS timezone
        FROM reviews WHERE workspace_id=${workspace_id}::uuid AND reviewer=${m.id}::uuid
          AND (state='in_review')=${view === "waiting"} AND state<>'superseded'
          ${last ? Prisma.sql`AND (updated_at,id)<(timestamptz 'epoch'+${at}::bigint*interval '1 microsecond',${last}::uuid)` : Prisma.empty}
        ORDER BY updated_at DESC, id DESC LIMIT ${size + 1}`;
      const end = rows[size - 1];
      return {
        items: rows.slice(0, size).map((r) => ({
          id: r.id,
          version: r.version,
          state: r.state,
          title: r.title,
          channel: r.channel,
          excerpt: r.excerpt,
          image: r.image,
          comments: unresolved(r.history).length,
          planned: r.planned,
          timezone: r.timezone,
          updatedAt: r.updated_at.toISOString(),
        })),
        nextCursor: rows.length > size && end ? end.at + "." + end.id : null,
      };
    });
  }
  @Get("approvals/:id")
  @Returns(shape.approval)
  @Header("Cache-Control", "private, no-store")
  async approval(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Param("id") raw: string,
  ): Promise<shape.Approval> {
    const actor = await principal(req),
      id = parse(z.uuid(), raw);
    return scoped(actor, workspace_id, async (tx) => {
      const m = await member(tx, actor, workspace_id);
      if (m.role === "viewer") throw new ForbiddenException();
      // A client opens only what was sent to that client.
      const mine = m.role === "reviewer" ? { reviewer: m.id } : {};
      const row = await tx.reviews.findFirst({
        where: { workspace_id, id, ...mine },
        include: { publications: true },
      });
      if (!row) throw new NotFoundException("This item is not available.");
      const before = await tx.reviews.findFirst({
        where: {
          workspace_id,
          campaign_id: row.campaign_id,
          slot: row.slot,
          revision: { lt: row.revision },
          ...mine,
        },
        orderBy: { revision: "desc" },
      });
      const r = row as unknown as Review,
        owner = m.role === "owner",
        assigned = r.reviewer === m.id && m.role !== "editor",
        threads = unresolved(r.history).length,
        closed = ["sending", "published"].includes(r.delivery?.status ?? "");
      const actions: shape.Approval["actions"] = closed
        ? []
        : r.state === "approved"
          ? owner || assigned
            ? ["revoke"]
            : []
          : r.state !== "in_review"
            ? []
            : [
                ...(assigned
                  ? [
                      ...(threads ? [] : (["approve"] as const)),
                      "changes_requested" as const,
                      "reject" as const,
                    ]
                  : []),
                "comment",
                ...(threads ? (["resolve"] as const) : []),
              ];
      return {
        ...portalItem(
          r,
          row.publications,
          before as unknown as Review | null,
          await seatNames(tx, workspace_id, actor.id),
        ),
        image: r.snapshot.item.graphic
          ? "/v1/workspaces/" + workspace_id + "/reviews/" + r.id + "/image"
          : null,
        actions,
      };
    });
  }
}
