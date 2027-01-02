import { JsonBody, Creates, Returns } from "./api-body";
import {
  Body,
  Controller,
  Post,
  Get,
  Req,
  Param,
  Header,
  ConflictException,
} from "@nestjs/common";
import * as shape from "../../packages/contracts/responses";
import type { Request } from "express";
import {
  metrics,
  reportPlan,
  type ReportView,
} from "../../packages/contracts/reports";
import { scheduleReport, snapshot } from "../../packages/db/reports";
import { audit, parse } from "./workspaces";
import { automationOwner } from "./followups";
@Controller("v1/workspaces/:wid/weekly-reports")
export class WeeklyReports {
  @Get()
  @Returns(shape.weeklyReports)
  @Header("Cache-Control", "private, no-store")
  read(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
  ): Promise<ReportView> {
    return automationOwner(req, workspace_id, "reports", async (tx) => {
      const plan = await tx.report_plans.findUnique({
        where: { workspace_id },
      });
      const { timezone } = await tx.workspace.findUniqueOrThrow({
        where: { id: workspace_id },
      });
      const recent = await tx.weekly_reports.findMany({
        where: { workspace_id },
        orderBy: { ends_at: "desc" },
        take: 12,
      });
      const end = new Date(Math.floor(Date.now() / 60000) * 60000);
      return {
        plan: {
          revision: plan?.revision ?? 0,
          active: !!plan?.next_at,
          weekday: plan?.weekday ?? 1,
          clock: plan?.clock ?? "09:00",
        },
        timezone,
        next: plan?.next_at?.toISOString() ?? null,
        issue: plan?.issue ?? null,
        preview: await snapshot(tx, workspace_id, timezone, end),
        history: recent.map((r) => ({
          from: r.starts_at.toISOString(),
          to: r.ends_at.toISOString(),
          timezone: r.timezone,
          counts: metrics.parse(r.summary),
        })),
      };
    });
  }
  @Post()
  @Creates(shape.done)
  @JsonBody(reportPlan)
  change(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    const plan = parse(reportPlan, raw);
    return automationOwner(req, workspace_id, "reports", async (tx, actor) => {
      const current = await tx.report_plans.findUnique({
        where: { workspace_id },
      });
      if ((current?.revision ?? 0) !== plan.revision)
        throw new ConflictException("Reload to see the latest schedule.");
      const { timezone } = await tx.workspace.findUniqueOrThrow({
        where: { id: workspace_id },
      });
      await scheduleReport(
        tx,
        workspace_id,
        actor.id,
        plan,
        timezone,
        Date.now(),
      );
      await audit(
        tx,
        actor,
        workspace_id,
        plan.active ? "weekly_report_scheduled" : "weekly_report_paused",
      );
      return { ok: true };
    });
  }
}
