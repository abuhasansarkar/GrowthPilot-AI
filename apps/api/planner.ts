import * as reply from "../../packages/contracts/publishing-responses";
import { JsonBody, Returns, Creates } from "./api-body";

import { assist } from "../../packages/contracts/engine";
import { assistCampaign, modelEnabled } from "./engine";
import { dailyCap, reserveExtraction } from "./budget";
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
import { reserve } from "../../packages/db/billing";
import { z } from "zod";
import { frozen } from "../../packages/providers/release";
import { redis } from "./limits";
import { principal, type Actor } from "./identity";
import { member, scoped, audit, parse } from "./workspaces";
import {
  action,
  parseCommand,
  Correction,
  type Snapshot,
} from "../../packages/contracts/planner";
import { context } from "../../packages/db/planner";
import { model } from "../../packages/providers/model";
import { compile, openaiIntent } from "../../packages/providers/planner";
type Tx = Prisma.TransactionClient;
const live = () =>
  dailyCap() > 0 &&
  process.env.PLANNER_LIVE === "true" &&
  !!process.env.OPENAI_API_KEY;
async function authorize(tx: Tx, a: Actor, id: string) {
  if (!["owner", "editor"].includes((await member(tx, a, id)).role))
    throw new ForbiddenException();
}
const interpretRequest = z.strictObject({
  command: z.string().trim().min(1).max(3000),
});
@Controller("v1/workspaces/:wid/campaigns")
export class Planner {
  @Get()
  @Returns(reply.campaigns)
  async list(@Req() req: Request, @Param("wid") id: string) {
    const a = await principal(req);
    return scoped(a, id, async (tx) => {
      await authorize(tx, a, id);
      const labels = await tx.$queryRaw<
        { id: string; folder: string; tags: string }[]
      >`SELECT DISTINCT ON (campaign_id) campaign_id::text AS id, snapshot->>'folder' AS folder, snapshot->>'tags' AS tags
        FROM studio_versions WHERE workspace_id=${id}::uuid ORDER BY campaign_id, revision DESC`;
      return {
        ...(await context(tx, id)),
        labels: Object.fromEntries(labels.map(({ id, ...rest }) => [id, rest])),
        marketingAI:
          modelEnabled(id) && (await member(tx, a, id)).role === "owner",
        live:
          !frozen(id) && live() && (await member(tx, a, id)).role === "owner",
        campaigns: await tx.campaigns.findMany({
          where: { workspace_id: id },
          orderBy: { updated_at: "desc" },
          select: { id: true, revision: true, snapshot: true },
        }),
      };
    });
  }
  @Post(":cid/assist")
  @Creates(reply.assistance)
  @JsonBody(assist)
  assist(
    @Req() req: Request,
    @Param("wid") wid: string,
    @Param("cid") cid: string,
    @Body() body: unknown,
  ) {
    return assistCampaign(req, wid, cid, body);
  }
  @Post("interpret")
  @Creates(reply.interpretation)
  @JsonBody(interpretRequest)
  async interpret(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() body: unknown,
  ) {
    const a = await principal(req);
    const { command } = parse(interpretRequest, body);
    await scoped(a, id, async (tx) => {
      if (frozen(id) || !live() || (await member(tx, a, id)).role !== "owner")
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
    await reserveExtraction(id);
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
            model,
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
  @Creates(reply.saved)
  @JsonBody(action)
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
          if (op === "compile" || op === "regenerate")
            await reserve(tx, workspace_id, 1, "planner");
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
