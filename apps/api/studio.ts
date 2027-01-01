import * as reply from "../../packages/contracts/publishing-responses";
import { JsonBody, FileReply, Returns, Creates } from "./api-body";

import { ApiParam, ApiBody, ApiConsumes } from "@nestjs/swagger";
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
import { modelEnabled } from "./engine";
import { reserve } from "../../packages/db/billing";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { fixtureReader } from "../../packages/providers/website";
import { z } from "zod";
import { checkSource, packHash } from "../../packages/db/planner";
import { Held } from "../../packages/db/delivery";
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
import { normalizeImage } from "../../packages/providers/graphics";
import { StorageError } from "../../packages/providers/storage";
import { draw, keepPicture, planPicture } from "../../packages/db/pictures";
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
@ApiParam({ name: "wid", type: String, format: "uuid" })
@ApiParam({ name: "cid", type: String, format: "uuid" })
export class StudioApi {
  @Get("demo/:kind")
  @ApiParam({ name: "kind", enum: ["cta", "source"] })
  @FileReply("text/plain", 200)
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
  @Returns(reply.studio)
  @Header("Cache-Control", "private, no-store")
  read(@Req() req: Request) {
    return access(req, async (tx, where, _author, campaign, revision) => ({
      campaign,
      marketingAI: modelEnabled(where.workspace_id),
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
  @Creates(reply.version)
  @JsonBody(write)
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
      try {
        await checkSource(tx, where.workspace_id, s);
      } catch (e) {
        if (e instanceof Held) throw new ConflictException(e.message);
        throw e;
      }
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
      if (!input.snapshot)
        await reserve(
          tx,
          where.workspace_id,
          p.weeks.flatMap((w) => w.items).length,
          "studio",
        );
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
      const hash = packHash(snapshot, s);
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
  @Creates(reply.saved)
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["image", "rights"],
      properties: {
        image: { type: "string", format: "binary" },
        rights: { type: "string", enum: ["true"] },
      },
    },
  })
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
    const key = await access(
      req,
      (tx, where) => planPicture(tx, where.workspace_id),
      false,
    );
    const image = await normalizeImage(file.buffer).catch(() => {
      throw new BadRequestException(
        "Use a static JPEG, PNG or WebP up to 16 MP.",
      );
    });
    const picture = await keepPicture(key, image);
    return access(req, async (tx, where, author) =>
      tx.studio_assets.create({
        data: { ...where, author, rights: true, ...picture },
        select: { id: true },
      }),
    );
  }
  @Post("render")
  @FileReply("image/png", 201)
  @JsonBody(graphic)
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
    const image = await draw({ graphic: g, photo, logo }).catch((e) => {
      if (e instanceof StorageError) throw e;
      throw new BadRequestException("Check image dimensions.");
    });
    return new StreamableFile(image, { type: "image/png" });
  }
}
