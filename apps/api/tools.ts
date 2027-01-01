import { ApiQuery } from "@nestjs/swagger";
import { JsonBody, Creates, Returns } from "./api-body";
import {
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
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import * as shape from "../../packages/contracts/responses";
import { z } from "zod";
import { principal, type Actor } from "./identity";
import { audit, member, parse, scoped } from "./workspaces";
import { entitlement, subscribed, usage } from "../../packages/db/billing";
import { channelStates, reconnectText } from "../../packages/db/channels";
import { siteState } from "../../packages/db/wordpress";
import { endsSoon } from "../../packages/contracts/channels";
import { settings } from "../../packages/providers";
import { networkIds, networks } from "../../packages/contracts/demo";
import {
  dayMs,
  expired,
  noPlan,
  plans,
} from "../../packages/contracts/billing";
import type { Review } from "../../packages/contracts/review";
import {
  groups,
  ideaCommand,
  prefixes,
  type Activity,
  type Found,
  type Group,
  type Idea,
  type Overview,
  type Stage,
} from "../../packages/contracts/tools";
const size = 10;
const author = { user: { select: { email: true } } };
const show = (row: {
  id: string;
  title: string;
  note: string;
  tags: string[];
  stage: string;
  source: string | null;
  revision: number;
  updated_at: Date;
  user: { email: string };
}): Idea => ({
  id: row.id,
  title: row.title,
  note: row.note,
  tags: row.tags,
  stage: row.stage as Stage,
  source: row.source,
  by: row.user.email,
  revision: row.revision,
  updated_at: row.updated_at.toISOString(),
});
export async function overviewOf(
  tx: Prisma.TransactionClient,
  actor: Actor,
  workspace_id: string,
): Promise<Overview> {
  const { role, id: seat } = await member(tx, actor, workspace_id);
  const owner = role === "owner",
    writes = owner || role === "editor",
    publishes = role !== "viewer";
  const state = await entitlement(tx, workspace_id);
  const published = publishes
    ? ((await tx.reviews.findFirst({
        where: {
          workspace_id,
          delivery: { path: ["status"], equals: "published" },
        },
        orderBy: { updated_at: "desc" },
      })) as unknown as Review | null)
    : null;
  const issues: Overview["issues"] = [],
    channels: Overview["channels"] = [];
  const reviews = "/workspace/reviews/" + workspace_id + "?view=channels";
  if (owner) {
    const page = await tx.social_connections.findUnique({
      where: { workspace_id },
      select: {
        secret: true,
        expires_at: true,
        health: true,
        actor: true,
        simulated: true,
      },
    });
    const broken =
      !!page &&
      (page.health === "Healthy"
        ? !page.secret ||
          page.actor !== actor.id ||
          (!!page.expires_at && page.expires_at <= new Date())
        : page.health !== "Disconnected" && page.health !== "Revoked");
    channels.push({
      name: "Facebook",
      demo: !!page?.simulated,
      state: broken
        ? "reconnect"
        : page?.health === "Healthy"
          ? "connected"
          : "off",
    });
    if (broken) issues.push({ text: "Reconnect Facebook", href: reviews });
    if (!settings().DEMO_ENABLED) {
      const site = await siteState(tx, workspace_id);
      const lost = !!site?.health.startsWith("Reconnect");
      channels.unshift({
        name: "WordPress",
        demo: false,
        state: lost ? "reconnect" : site?.catalog ? "connected" : "off",
      });
      if (lost) issues.push({ text: site!.health, href: reviews });
      const live = await channelStates(tx, workspace_id, actor.id);
      for (const n of networkIds) {
        const c = live[n];
        if (!c.ready) continue;
        const { channel } = networks[n];
        const lost =
          !!c.account && !["Healthy", "Disconnected"].includes(c.health);
        channels.push({
          name: channel,
          demo: false,
          state: lost ? "reconnect" : c.account ? "connected" : "off",
        });
        if (lost) issues.push({ text: reconnectText(n), href: reviews });
        else if (c.account && endsSoon(c.expires))
          issues.push({
            text: "Sign in to " + channel + " again before its access ends",
            href: reviews,
          });
      }
      if (!broken && page?.secret && endsSoon(page.expires_at))
        issues.push({
          text: "Sign in to Facebook again before its access ends",
          href: reviews,
        });
    }
    const accounts = {
      linkedin: await tx.linkedin_demo_accounts.findUnique({
        where: { workspace_id },
      }),
      google: await tx.google_demo_accounts.findUnique({
        where: { workspace_id },
      }),
      threads: await tx.threads_demo_accounts.findUnique({
        where: { workspace_id },
      }),
      pinterest: await tx.pinterest_demo_accounts.findUnique({
        where: { workspace_id },
      }),
      instagram: await tx.instagram_demo_accounts.findUnique({
        where: { workspace_id },
      }),
    };
    for (const n of settings().DEMO_ENABLED ? networkIds : [])
      channels.push({
        name: networks[n].channel,
        demo: true,
        state: accounts[n]?.connected ? "connected" : "off",
      });
    const search = await tx.search_connections.findUnique({
      where: { workspace_id },
      select: { status: true },
    });
    if (search && !["connected", "disconnected"].includes(search.status))
      issues.push({
        text: "Reconnect Search Console",
        href: "/workspace/insights/" + workspace_id,
      });
  }
  const scans = writes
    ? await tx.crawl_runs.findMany({
        where: { workspace_id, site_id: { not: null } },
        orderBy: { created_at: "desc" },
        take: 4,
        select: { id: true, source: true, status: true, created_at: true },
      })
    : [];
  const spent = writes
    ? await tx.usage_ledger.findMany({
        where: { workspace_id },
        orderBy: { created_at: "desc" },
        take: 4,
        select: { id: true, reason: true, units: true, created_at: true },
      })
    : [];
  const row = owner
    ? await tx.subscriptions.findUnique({ where: { workspace_id } })
    : null;
  return {
    plan: {
      name: state.plan,
      status: state.status,
      ends: new Date(state.end).toISOString(),
      days: Math.max(
        0,
        Math.ceil((state.end - state.offset - Date.now()) / dayMs),
      ),
      readonly: expired(state),
      unstarted: noPlan(state),
      renews: owner ? !!row && !!subscribed(row) : null,
    },
    credits: writes
      ? {
          used: await usage(tx, workspace_id, state.cycle),
          limit: plans[state.plan].credits,
          plan: state.plan,
        }
      : null,
    leads:
      role === "reviewer"
        ? null
        : await tx.conversion_events.count({
            where: {
              workspace_id,
              type: "form_success",
              occurred_at: { gte: new Date(Date.now() - 7 * 86400000) },
            },
          }),
    awaiting: publishes
      ? await tx.reviews.count({
          where: { workspace_id, state: "in_review", reviewer: seat },
        })
      : 0,
    waiting: owner
      ? await tx.quote_requests.count({
          where: { workspace_id, state: "new" },
        })
      : null,
    last: published && {
      id: published.id,
      title: published.snapshot.item.title,
      channel: published.snapshot.item.channel,
      at: new Date(published.updated_at).toISOString(),
    },
    issues,
    channels,
    runs: [
      ...scans.map((r) => ({
        id: r.id,
        text: "Website scan of " + r.source,
        state: r.status,
        at: r.created_at.toISOString(),
      })),
      ...spent.map((r) => ({
        id: r.id,
        text:
          (r.reason === "planner"
            ? "Campaign plan"
            : r.reason === "studio"
              ? "Studio drafts"
              : "Weekly draft rule") +
          ", " +
          r.units +
          (r.units === 1 ? " credit" : " credits"),
        state: "completed",
        at: r.created_at.toISOString(),
      })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 5),
  };
}
@Controller("v1/workspaces/:wid")
export class Tools {
  @Get("overview")
  @Returns(shape.overview)
  @Header("Cache-Control", "private, no-store")
  async overview(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
  ): Promise<Overview> {
    const actor = await principal(req);
    return scoped(actor, workspace_id, (tx) =>
      overviewOf(tx, actor, workspace_id),
    );
  }
  @Get("search")
  @Returns(shape.found)
  @ApiQuery({
    name: "q",
    required: true,
    schema: { type: "string", minLength: 2, maxLength: 80 },
  })
  @Header("Cache-Control", "private, no-store")
  async search(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Query("q") query?: string,
  ): Promise<Found[]> {
    const actor = await principal(req);
    const q = parse(z.string().trim().min(2).max(80), query);
    const like = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
    return scoped(actor, workspace_id, async (tx) => {
      // Row policies limit a reviewer to assigned posts and hide the rest.
      const { role } = await member(tx, actor, workspace_id);
      if (role === "viewer") return [];
      return tx.$queryRaw<Found[]>`
        (SELECT 'campaign' AS kind, id::text, coalesce(nullif(snapshot->'brief'->>'goal',''),'Untitled brief') AS title, coalesce(snapshot->'brief'->>'start','') AS note
          FROM campaigns WHERE workspace_id=${workspace_id}::uuid AND (snapshot->'brief'->>'goal' ILIKE ${like} OR snapshot->'plan'->>'service' ILIKE ${like}) ORDER BY updated_at DESC LIMIT 4)
        UNION ALL
        (SELECT 'post', id::text, snapshot->'item'->>'title', snapshot->'item'->>'channel'
          FROM reviews WHERE workspace_id=${workspace_id}::uuid AND (snapshot->'item'->>'title' ILIKE ${like} OR snapshot->'item'->>'channel' ILIKE ${like}) ORDER BY updated_at DESC LIMIT 6)
        UNION ALL
        (SELECT 'idea', id::text, title, stage FROM ideas WHERE workspace_id=${workspace_id}::uuid AND (title ILIKE ${like} OR note ILIKE ${like}) ORDER BY updated_at DESC LIMIT 4)`;
    });
  }
  @Get("activity")
  @Returns(shape.activity)
  @ApiQuery({ name: "cursor", type: String, format: "uuid", required: false })
  @ApiQuery({ name: "group", enum: Object.keys(groups), required: false })
  @Header("Cache-Control", "private, no-store")
  async activity(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Query() query: unknown,
  ): Promise<Activity> {
    const actor = await principal(req);
    const { cursor, group } = parse(
      z.strictObject({
        cursor: z.uuid().optional(),
        group: z.enum(Object.keys(groups) as [Group]).optional(),
      }),
      query,
    );
    return scoped(actor, workspace_id, async (tx) => {
      if ((await member(tx, actor, workspace_id)).role !== "owner")
        throw new ForbiddenException();
      const rows = await tx.access_events.findMany({
        where: {
          workspace_id,
          ...(group
            ? {
                OR: prefixes[group].map((p) => ({ action: { startsWith: p } })),
              }
            : {}),
        },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        take: size + 1,
        include: author,
      });
      return {
        items: rows.slice(0, size).map((r) => ({
          id: r.id,
          action: r.action,
          by: r.user.email,
          at: r.created_at.toISOString(),
        })),
        nextCursor: rows.length > size ? rows[size - 1]!.id : null,
      };
    });
  }
  @Get("ideas")
  @Returns(shape.ideas)
  @Header("Cache-Control", "private, no-store")
  async ideas(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
  ): Promise<Idea[]> {
    const actor = await principal(req);
    return scoped(actor, workspace_id, async (tx) => {
      if (
        !["owner", "editor"].includes(
          (await member(tx, actor, workspace_id)).role,
        )
      )
        throw new ForbiddenException();
      const rows = await tx.ideas.findMany({
        where: { workspace_id },
        orderBy: [{ updated_at: "desc" }, { id: "asc" }],
        take: 300,
        include: author,
      });
      return rows.map(show);
    });
  }
  @Post("ideas")
  @Creates(shape.created)
  @JsonBody(ideaCommand)
  async change(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(ideaCommand, raw);
    return scoped(actor, workspace_id, async (tx) => {
      if (
        !["owner", "editor"].includes(
          (await member(tx, actor, workspace_id)).role,
        )
      )
        throw new ForbiddenException();
      let id: string;
      if (input.action === "create") {
        if ((await tx.ideas.count({ where: { workspace_id } })) >= 300)
          throw new ConflictException(
            "This board holds 300 ideas. Delete some before adding more.",
          );
        if (
          input.source &&
          (await tx.ideas.count({
            where: { workspace_id, source: input.source, title: input.title },
          }))
        )
          throw new ConflictException("This topic is already in Ideas.");
        id = (
          await tx.ideas.create({
            data: {
              workspace_id,
              author: actor.id,
              title: input.title,
              note: input.note,
              tags: input.tags,
              source: input.source ?? null,
            },
            select: { id: true },
          })
        ).id;
      } else {
        id = input.id;
        const where = { workspace_id, id, revision: input.revision };
        const { count } =
          input.action === "delete"
            ? await tx.ideas.deleteMany({ where })
            : await tx.ideas.updateMany({
                where,
                data: {
                  ...(input.action === "move"
                    ? { stage: input.stage }
                    : {
                        title: input.title,
                        note: input.note,
                        tags: input.tags,
                      }),
                  revision: { increment: 1 },
                  updated_at: new Date(),
                },
              });
        if (!count) {
          if (await tx.ideas.count({ where: { workspace_id, id } }))
            throw new ConflictException(
              "Someone changed this idea. Reload to see the newest version.",
            );
          throw new NotFoundException();
        }
      }
      await audit(tx, actor, workspace_id, "idea_" + input.action, id);
      return { id };
    });
  }
}
