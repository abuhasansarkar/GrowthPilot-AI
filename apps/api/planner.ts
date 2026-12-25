import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { redis } from "./limits";
import { principal, type Actor } from "./identity";
import { member, scoped, audit, parse } from "./workspaces";
import {
  action,
  parseCommand,
  Correction,
  type Snapshot,
  type Source,
} from "../../packages/contracts/planner";
import type { Report } from "../../packages/contracts/seo";
import { compile, openaiIntent } from "../../packages/providers/planner";
type Tx = Prisma.TransactionClient;
const live = () =>
  process.env.PLANNER_LIVE === "true" && !!process.env.OPENAI_API_KEY;
async function authorize(tx: Tx, a: Actor, id: string) {
  if (!["owner", "editor"].includes((await member(tx, a, id)).role))
    throw new ForbiddenException();
}
async function context(tx: Tx, workspace_id: string) {
  const facts = await tx.brand_facts.findMany({
    where: { workspace_id, state: "approved" },
    include: {
      pages: { include: { crawl_runs: { include: { sites: true } } } },
    },
    orderBy: [{ locked: "desc" }, { updated_at: "desc" }],
  });
  const workspace = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
  });
  const sources: Source[] = facts
    .filter((f) => f.field === "offer")
    .map((f) => {
      const site = f.pages.crawl_runs.sites;
      const report = site?.seo as Report | null;
      return {
        id: f.id,
        value: f.value,
        revision: f.revision,
        url: f.pages.url,
        audit: [
          ...new Set(
            report?.issues
              .filter((i) => !i.ignored && !i.unknown)
              .map((i) => i.rule),
          ),
        ],
      };
    });
  const ctas = [
    ...new Set(
      [
        workspace.cta,
        ...facts.filter((f) => f.field === "cta").map((f) => f.value),
      ].filter((s): s is string => !!s && /^\/(?!\/)[\w/-]+$/.test(s)),
    ),
  ];
  return {
    sources,
    ctas,
    audience: facts.find((f) => f.field === "audience")?.value ?? "",
  };
}
@Controller("v1/workspaces/:wid/campaigns")
export class Planner {
  @Get()
  async list(@Req() req: Request, @Param("wid") id: string) {
    const a = await principal(req);
    return scoped(a, id, async (tx) => {
      await authorize(tx, a, id);
      return {
        ...(await context(tx, id)),
        live: live() && (await member(tx, a, id)).role === "owner",
        campaigns: await tx.campaigns.findMany({
          where: { workspace_id: id },
          orderBy: { updated_at: "desc" },
          select: { id: true, revision: true, snapshot: true },
        }),
      };
    });
  }
  @Post("interpret")
  async interpret(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() body: unknown,
  ) {
    const a = await principal(req);
    const { command } = parse(
      z.strictObject({ command: z.string().trim().min(1).max(3000) }),
      body,
    );
    await scoped(a, id, async (tx) => {
      if (!live() || (await member(tx, a, id)).role !== "owner")
        throw new ForbiddenException();
      await audit(tx, a, id, "planner_model_request");
    });
    if (
      /(?:sk-|bearer\s|password|secret|token|[\w.-]+@|\+?\d[\d ()-]{9,}\d)/i.test(
        command.replace(/\b\d{4}-\d\d-\d\d\b/g, ""),
      )
    )
      throw new BadRequestException(
        "Remove sensitive details before extraction.",
      );
    try {
      parseCommand(command);
    } catch {
      throw new BadRequestException("Check command time and channel names.");
    }
    const key =
      "planner:v1:" +
      id +
      ":" +
      createHash("sha256").update(command).digest("hex");
    const cached = await redis.get(key);
    if (cached) return { ...JSON.parse(cached), cached: true };
    const quota =
      "planner:quota:" + id + ":" + new Date().toISOString().slice(0, 10);
    const reservation = await redis.eval(
      "if tonumber(redis.call('GET',KEYS[1]) or '0')>=5 then return 6 end;local n=redis.call('INCR',KEYS[1]);redis.call('EXPIRE',KEYS[1],172800);return n",
      1,
      quota,
    );
    if (typeof reservation !== "number" || reservation > 5)
      throw new ForbiddenException(
        "Daily extraction limit reached. Use local parsing.",
      );
    const started = Date.now();
    try {
      const result = await openaiIntent(command, process.env.OPENAI_API_KEY!);
      await redis.set(key, JSON.stringify(result), "EX", 3600);
      await scoped(a, id, async (tx) => {
        await authorize(tx, a, id);
        await audit(
          tx,
          a,
          id,
          "planner_model_usage",
          JSON.stringify({
            model: "gpt-4.1-mini",
            version: 1,
            tokens: result.tokens,
            cost: result.cost,
            ms: Date.now() - started,
          }),
        );
      });
      return result;
    } catch {
      throw new BadRequestException(
        "Unable to extract fields. Use local parsing.",
      );
    }
  }
  @Post()
  async change(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() body: unknown,
  ) {
    const a = await principal(req);
    const input = parse(action, body);
    return scoped(a, workspace_id, async (tx) => {
      await authorize(tx, a, workspace_id);
      const started = Date.now();
      const row = input.id
        ? await tx.campaigns.findFirst({
            where: { workspace_id, id: input.id },
          })
        : null;
      if (input.id && !row) throw new NotFoundException();
      if (row && input.revision !== row.revision)
        throw new ConflictException("Campaign changed. Reload before editing.");
      const old = row?.snapshot as Snapshot | undefined;
      const op = input.action;
      if (!old && !["save", "compile"].includes(op))
        throw new NotFoundException();
      if (old?.cancelled && op !== "duplicate")
        throw new ConflictException(
          "Duplicate a cancelled campaign to resume.",
        );
      const brief = ["save", "compile"].includes(op) ? input.brief : old?.brief;
      if (!brief) throw new BadRequestException();
      let snapshot: Snapshot = {
        brief,
        plan: null,
        cancelled: false,
        trace: {
          version: "planner-1",
          ms: 0,
          tokens: 0,
          cost: 0,
          fingerprint: createHash("sha256")
            .update(JSON.stringify([workspace_id, brief]))
            .digest("hex"),
        },
      };
      if (op === "undo") {
        if (!row?.previous) throw new ConflictException("No earlier edit.");
        snapshot = row.previous as Snapshot;
      } else if (op === "duplicate" || op === "cancel")
        snapshot = { ...old!, cancelled: op === "cancel" };
      else if (op !== "save") {
        const { sources, ctas } = await context(tx, workspace_id);
        const weeks =
          op === "regenerate"
            ? old?.plan?.weeks
            : op === "edit"
              ? input.weeks
              : undefined;
        if (
          (op !== "compile" && (!weeks || !old?.plan)) ||
          (op === "regenerate" && input.index === undefined)
        )
          throw new BadRequestException();
        if (
          weeks &&
          old?.plan &&
          sources.find((s) => s.id === brief.source)?.revision !==
            old.plan.revision
        )
          throw new ConflictException(
            "Source changed. Recompile from the brief.",
          );
        if (op === "edit" && weeks && old?.plan) {
          old.plan.weeks.forEach((prior, i) => {
            const next = weeks[i]!;
            if (
              (prior.locked && next.goal !== prior.goal) ||
              prior.items.some(
                (item, j) =>
                  item.locked &&
                  (item.date !== next.items[j]?.date ||
                    item.channel !== next.items[j]?.channel),
              )
            )
              throw new ConflictException(
                "Unlock and save before changing locked edits.",
              );
          });
        }
        try {
          snapshot.plan = compile(
            brief,
            sources,
            ctas,
            weeks,
            op === "regenerate" ? input.index : undefined,
          );
        } catch (e) {
          if (e instanceof Correction) throw new BadRequestException(e.message);
          throw e;
        }
        snapshot.trace.ms = Date.now() - started;
      }
      const result =
        row && op !== "duplicate"
          ? await tx.campaigns.update({
              where: { id: row.id },
              data: {
                snapshot,
                previous: old!,
                revision: { increment: 1 },
                updated_at: new Date(),
              },
            })
          : await tx.campaigns.create({ data: { workspace_id, snapshot } });
      await audit(tx, a, workspace_id, "campaign_" + op, result.id);
      return { id: result.id };
    });
  }
}
