import {
  Controller,
  Get,
  Post,
  Req,
  Body,
  UseInterceptors,
  UploadedFile,
  StreamableFile,
  Header,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { fixtureReader } from "../../packages/providers/website";
import { z } from "zod";
import { createHash } from "node:crypto";
import { principal } from "./identity";
import { parse, member, audit, scoped } from "./workspaces";
import {
  generate,
  graphic,
  pack,
  validatePack,
  write,
} from "../../packages/contracts/studio";
import type { Snapshot } from "../../packages/contracts/planner";
import {
  normalizeImage,
  renderGraphic,
} from "../../packages/providers/graphics";
type Scope = { workspace_id: string; campaign_id: string };
async function access<T>(
  req: Request,
  fn: (
    tx: Prisma.TransactionClient,
    where: Scope,
    author: string,
    s: Snapshot,
    revision: number,
  ) => Promise<T>,
  record = true,
) {
  const actor = await principal(req);
  const workspace_id = parse(z.uuid(), req.params.wid),
    campaign_id = parse(z.uuid(), req.params.cid);
  return scoped(actor, workspace_id, async (tx) => {
    if (
      !["owner", "editor"].includes(
        (await member(tx, actor, workspace_id)).role,
      )
    )
      throw new ForbiddenException();
    const row = await tx.campaigns.findFirst({
      where: { id: campaign_id, workspace_id },
    });
    if (!row) throw new NotFoundException();
    const s = row.snapshot as Snapshot;
    if (s.cancelled || !s.plan)
      throw new ConflictException("Open an active compiled campaign.");
    if (record && req.method === "POST" && !req.path.endsWith("/render"))
      await audit(
        tx,
        actor,
        workspace_id,
        "studio_" + (req.path.endsWith("/assets") ? "upload" : "revision"),
        campaign_id,
      );
    return fn(tx, { workspace_id, campaign_id }, actor.id, s, row.revision);
  });
}
@Controller("v1/workspaces/:wid/campaigns/:cid/studio")
export class StudioApi {
  @Get("demo/:kind")
  @Header("Content-Type", "text/plain; charset=utf-8")
  async demo(@Req() req: Request) {
    return access(req, async (_tx, _where, _author, s) => {
      if (
        process.env.DEMO_ENABLED !== "true" ||
        new URL(s.plan!.url).origin !== "https://harbor-wash.test"
      )
        throw new NotFoundException();
      const url = new URL(
        req.params.kind === "cta" ? s.brief.cta : s.plan!.url,
        s.plan!.url,
      );
      const response = await fixtureReader("")(url, AbortSignal.timeout(1000));
      if (response.status !== 200) throw new NotFoundException();
      return (
        "Local demo preview - " +
        url.href +
        "\n" +
        response.body.replace(/<[^>]*>/g, " ").trim()
      );
    });
  }
  @Get()
  @Header("Cache-Control", "private, no-store")
  read(@Req() req: Request) {
    return access(req, async (tx, where, _author, campaign, revision) => ({
      campaign,
      revision,
      name: (
        await tx.workspace.findUniqueOrThrow({
          where: { id: where.workspace_id },
        })
      ).name,
      versions: await tx.studio_versions.findMany({
        where,
        orderBy: { revision: "desc" },
        take: 30,
        select: {
          revision: true,
          snapshot: true,
          campaign_revision: true,
          created_at: true,
        },
      }),
    }));
  }
  @Post()
  save(@Req() req: Request, @Body() raw: unknown) {
    const input = parse(write, raw);
    return access(req, async (tx, where, author, s, campaign_revision) => {
      const latest = await tx.studio_versions.findFirst({
        where,
        orderBy: { revision: "desc" },
      });
      if (
        input.revision !== (latest?.revision ?? 0) ||
        campaign_revision !== input.campaignRevision
      )
        throw new ConflictException("Stale edit. Reload before saving.");
      const p = s.plan!;
      const fact = await tx.brand_facts.findFirst({
        where: {
          workspace_id: where.workspace_id,
          id: p.sourceId,
          revision: p.revision,
          state: "approved",
        },
        include: {
          pages: { include: { crawl_runs: { include: { sites: true } } } },
        },
      });
      if (
        !fact?.pages.crawl_runs.sites?.verified_at ||
        !p.url.startsWith("https://")
      )
        throw new ConflictException(
          "Confirm a verified website offer and rebuild the plan.",
        );
      const site_id = fact.pages.crawl_runs.site_id!;
      const run = await tx.crawl_runs.findFirst({
        where: {
          workspace_id: where.workspace_id,
          site_id,
          status: { in: ["completed", "partial", "failed"] },
        },
        orderBy: { created_at: "desc" },
        include: { pages: true },
      });
      const target = new URL(s.brief.cta, p.url);
      if (
        target.origin !== new URL(p.url).origin ||
        ![target.href, p.url].every((url) =>
          run?.pages.some((page) => page.url === url && !page.reason),
        )
      )
        throw new ConflictException(
          "Rescan and confirm both source and CTA are readable.",
        );
      if (
        latest &&
        latest.campaign_revision !== campaign_revision &&
        input.snapshot
      )
        throw new ConflictException(
          "The plan changed. Reopen Studio to create a fresh version.",
        );
      if (
        latest &&
        latest.campaign_revision === campaign_revision &&
        !input.snapshot
      )
        throw new ConflictException("Use a selected draft to regenerate.");
      const snapshot = parse(
        pack,
        input.snapshot ?? {
          items: p.weeks.flatMap((w) => w.items).map((_, i) => generate(s, i)),
          tags: "",
          folder: "Drafts",
          ideas: "",
        },
      );
      const error = validatePack(snapshot, s);
      if (error) throw new BadRequestException(error);
      const ids = [...new Set(snapshot.items.flatMap((i) => i.assetIds))];
      if (
        ids.length !==
        (await tx.studio_assets.count({
          where: { ...where, id: { in: ids }, rights: true },
        }))
      )
        throw new ForbiddenException();
      const hash = createHash("sha256")
        .update(
          JSON.stringify({
            snapshot,
            timezone: s.brief.timezone,
            time: s.brief.time,
          }),
        )
        .digest("hex");
      return tx.studio_versions.create({
        data: {
          ...where,
          author,
          campaign_revision,
          revision: input.revision + 1,
          hash,
          snapshot,
        },
        select: {
          revision: true,
          snapshot: true,
          campaign_revision: true,
          created_at: true,
        },
      });
    });
  }
  @Post("assets")
  @UseInterceptors(
    FileInterceptor("image", {
      limits: { fileSize: 5000000, files: 1, fields: 1, fieldSize: 32 },
    }),
  )
  async upload(
    @Req() req: Request,
    @UploadedFile() file: { buffer: Buffer },
    @Body() body: unknown,
  ) {
    parse(z.strictObject({ rights: z.literal("true") }), body);
    if (!file) throw new BadRequestException();
    await access(req, async () => true, false);
    const image = await normalizeImage(file.buffer).catch(() => {
      throw new BadRequestException(
        "Use a static JPEG, PNG or WebP up to 16 MP.",
      );
    });
    return access(req, async (tx, where, author) =>
      tx.studio_assets.create({
        data: { ...where, author, rights: true, image: new Uint8Array(image) },
        select: { id: true },
      }),
    );
  }
  @Post("render")
  @Header("Cache-Control", "private, no-store")
  async render(@Req() req: Request, @Body() raw: unknown) {
    const g = parse(graphic, raw);
    const assets = await access(req, async (tx, where) =>
      tx.studio_assets.findMany({
        where: {
          ...where,
          id: { in: g.logo ? [g.photo, g.logo] : [g.photo] },
          rights: true,
        },
      }),
    );
    const photo = assets.find((a) => a.id === g.photo),
      logo = assets.find((a) => a.id === g.logo);
    if (!photo || (g.logo && !logo)) throw new NotFoundException();
    const image = await renderGraphic(g, photo.image, logo?.image).catch(() => {
      throw new BadRequestException("Check image dimensions.");
    });
    return new StreamableFile(image, { type: "image/png" });
  }
}
