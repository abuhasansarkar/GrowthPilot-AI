import * as reply from "../../packages/contracts/publishing-responses";
import { JsonBody, Returns, Creates, Accepted } from "./api-body";

import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Param,
  Body,
  Headers,
  Header,
  HttpCode,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
  PreconditionFailedException,
} from "@nestjs/common";
import { Queue } from "bullmq";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { z } from "zod";
import { principal, type Actor } from "./identity";
import { member, scoped, audit, parse } from "./workspaces";
import { settings } from "../../packages/providers";
import {
  validateUrl,
  sourceReader,
  verifyOwner,
  NoAnswer,
  reason,
} from "../../packages/providers/website";
import type { Report } from "../../packages/contracts/seo";
import { fixtureUrl } from "../../packages/contracts/hub";
import { checksum, extract } from "../../packages/providers/crawl";
import {
  scanQueue,
  siteInput,
  scanInput,
  manualInput,
  editFact,
} from "../../packages/contracts/hub";
import {
  saveSources,
  active,
  changed,
  expireRuns,
} from "../../packages/db/hub";
import { redis } from "./limits";

const fixture = settings().DEMO_ENABLED;
type Tx = Prisma.TransactionClient;
async function owner(tx: Tx, actor: Actor, id: string) {
  if ((await member(tx, actor, id)).role !== "owner")
    throw new ForbiddenException(
      "Only the owner can manage websites and approve facts.",
    );
}
const editSeoRequest = z.union([
  z.strictObject({
    competitors: z.array(z.string().trim().max(1024)).max(5),
    version: z.number().int().positive(),
  }),
  z.strictObject({
    issue: z.string().regex(/^[a-f0-9]{64}$/),
    ignored: z.boolean(),
    version: z.number().int().positive(),
  }),
]);
@Controller("v1/workspaces/:wid")
export class BrandHub {
  private queue = new Queue(scanQueue, { connection: redis });
  constructor() {
    let lastWarning = 0;
    this.queue.on("error", () => {
      if (Date.now() - lastWarning > 10000) {
        console.warn("Scan queue connection unavailable");
        lastWarning = Date.now();
      }
    });
  }
  async onModuleDestroy() {
    await this.queue.close();
  }
  @Get("brand")
  @Returns(reply.brand)
  @Header("Cache-Control", "private, no-store")
  async read(@Req() req: Request, @Param("wid") workspace_id: string) {
    const actor = await principal(req);
    return scoped(actor, workspace_id, async (tx) => {
      const { role } = await member(tx, actor, workspace_id);
      if (role === "owner") await expireRuns(tx, workspace_id);
      const sites = await tx.sites.findMany({
        where: { workspace_id },
        select: {
          id: true,
          url: true,
          locale: true,
          verified_at: true,
          reason: true,
          seo: true,
          seo_version: true,
          challenge: role === "owner",
        },
        orderBy: { created_at: "desc" },
      });
      const facts = await tx.brand_facts.findMany({
        where: { workspace_id },
        select: {
          id: true,
          value: true,
          original: true,
          edited: true,
          field: true,
          revision: true,
          locked: true,
          state: true,
          pages: { select: { url: true, created_at: true } },
        },
        orderBy: [{ created_at: "desc" }, { field: "asc" }, { id: "asc" }],
      });
      const runs = await tx.crawl_runs.findMany({
        where: { workspace_id },
        take: 10,
        orderBy: { created_at: "desc" },
        select: {
          id: true,
          source: true,
          status: true,
          reason: true,
          created_at: true,
          pages: {
            select: { url: true, reason: true, depth: true },
            orderBy: { depth: "asc" },
          },
        },
      });
      return { fixture, sites, facts, runs };
    });
  }
  @Post("sites")
  @Creates(reply.saved)
  @JsonBody(siteInput)
  async addSite(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() body: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(siteInput, body);
    let url: string;
    try {
      url = validateUrl(input.url, fixture).href;
    } catch (e) {
      throw new BadRequestException(reason(e));
    }
    return scoped(actor, workspace_id, async (tx) => {
      await owner(tx, actor, workspace_id);
      const site = await tx.sites.upsert({
        where: { workspace_id_url: { workspace_id, url } },
        create: {
          workspace_id,
          url,
          challenge: randomBytes(32).toString("hex"),
          locale: input.locale,
        },
        update: { locale: input.locale, ...changed() },
      });
      await audit(tx, actor, workspace_id, "site_registered", site.id);
      return { id: site.id };
    });
  }
  @Post("sites/:id/verify")
  @Creates(reply.verified)
  async verify(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Param("id") id: string,
  ) {
    const actor = await principal(req);
    parse(z.uuid(), id);
    const site = await scoped(actor, workspace_id, async (tx) => {
      await owner(tx, actor, workspace_id);
      const row = await tx.sites.findFirst({ where: { workspace_id, id } });
      if (!row) throw new NotFoundException();
      return row;
    });
    let failure: string | null = null,
      kept = false;
    try {
      const url = validateUrl(site.url, fixture);
      await verifyOwner(
        url,
        site.challenge,
        sourceReader(url, site.challenge, fixture),
        AbortSignal.timeout(5000),
      );
    } catch (e) {
      kept = !!site.verified_at && e instanceof NoAnswer;
      failure = reason(e);
    }
    await scoped(actor, workspace_id, async (tx) => {
      await owner(tx, actor, workspace_id);
      const result = await tx.sites.updateMany({
        where: { workspace_id, id, revision: site.revision },
        data: {
          verified_at: kept ? site.verified_at : failure ? null : new Date(),
          reason: kept ? site.reason : failure,
          ...changed(),
        },
      });
      if (!result.count)
        throw new ConflictException("Site changed. Retry verification.");
      await audit(
        tx,
        actor,
        workspace_id,
        failure ? "site_verification_failed" : "site_verified",
        id,
      );
    });
    if (failure)
      throw new BadRequestException(
        failure + (kept ? " Your website is still verified." : ""),
      );
    return { verified: true };
  }
  @Post("sites/:id/seo")
  @Creates(reply.saved)
  @JsonBody(editSeoRequest)
  async editSeo(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Param("id") raw: string,
    @Body() body: unknown,
  ) {
    const actor = await principal(req);
    const id = parse(z.uuid(), raw);
    const input = parse(editSeoRequest, body);
    return scoped(actor, workspace_id, async (tx) => {
      await owner(tx, actor, workspace_id);
      const site = await tx.sites.findFirst({ where: { workspace_id, id } });
      if (!site?.seo) throw new NotFoundException();
      const seo = site.seo as Report;
      if ("competitors" in input) {
        try {
          seo.competitors = [
            ...new Set(input.competitors.map((raw) => validateUrl(raw).href)),
          ];
          if (
            seo.competitors.some(
              (url) => new URL(url).origin === new URL(site.url).origin,
            )
          )
            throw Error();
        } catch {
          throw new BadRequestException(
            "Use separate HTTPS domains without credentials, queries or fragments.",
          );
        }
      } else {
        const issue = seo.issues.find((i) => i.id === input.issue);
        if (!issue) throw new NotFoundException();
        issue.ignored = input.ignored;
      }
      const updated = await tx.sites.updateMany({
        where: { workspace_id, id, seo_version: input.version },
        data: { seo, seo_version: { increment: 1 } },
      });
      if (!updated.count)
        throw new PreconditionFailedException(
          "Audit changed. Refresh and retry.",
        );
      await audit(
        tx,
        actor,
        workspace_id,
        "competitors" in input
          ? "seo_references"
          : input.ignored
            ? "seo_ignore"
            : "seo_restore",
        id,
      );
      return { id };
    });
  }
  @Post("scans")
  @Accepted(reply.scan)
  @JsonBody(scanInput)
  @HttpCode(202)
  async scan(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() body: unknown,
  ) {
    const actor = await principal(req);
    const { siteId, repair } = parse(scanInput, body);
    const run = await scoped(actor, workspace_id, async (tx) => {
      await owner(tx, actor, workspace_id);
      const site = await tx.sites.findFirst({
        where: { workspace_id, id: siteId },
      });
      if (!site) throw new NotFoundException();
      if (repair && (!fixture || site.url !== fixtureUrl))
        throw new BadRequestException("Demo only");
      if (!site.verified_at)
        throw new ForbiddenException("Verify ownership before scanning.");
      await expireRuns(tx, workspace_id);
      if (
        await tx.crawl_runs.count({
          where: { workspace_id, status: { in: active } },
        })
      )
        throw new ConflictException("A scan is already in progress.");
      const result = await tx.crawl_runs.create({
        data: {
          workspace_id,
          actor: actor.id,
          site_id: site.id,
          repair: repair ?? false,
          source: site.url,
          status: "queued",
          consent_at: new Date(),
        },
      });
      await audit(tx, actor, workspace_id, "crawl_consent", result.id);
      return result;
    });
    try {
      if (redis.status !== "ready") throw Error();
      await this.queue.add(
        "scan",
        { actor: actor.id, workspace: workspace_id, run: run.id },
        {
          jobId: run.id,
          attempts: 1,
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
    } catch {
      await scoped(actor, workspace_id, (tx) =>
        tx.crawl_runs.updateMany({
          where: { workspace_id, id: run.id, status: "queued" },
          data: { status: "failed", reason: "Queue unavailable", ...changed() },
        }),
      );
      throw new ServiceUnavailableException(
        "Queue unavailable. Check Redis before retrying.",
      );
    }
    return {
      runId: run.id,
      statusUrl: "/v1/workspaces/" + workspace_id + "/brand",
    };
  }
  @Post("brand/manual")
  @Creates(reply.saved)
  @JsonBody(manualInput)
  async manual(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() body: unknown,
  ) {
    const actor = await principal(req);
    const input = parse(manualInput, body);
    const file = "text" in input;
    const source = file
      ? "Upload · " + input.filename
      : "Manual · " + input.source;
    const facts = file
      ? extract(input.text.split(/\r?\n/))
      : [{ field: input.field, value: input.value }];
    if (!facts.length)
      throw new BadRequestException(
        "No facts found. Use one line per field, for example Tone: Helpful.",
      );
    return scoped(actor, workspace_id, async (tx) => {
      const { role } = await member(tx, actor, workspace_id);
      if (role !== "owner" && role !== "editor") throw new ForbiddenException();
      const run = await tx.crawl_runs.create({
        data: { workspace_id, actor: actor.id, source, status: "completed" },
      });
      await saveSources(tx, workspace_id, run.id, [
        {
          url: source,
          depth: 0,
          facts,
          checksum: checksum(file ? input.text : input.value),
        },
      ]);
      await audit(tx, actor, workspace_id, "manual_source", run.id);
      return { id: run.id };
    });
  }
  @Patch("facts/:id")
  @Returns(reply.revised)
  @JsonBody(editFact)
  async revise(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Param("id") id: string,
    @Body() body: unknown,
    @Headers("if-match") version: string,
  ) {
    const actor = await principal(req);
    parse(z.uuid(), id);
    const { action, value } = parse(editFact, body);
    return scoped(actor, workspace_id, async (tx) => {
      await owner(tx, actor, workspace_id);
      const row = await tx.brand_facts.findFirst({
        where: { workspace_id, id },
      });
      if (!row) throw new NotFoundException();
      if (version !== '"' + row.revision + '"')
        throw new PreconditionFailedException(
          "Fact changed. Refresh and review the newest value.",
        );
      if (row.locked && action !== "unlock")
        throw new ConflictException("Unlock before changing this fact.");
      if (action === "edit" && !value)
        throw new BadRequestException("A value is required.");
      const state =
        action === "reject"
          ? "rejected"
          : action === "edit" || action === "restore"
            ? "pending"
            : "approved";
      if (
        (action === "unlock" && !row.locked) ||
        (action === "lock" && row.state !== "approved") ||
        (row.state === "rejected" && action !== "restore")
      )
        throw new ConflictException(
          "Review the fact before changing this state.",
        );
      const result = await tx.brand_facts.update({
        where: { id },
        data: {
          ...changed(),
          state,
          locked: action === "lock",
          ...(action === "edit" ? { value, edited: true } : {}),
        },
      });
      await tx.brand_versions.createMany({
        data: [
          {
            workspace_id,
            actor: actor.id,
            fact_id: id,
            revision: result.revision,
            snapshot: {
              field: result.field,
              value: result.value,
              locked: result.locked,
              state,
              page: result.page_id,
            },
          },
        ],
      });
      await audit(tx, actor, workspace_id, "fact_" + action, id);
      return { revision: result.revision };
    });
  }
}
