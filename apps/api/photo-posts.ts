import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Post,
  Req,
  UploadedFiles,
  UseInterceptors,
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { ApiBody, ApiConsumes } from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import type { Request } from "express";
import { z } from "zod";
import { wall } from "../../packages/contracts/calendar";
import { made, options, photoPost } from "../../packages/contracts/photo-post";
import {
  channels,
  Correction,
  day,
  type Brief,
  type Snapshot,
} from "../../packages/contracts/planner";
import {
  blocks,
  generate,
  pack,
  validatePack,
} from "../../packages/contracts/studio";
import { reserve } from "../../packages/db/billing";
import { Held } from "../../packages/db/delivery";
import { keepPicture, planPicture } from "../../packages/db/pictures";
import { checkSource, context, packHash } from "../../packages/db/planner";
import { beforeAfter, normalizeImage } from "../../packages/providers/graphics";
import { compile } from "../../packages/providers/planner";
import { Creates, Returns } from "./api-body";
import { principal, type Actor } from "./identity";
import { audit, member, parse, scoped } from "./workspaces";
type Tx = Prisma.TransactionClient;
async function writer(tx: Tx, actor: Actor, w: string) {
  if (!["owner", "editor"].includes((await member(tx, actor, w)).role))
    throw new ForbiddenException();
  return tx.workspace.findUniqueOrThrow({ where: { id: w } });
}
const slug = (title: string) =>
  title
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "finished-job";
@Controller("v1/workspaces/:wid/photo-posts")
export class PhotoPosts {
  @Get()
  @Returns(options)
  @Header("Cache-Control", "private, no-store")
  async read(@Req() req: Request, @Param("wid") w: string) {
    const actor = await principal(req);
    return scoped(actor, w, async (tx) => {
      const { service, timezone } = await writer(tx, actor, w);
      const { sources, ctas } = await context(tx, w);
      return {
        sources: sources.map(({ id, value }) => ({ id, value })),
        ctas,
        service: service ?? "",
        today: wall(Date.now(), timezone).slice(0, 10),
      };
    });
  }
  // The result is a normal draft in Studio. It needs the same approval as any post.
  @Post()
  @Creates(made)
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["photos", "post"],
      properties: {
        photos: {
          type: "array",
          items: { type: "string", format: "binary" },
          description: "One photo, or the photo before and the photo after.",
        },
        post: { type: "string", description: "The other fields as JSON." },
      },
    },
  })
  @UseInterceptors(
    FilesInterceptor("photos", 2, {
      limits: { fileSize: 5000000, files: 2, fields: 1, fieldSize: 8000 },
    }),
  )
  async make(
    @Req() req: Request,
    @Param("wid") w: string,
    @UploadedFiles() files: { buffer: Buffer }[] | undefined,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    const { post } = parse(z.strictObject({ post: z.string() }), raw);
    let fields: unknown;
    try {
      fields = JSON.parse(post);
    } catch {
      throw new BadRequestException("Check the form fields and try again.");
    }
    const input = parse(photoPost, fields);
    const [first, second] = files ?? [];
    if (!first) throw new BadRequestException("Add a photo.");
    const key = await scoped(actor, w, async (tx) => {
      const { timezone } = await writer(tx, actor, w);
      const today = wall(Date.now(), timezone).slice(0, 10);
      if (input.date < today || input.date > day(today, 365))
        throw new BadRequestException("Choose a date within the next year.");
      return planPicture(tx, w);
    });
    const image = await (
      second
        ? beforeAfter(first.buffer, second.buffer)
        : normalizeImage(first.buffer)
    ).catch(() => {
      throw new BadRequestException(
        "Use static JPEG, PNG or WebP photos up to 16 MP.",
      );
    });
    const picture = await keepPicture(key, image);
    return scoped(actor, w, async (tx) => {
      const { timezone } = await writer(tx, actor, w);
      const { sources, ctas, audience } = await context(tx, w);
      const list = input.channels;
      const brief: Brief = {
        command: "Show a finished job.",
        goal: input.title,
        audience: audience || "Local customers",
        source: input.source,
        start: input.date,
        timezone,
        time: input.time,
        cta: input.cta,
        budget: list.length,
        frequency: list.length,
        blackouts: "",
        days: [0, 1, 2, 3, 4, 5, 6],
        WordPress: 0,
        Facebook: 0,
        Instagram: 0,
        ...Object.fromEntries(list.map((c) => [c, 1])),
      };
      const slots = channels
        .filter((c) => list.includes(c as never))
        .map((channel, i) => ({
          channel,
          date: day(input.date, i),
          locked: false,
        }));
      const week = (items: typeof slots) => ({
        goal: input.title,
        locked: false,
        variation: 0,
        items,
      });
      const snapshot: Snapshot = {
        brief,
        plan: null,
        cancelled: false,
        trace: {
          version: "photo-1",
          ms: 0,
          tokens: 0,
          cost: 0,
          fingerprint: createHash("sha256")
            .update(JSON.stringify([w, brief]))
            .digest("hex"),
        },
      };
      try {
        snapshot.plan = compile(brief, sources, ctas, [
          week(slots),
          week([]),
          week([]),
          week([]),
        ]);
        await checkSource(tx, w, snapshot);
      } catch (e) {
        if (e instanceof Correction) throw new BadRequestException(e.message);
        if (e instanceof Held) throw new ConflictException(e.message);
        throw e;
      }
      await reserve(tx, w, list.length, "studio");
      const { id: campaign_id } = await tx.campaigns.create({
        data: { workspace_id: w, snapshot },
      });
      const where = { workspace_id: w, campaign_id };
      const { id: photo } = await tx.studio_assets.create({
        data: { ...where, author: actor.id, rights: true, ...picture },
        select: { id: true },
      });
      const about = input.text.replace(/\s+/g, " ").slice(0, 160).trim();
      const content = parse(pack, {
        items: slots.map((_, i) => ({
          ...generate(snapshot, i),
          title: input.title,
          slug: slug(input.title),
          description: about,
          excerpt: about,
          outline: [],
          blocks: blocks(input.text),
          assetIds: [photo],
          graphic: {
            photo,
            logo: null,
            color: "#127263",
            alt: input.alt,
            x: 50,
            y: 50,
            zoom: 1,
            layout: "square",
          },
        })),
        tags: "",
        folder: "Photos",
        ideas: "",
      });
      const problem = validatePack(content, snapshot);
      if (problem) throw new BadRequestException(problem);
      await tx.studio_versions.create({
        data: {
          ...where,
          author: actor.id,
          campaign_revision: 1,
          revision: 1,
          hash: packHash(content, snapshot),
          snapshot: content,
        },
      });
      await audit(tx, actor, w, "photo_post", campaign_id);
      return { id: campaign_id, revision: 1 };
    });
  }
}
