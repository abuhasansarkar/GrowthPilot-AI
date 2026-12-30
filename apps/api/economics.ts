import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiCreatedResponse, ApiOkResponse, ApiQuery } from "@nestjs/swagger";
import { Prisma } from "@prisma/client";
import type { Request } from "express";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { audit, owned, parse } from "./workspaces";
import { inputSchema, JsonBody } from "./api-body";
import { costOf, readEconomics } from "../../packages/db/economics";
import { localDay } from "../../packages/db/strategy";
import { audience } from "../../packages/contracts/strategy";
import {
  adCommand,
  adDesk,
  adDraft,
  checkAd,
  costBatch,
  costImport,
  costPreview,
  economics,
  landing,
  range,
  signoff,
  type AdDesk,
  type Cost,
} from "../../packages/contracts/economics";
type Tx = Prisma.TransactionClient;
function sign(w: string, actor: string, rows: Cost[], expires: number) {
  return createHmac("sha256", process.env.SESSION_SECRET!)
    .update(JSON.stringify(["cost-import-v1", w, actor, rows, expires]))
    .digest("hex");
}
async function compare(tx: Tx, workspace_id: string, rows: Cost[]) {
  const { timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { timezone: true },
  });
  const today = localDay(Date.now(), timezone);
  if (rows.some((r) => r.day > today))
    throw new BadRequestException("A cost date is in the future.");
  const ids = [...new Set(rows.flatMap((r) => r.campaign ?? []))];
  if (
    ids.length &&
    (await tx.campaigns.count({ where: { workspace_id, id: { in: ids } } })) !==
      ids.length
  )
    throw new BadRequestException("Choose a campaign in this workspace.");
  const known = new Map(
    (
      await tx.ad_costs.findMany({
        where: { workspace_id, ref: { in: rows.map((r) => r.ref) } },
      })
    ).map((r) => [r.ref, costOf(r)]),
  );
  const added = rows.filter((r) => !known.has(r.ref));
  const changed = rows.filter(
    (r) => known.has(r.ref) && !isDeepStrictEqual(known.get(r.ref), r),
  );
  return { known, added, changed };
}
@Controller("v1/workspaces/:wid/economics")
export class EconomicsApi {
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiQuery({ name: "from", example: "2026-01-01" })
  @ApiQuery({ name: "to", example: "2026-01-31" })
  @ApiOkResponse({ schema: inputSchema(economics) })
  get(@Req() req: Request, @Param("wid") id: string, @Query() query: unknown) {
    return owned(req, id, (tx) => {
      const { from, to } = parse(range, query);
      return readEconomics(tx, id, from, to);
    });
  }
  @Post("preview")
  @Header("Cache-Control", "private, no-store")
  @JsonBody(costBatch)
  @ApiCreatedResponse({ schema: inputSchema(costPreview) })
  preview(@Req() req: Request, @Param("wid") id: string, @Body() raw: unknown) {
    return owned(req, id, async (tx, actor) => {
      const rows = parse(costBatch, raw);
      const { known, added, changed } = await compare(tx, id, rows);
      const expires = Date.now() + 300000;
      return costPreview.parse({
        rows,
        added: added.length,
        same: rows.length - added.length - changed.length,
        changed: changed.map((r) => ({
          day: r.day,
          label: r.label,
          before: known.get(r.ref)!.amount,
          after: r.amount,
        })),
        total: rows.reduce((n, r) => n + r.amount, 0),
        expires,
        signature: sign(id, actor.id, rows, expires),
      });
    });
  }
  @Post()
  @Header("Cache-Control", "private, no-store")
  @JsonBody(costImport)
  @ApiCreatedResponse({
    schema: inputSchema(z.strictObject({ added: z.int(), changed: z.int() })),
  })
  save(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return owned(req, workspace_id, async (tx, actor) => {
      const { rows, expires, signature } = parse(costImport, raw);
      if (
        expires <= Date.now() ||
        !timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(sign(workspace_id, actor.id, rows, expires)),
        )
      )
        throw new ConflictException(
          "Import preview invalid or expired. Review the file again.",
        );
      const { added, changed } = await compare(tx, workspace_id, rows);
      if (added.length)
        await tx.ad_costs.createMany({
          data: added.map((r) => ({ ...r, workspace_id })),
        });
      // A restated day replaces its amount. It never adds a second entry.
      for (const r of changed)
        await tx.ad_costs.update({
          where: { workspace_id_ref: { workspace_id, ref: r.ref } },
          data: { ...r, revision: { increment: 1 } },
        });
      if (added.length || changed.length)
        await audit(tx, actor, workspace_id, "economics_import");
      return { added: added.length, changed: changed.length };
    });
  }
}

const seal = (draft: unknown, facts: string[]) =>
  createHash("sha256")
    .update(JSON.stringify([draft, facts]))
    .digest("hex");
const approval = z.object({
  hash: z.string(),
  actor: z.string(),
  at: z.string(),
  signoff,
});
async function approvedFacts(tx: Tx, workspace_id: string) {
  return (
    await tx.brand_facts.findMany({
      where: { workspace_id, state: "approved" },
      select: { value: true },
      orderBy: { id: "asc" },
    })
  ).map((f) => f.value);
}
async function origins(tx: Tx, workspace_id: string) {
  return (
    await tx.sites.findMany({
      where: { workspace_id, verified_at: { not: null } },
      select: { url: true },
      orderBy: { created_at: "asc" },
    })
  ).map((s) => new URL(s.url).origin);
}
async function ads(tx: Tx, workspace_id: string): Promise<AdDesk> {
  const facts = await approvedFacts(tx, workspace_id);
  const rows = await tx.ad_previews.findMany({
    where: { workspace_id, archived: false },
    orderBy: { updated_at: "desc" },
  });
  return {
    sites: await origins(tx, workspace_id),
    audiences: (
      await tx.audiences.findMany({
        where: { workspace_id, archived: false },
        orderBy: { updated_at: "desc" },
      })
    ).map((a) => ({ id: a.id, name: audience.parse(a.profile).name })),
    ads: rows.map((r) => {
      const draft = adDraft.parse(r.draft);
      const saved = r.approval && approval.parse(r.approval);
      const { errors, notes } = checkAd(draft, facts);
      return {
        id: r.id,
        revision: r.revision,
        draft,
        landing: landing(draft),
        notes: [...errors, ...notes],
        // A withdrawn brand fact or an edited text ends the approval.
        approved:
          saved && !errors.length && saved.hash === seal(draft, facts)
            ? saved.at
            : null,
      };
    }),
  };
}
@Controller("v1/workspaces/:wid/ads")
export class AdPreviews {
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOkResponse({ schema: inputSchema(adDesk) })
  get(@Req() req: Request, @Param("wid") id: string) {
    return owned(req, id, (tx) => ads(tx, id));
  }
  @Post()
  @Header("Cache-Control", "private, no-store")
  @JsonBody(adCommand)
  @ApiCreatedResponse({ schema: inputSchema(adDesk) })
  post(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return owned(req, workspace_id, async (tx, actor) => {
      const input = parse(adCommand, raw);
      const { id, revision } = input;
      const stale = new ConflictException(
        "This ad preview changed. Reload and check the latest version.",
      );
      if (input.action === "save") {
        const { draft } = input;
        const { errors } = checkAd(
          draft,
          await approvedFacts(tx, workspace_id),
        );
        if (errors.length) throw new BadRequestException(errors.join(" "));
        if (
          !(await origins(tx, workspace_id)).includes(new URL(draft.url).origin)
        )
          throw new BadRequestException(
            "Use a page on a website you verified in Brand Hub.",
          );
        if (
          draft.audience &&
          !(await tx.audiences.count({
            where: { workspace_id, id: draft.audience, archived: false },
          }))
        )
          throw new BadRequestException("Choose a saved audience.");
        if (
          !revision &&
          (await tx.ad_previews.count({
            where: { workspace_id, archived: false },
          })) >= 50
        )
          throw new ConflictException("Archive one of your 50 previews first.");
        const { count } = revision
          ? await tx.ad_previews.updateMany({
              where: { workspace_id, id, revision, archived: false },
              data: {
                draft,
                approval: Prisma.DbNull,
                revision: { increment: 1 },
              },
            })
          : await tx.ad_previews.createMany({
              data: [{ workspace_id, id, draft }],
              skipDuplicates: true,
            });
        if (!count) throw stale;
      } else {
        const row = await tx.ad_previews.findFirst({
          where: { workspace_id, id, revision, archived: false },
        });
        if (!row) throw stale;
        const draft = adDraft.parse(row.draft);
        const facts = await approvedFacts(tx, workspace_id);
        if (input.action === "approve") {
          const { errors } = checkAd(draft, facts);
          if (errors.length) throw new ConflictException(errors.join(" "));
        }
        await tx.ad_previews.update({
          where: { id },
          data: {
            revision: { increment: 1 },
            ...(input.action === "archive" ? { archived: true } : {}),
            approval:
              input.action === "approve"
                ? {
                    hash: seal(draft, facts),
                    actor: actor.id,
                    at: new Date().toISOString(),
                    signoff: input.signoff,
                  }
                : Prisma.DbNull,
          },
        });
      }
      await audit(tx, actor, workspace_id, "ads_" + input.action);
      return ads(tx, workspace_id);
    });
  }
}
