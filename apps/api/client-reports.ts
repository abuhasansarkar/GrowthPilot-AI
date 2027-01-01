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
  Req,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
} from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { origin, principal, visitor, type Actor } from "./identity";
import { audit, member, mfaNeeded, owned, parse, scoped } from "./workspaces";
import { Creates, inputSchema, JsonBody, Returns } from "./api-body";
import { throttle } from "./limits";
import { ownerAccess } from "../../packages/contracts/owner-security";
import { transaction } from "../../packages/db";
import { asOwner, MissingOwner } from "../../packages/db/delivery";
import { compose, portfolioRow } from "../../packages/db/client-reports";
import {
  linkDigest,
  readPlan,
  runAt,
  savePlan,
  shareReport,
  StoppedPerson,
} from "../../packages/db/report-mail";
import { mailCommand, mailDesk } from "../../packages/contracts/report-mail";
import { localDay } from "../../packages/db/strategy";
import { normalizeLogo } from "../../packages/providers/graphics";
import {
  defaultAccent,
  portfolio,
  reportBrand,
  reportCommand,
  reportContent,
  reportDesk,
  revokeShare,
  sharedLink,
  sharedReport,
  validRange,
  type ClientReport,
  type Portfolio,
  type ReportDesk,
} from "../../packages/contracts/office";
type Tx = Prisma.TransactionClient;
const picture = (logo: Uint8Array | null) =>
  logo && "data:image/png;base64," + Buffer.from(logo).toString("base64");
const stale = () =>
  new ConflictException("This report changed. Reload and try again.");
async function read(
  tx: Tx,
  workspace_id: string,
  owner: boolean,
  link: string | null = null,
): Promise<ReportDesk> {
  const { name, timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { name: true, timezone: true },
  });
  const brand = await tx.report_brands.findUnique({ where: { workspace_id } });
  const rows = await tx.client_reports.findMany({
    where: { workspace_id, ...(owner ? {} : { state: "published" }) },
    include: { shares: { orderBy: { created_at: "desc" } } },
    orderBy: { created_at: "desc" },
    take: 30,
  });
  return {
    owner,
    today: localDay(Date.now(), timezone),
    brand: {
      name: brand?.name ?? name.slice(0, 80),
      accent: brand?.accent ?? defaultAccent,
      contact: brand?.contact ?? "",
      logo: picture(brand?.logo ?? null),
      revision: brand?.revision ?? 0,
    },
    reports: rows.map((r) => ({
      id: r.id,
      revision: r.revision,
      state: r.state as ClientReport["state"],
      content: reportContent.parse(r.content),
      logo: picture(r.logo),
      shares: owner
        ? r.shares.map((s) => ({
            id: s.id,
            expires: s.expires_at.toISOString(),
            revoked: !!s.revoked_at,
            views: s.views,
            last: s.last_view?.toISOString() ?? null,
          }))
        : [],
    })),
    link,
  };
}
async function setBrand(
  tx: Tx,
  workspace_id: string,
  revision: number,
  data: Omit<Prisma.report_brandsCreateManyInput, "workspace_id">,
) {
  const { count } = revision
    ? await tx.report_brands.updateMany({
        where: { workspace_id, revision },
        data: { ...data, revision: { increment: 1 } },
      })
    : await tx.report_brands.createMany({
        data: [{ ...data, workspace_id }],
        skipDuplicates: true,
      });
  if (!count) throw stale();
}
@Controller("v1/workspaces/:wid/client-reports")
export class ClientReports {
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOkResponse({ schema: inputSchema(reportDesk) })
  async get(@Req() req: Request, @Param("wid") id: string) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) =>
      read(tx, id, (await member(tx, actor, id)).role === "owner"),
    );
  }
  @Post()
  @Header("Cache-Control", "private, no-store")
  @JsonBody(reportCommand)
  @ApiCreatedResponse({ schema: inputSchema(reportDesk) })
  post(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return owned(req, workspace_id, async (tx, actor) => {
      const input = parse(reportCommand, raw);
      const link = await this.apply(tx, workspace_id, input);
      await audit(tx, actor, workspace_id, "report_" + input.action);
      return read(tx, workspace_id, true, link);
    });
  }
  private async apply(
    tx: Tx,
    workspace_id: string,
    input: ReturnType<typeof reportCommand.parse>,
  ) {
    if (input.action === "brand") {
      await setBrand(tx, workspace_id, input.revision, input.brand);
      return null;
    }
    if (input.action === "create") {
      const { timezone } = await tx.workspace.findUniqueOrThrow({
        where: { id: workspace_id },
        select: { timezone: true },
      });
      if (
        !validRange(input.from, input.to) ||
        input.to > localDay(Date.now(), timezone)
      )
        throw new BadRequestException(
          "Choose a period of up to six months that ends today or earlier.",
        );
      if ((await tx.client_reports.count({ where: { workspace_id } })) >= 500)
        throw new ConflictException("This workspace already has 500 reports.");
      const saved = await tx.report_brands.findUnique({
        where: { workspace_id },
      });
      const { name } = await tx.workspace.findUniqueOrThrow({
        where: { id: workspace_id },
        select: { name: true },
      });
      const content = await compose(
        tx,
        workspace_id,
        input,
        reportBrand.parse({
          name: saved?.name ?? name.slice(0, 80),
          accent: saved?.accent ?? defaultAccent,
          contact: saved?.contact ?? "",
        }),
      );
      await tx.client_reports.create({
        data: { workspace_id, content, logo: saved?.logo },
      });
      return null;
    }
    if (input.action === "share") {
      const report = await tx.client_reports.findFirst({
        where: { workspace_id, id: input.id, state: "published" },
      });
      if (!report)
        throw new ConflictException("Publish the report before sharing it.");
      const live = await tx.report_shares.count({
        where: {
          workspace_id,
          report: report.id,
          revoked_at: null,
          expires_at: { gt: new Date() },
        },
      });
      if (live >= 10)
        throw new ConflictException("Revoke one of the 10 open links first.");
      return (
        await shareReport(tx, workspace_id, report.id, input.days, origin)
      ).url;
    }
    const from = input.action === "publish" ? "draft" : "published";
    const { count } = await tx.client_reports.updateMany({
      where: {
        workspace_id,
        id: input.id,
        revision: input.revision,
        state: from,
      },
      data: {
        state: input.action === "publish" ? "published" : "withdrawn",
        revision: { increment: 1 },
      },
    });
    if (!count) throw stale();
    if (input.action === "withdraw")
      await tx.report_shares.updateMany({
        where: { workspace_id, report: input.id, revoked_at: null },
        data: { revoked_at: new Date() },
      });
    else {
      const readers = await tx.memberships.findMany({
        where: { workspace_id, role: { in: ["reviewer", "viewer"] } },
        select: { user_id: true },
      });
      if (readers.length)
        await tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,${readers.map((r) => r.user_id)}::text[],'client_report','A new report is ready',NULL)`;
    }
    return null;
  }
  // A separate path, because a read-only workspace must still be able to close a link.
  @Post("revoke")
  @Header("Cache-Control", "private, no-store")
  @JsonBody(revokeShare)
  @ApiCreatedResponse({ schema: inputSchema(reportDesk) })
  revoke(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return owned(req, workspace_id, async (tx, actor) => {
      const { id } = parse(revokeShare, raw);
      const { count } = await tx.report_shares.updateMany({
        where: { workspace_id, id, revoked_at: null },
        data: { revoked_at: new Date() },
      });
      if (!count) throw stale();
      await audit(tx, actor, workspace_id, "report_revoke");
      return read(tx, workspace_id, true);
    });
  }
  @Get("weekly")
  @Returns(mailDesk)
  @Header("Cache-Control", "private, no-store")
  weekly(@Req() req: Request, @Param("wid") workspace_id: string) {
    return owned(req, workspace_id, (tx) => readPlan(tx, workspace_id));
  }
  @Post("weekly")
  @Creates(mailDesk)
  @JsonBody(mailCommand)
  @Header("Cache-Control", "private, no-store")
  plan(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return owned(req, workspace_id, async (tx, actor) => {
      const input = parse(mailCommand, raw);
      const { plan, last } = await readPlan(tx, workspace_id);
      const revision =
        input.action === "save" ? input.plan.revision : input.revision;
      if (plan.revision !== revision)
        throw new ConflictException("Reload to see the latest schedule.");
      if (input.action === "save") {
        if (input.plan.active && !input.plan.people.length)
          throw new BadRequestException("Add an email address first.");
        const { timezone } = await tx.workspace.findUniqueOrThrow({
          where: { id: workspace_id },
          select: { timezone: true },
        });
        await savePlan(tx, workspace_id, actor.id, timezone, input.plan).catch(
          (e: unknown) => {
            if (!(e instanceof StoppedPerson)) throw e;
            throw new ConflictException(
              e.message +
                " stopped these emails, so this address cannot be added again.",
            );
          },
        );
      } else {
        if (!plan.active)
          throw new ConflictException("Turn the weekly report on first.");
        if (last && Date.now() - Date.parse(last) < 86400000)
          throw new ConflictException(
            "A report went out in the last 24 hours. Wait a day.",
          );
        const next_at = new Date();
        await tx.client_report_plans.update({
          where: { workspace_id },
          data: { next_at, issue: null },
        });
        await runAt(tx, workspace_id, next_at);
      }
      await audit(tx, actor, workspace_id, "report_mail_" + input.action);
      return readPlan(tx, workspace_id);
    });
  }
  @Post("logo")
  @Header("Cache-Control", "private, no-store")
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["image"],
      properties: { image: { type: "string", format: "binary" } },
    },
  })
  @ApiCreatedResponse({ schema: inputSchema(reportDesk) })
  @UseInterceptors(
    FileInterceptor("image", { limits: { fileSize: 2000000, files: 1 } }),
  )
  async logo(
    @Req() req: Request,
    @Param("wid") id: string,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ) {
    if (!file) throw new BadRequestException("Choose an image.");
    await owned(req, id, async () => undefined);
    const logo = await normalizeLogo(file.buffer).catch(() => {
      throw new BadRequestException("Use a JPEG, PNG or WebP up to 2 MB.");
    });
    return owned(req, id, async (tx, actor) => {
      const { brand } = await read(tx, id, true);
      await setBrand(tx, id, brand.revision, {
        name: brand.name,
        accent: brand.accent,
        contact: brand.contact,
        logo: new Uint8Array(logo),
      });
      await audit(tx, actor, id, "report_logo");
      return read(tx, id, true);
    });
  }
}
async function clients(actor: Actor): Promise<Portfolio> {
  if (!ownerAccess(actor)) throw mfaNeeded("Enable MFA first");
  const mine = await transaction(actor.id, "", (tx) =>
    tx.memberships.findMany({
      where: { user_id: actor.id, role: "owner" },
      select: { workspace_id: true },
      orderBy: { created_at: "asc" },
    }),
  );
  const shown = mine.slice(0, 20),
    rows: Portfolio["clients"] = [];
  // Each workspace is read in its own scope, so no query can cross clients.
  for (let i = 0; i < shown.length; i += 4)
    rows.push(
      ...(await Promise.all(
        shown.slice(i, i + 4).map(({ workspace_id }) =>
          scoped(actor, workspace_id, async (tx) => {
            const m = await member(tx, actor, workspace_id);
            if (m.role !== "owner") throw new ForbiddenException();
            return portfolioRow(tx, workspace_id);
          }),
        ),
      )),
    );
  return { clients: rows, more: mine.length - shown.length };
}
@Controller("v1")
export class ReportsHub {
  @Get("portfolio")
  @Header("Cache-Control", "private, no-store")
  @ApiOkResponse({ schema: inputSchema(portfolio) })
  async portfolio(@Req() req: Request) {
    return clients(await principal(req));
  }
  // Public. The link secret is the only credential and every refusal looks the same.
  @Post("shared-reports")
  @Header("Cache-Control", "private, no-store")
  @JsonBody(sharedLink)
  @ApiCreatedResponse({ schema: inputSchema(sharedReport) })
  async shared(@Req() req: Request, @Body() raw: unknown) {
    const { workspace, id, token } = parse(sharedLink, raw);
    await throttle("shared-report:" + visitor(req), 60);
    const gone = new NotFoundException(
      "This link has expired or was turned off. Ask the sender for a new one.",
    );
    return asOwner(workspace, async (tx) => {
      const share = await tx.report_shares.findFirst({
        where: {
          workspace_id: workspace,
          report: id,
          digest: linkDigest(token),
          revoked_at: null,
          expires_at: { gt: new Date() },
          item: { state: "published" },
        },
        include: { item: true },
      });
      if (!share) throw gone;
      await tx.report_shares.update({
        where: { id: share.id },
        data: { views: { increment: 1 }, last_view: new Date() },
      });
      return sharedReport.parse({
        content: share.item.content,
        logo: picture(share.item.logo),
        expires: share.expires_at.toISOString(),
      });
    }).catch((e: unknown) => {
      if (e instanceof MissingOwner) throw gone;
      throw e;
    });
  }
}
