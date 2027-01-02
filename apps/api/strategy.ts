import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpException,
  ForbiddenException,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ApiCreatedResponse, ApiOkResponse, ApiQuery } from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { z } from "zod";
import { audit, owned, parse } from "./workspaces";
import { inputSchema, JsonBody } from "./api-body";
import { modelEnabled } from "./engine";
import { reserveExtraction } from "./budget";
import { team } from "../../packages/db/journeys";
import {
  arms,
  baselineFor,
  gather,
  localDay,
  measuredNow,
  openAdvice,
  readDesk,
  readFacts,
  scheduleBriefing,
} from "../../packages/db/strategy";
import { readBudget, readQuarter } from "../../packages/db/marketing";
import { assign } from "../../packages/db/tasks";
import {
  budgetInput,
  budgetQuery,
  budgetView,
  monthsAhead,
} from "../../packages/contracts/budget";
import { shift } from "../../packages/contracts/customer-sources";
import { unproven } from "../../packages/contracts/positioning";
import {
  quarterOf,
  quarterView,
  reviewInput,
  reviewQuery,
} from "../../packages/contracts/quarter";
import { ask } from "../../packages/providers/engine";
import {
  advisorVersion,
  checkNarrative,
  deskInput,
  instructions,
} from "../../packages/providers/advisor";
import { Correction, day } from "../../packages/contracts/planner";
import {
  command,
  desk,
  experimentInput,
  goalEnd,
  measure,
  narrative,
  type Command,
} from "../../packages/contracts/strategy";
type Tx = Prisma.TransactionClient;
const stale = () =>
  new ConflictException(
    "This record changed. Reload the desk and check the latest version.",
  );
const full = (what: string, n: number) =>
  new ConflictException("You can keep up to " + n + " " + what + ".");
async function zoneOf(tx: Tx, id: string) {
  return (
    await tx.workspace.findUniqueOrThrow({
      where: { id },
      select: { timezone: true },
    })
  ).timezone;
}
async function soon(tx: Tx, id: string, month?: string) {
  if (!month) return;
  const today = localDay(Date.now(), await zoneOf(tx, id)).slice(0, 7);
  if (month > shift(today, monthsAhead))
    throw new BadRequestException(
      "Plan up to " + monthsAhead + " months ahead.",
    );
}
const lookBack = async (tx: Tx, id: string, quarter?: string) => {
  const zone = await zoneOf(tx, id);
  return readQuarter(
    tx,
    id,
    (row) => arms(tx, id, experimentInput.parse(row.design), zone),
    quarter,
  );
};
async function decide(
  tx: Tx,
  workspace_id: string,
  actor: string,
  input: Extract<Command, { action: "decide" }>,
) {
  const { evidence } = await gather(tx, workspace_id);
  const { facts } = evidence,
    { today } = facts;
  // The browser sends a key only. The evidence always comes from the current records.
  const advice = (await openAdvice(tx, workspace_id, evidence)).find(
    (a) => a.key === input.key,
  );
  if (!advice)
    throw new ConflictException(
      "The evidence changed or this was already decided. Reload the desk.",
    );
  const { state, note, task, review } = input;
  if (state === "dismissed" && note.length < 3)
    throw new BadRequestException("Write a short reason before dismissing.");
  if (state === "dismissed" && (task || review))
    throw new BadRequestException("A dismissed item has no task or review.");
  if (
    state === "accepted" &&
    (!review || review <= today || review > day(today, 120))
  )
    throw new BadRequestException(
      "Choose a review date within the next 120 days.",
    );
  if (task && (task.due < today || task.due > day(today, 365)))
    throw new BadRequestException("Choose a task date from today onward.");
  const row = await tx.decisions.create({
    data: {
      workspace_id,
      key: advice.key,
      actor,
      advice,
      state,
      note,
      review_on: review,
      baseline: (review && baselineFor(facts, advice, review)) || undefined,
    },
  });
  if (task)
    await assign(tx, workspace_id, {
      title: advice.title.slice(0, 160),
      note: advice.step,
      assignee: task.assignee,
      due: task.due,
      decision: row.id,
    });
}
async function apply(
  tx: Tx,
  workspace_id: string,
  actor: string,
  input: Command,
) {
  const zone = await zoneOf(tx, workspace_id),
    today = localDay(Date.now(), zone);
  if (input.action === "decide") return decide(tx, workspace_id, actor, input);
  if (input.action === "briefing") {
    const { weekday, clock, active, revision } = input;
    const data = { weekday, clock, active, actor, issue: null };
    const { count } = revision
      ? await tx.briefing_plans.updateMany({
          where: { workspace_id, revision },
          data: { ...data, revision: { increment: 1 } },
        })
      : await tx.briefing_plans.createMany({
          data: [{ workspace_id, ...data }],
          skipDuplicates: true,
        });
    if (!count) throw stale();
    return scheduleBriefing(tx, workspace_id, zone, input, Date.now());
  }
  if (input.action === "position") {
    const { revision, position: content } = input;
    const facts = await tx.brand_facts.findMany({
      where: { workspace_id, state: "approved" },
      select: { id: true, field: true, value: true },
    });
    if (
      content.proof.some(
        (p) =>
          !facts.some(
            (f) => f.id === p && ["offer", "location"].includes(f.field),
          ),
      )
    )
      throw new BadRequestException(
        "Choose approved facts of the Brand Hub as proof.",
      );
    const { proof, ...words } = content;
    void proof;
    // The difference ends up in posts, so it follows the rule for ads.
    const missing = unproven(
      Object.values(words),
      facts.filter((f) => f.field !== "forbidden").map((f) => f.value),
    );
    if (missing.length)
      throw new BadRequestException(
        "Not found in approved brand facts: " +
          missing.join(", ") +
          ". Remove it or approve the fact in Brand Hub first.",
      );
    const { count } = revision
      ? await tx.positions.updateMany({
          where: { workspace_id, revision },
          data: { content, revision: { increment: 1 } },
        })
      : await tx.positions.createMany({
          data: [{ workspace_id, content }],
          skipDuplicates: true,
        });
    if (!count) throw stale();
    return;
  }
  const { id } = input,
    where = { workspace_id, id };
  if (input.action === "audience") {
    const { revision, market, profile } = input;
    if (
      !revision &&
      (await tx.audiences.count({
        where: { workspace_id, archived: false },
      })) >= 20
    )
      throw full("audience profiles", 20);
    const { count } = revision
      ? await tx.audiences.updateMany({
          where: { ...where, revision, archived: false },
          data: { market, profile, revision: { increment: 1 } },
        })
      : await tx.audiences.createMany({
          data: [{ ...where, market, profile }],
          skipDuplicates: true,
        });
    if (!count) throw stale();
  } else if (input.action === "audience_archive") {
    const { count } = await tx.audiences.updateMany({
      where: { ...where, revision: input.revision, archived: false },
      data: { archived: true, revision: { increment: 1 } },
    });
    if (!count) throw stale();
  } else if (input.action === "goal") {
    const { goal } = input;
    if (goal.starts < day(today, -30) || goal.starts > day(today, 60))
      throw new BadRequestException(
        "Start within the last 30 or the next 60 days.",
      );
    const open = await tx.goals.findMany({
      where: { workspace_id, closed: false },
    });
    if (open.length >= 12) throw full("open goals", 12);
    if (
      open.some(
        (g) =>
          g.market === goal.market &&
          g.metric === goal.metric &&
          g.starts <= goalEnd(goal) &&
          goalEnd(g) >= goal.starts,
      )
    )
      throw new ConflictException(
        "An open goal already covers this result and period. Close it first.",
      );
    const facts = await readFacts(tx, workspace_id, zone, Date.now());
    const until = day(goal.starts > today ? today : goal.starts, -1);
    const baseline = measure(
      facts,
      goal.metric,
      goal.market,
      day(until, 1 - goal.horizon),
      until,
    );
    const { count } = await tx.goals.createMany({
      data: [{ ...where, ...goal, baseline }],
      skipDuplicates: true,
    });
    if (!count) throw stale();
  } else if (input.action === "goal_close") {
    const { count } = await tx.goals.updateMany({
      where: { ...where, revision: input.revision, closed: false },
      data: { closed: true, revision: { increment: 1 } },
    });
    if (!count) throw stale();
  } else if (input.action === "experiment") {
    const { design } = input;
    // Written down before the data arrives, so a past winner cannot be picked.
    if (design.starts < today)
      throw new BadRequestException("Start the test today or later.");
    if (design.starts > day(today, 60))
      throw new BadRequestException("Start the test within 60 days.");
    if (
      (await tx.tracking_links.count({
        where: {
          workspace_id,
          id: { in: [design.a, design.b] },
          published_at: { not: null },
        },
      })) !== 2
    )
      throw new BadRequestException("Choose two published posts.");
    const rows = await tx.experiments.findMany({ where: { workspace_id } });
    if (rows.length >= 50) throw full("tests", 50);
    if (
      rows.some((r) => {
        const d = experimentInput.parse(r.design);
        return (
          !r.result &&
          d.starts <= design.ends &&
          d.ends >= design.starts &&
          [d.a, d.b].some((x) => x === design.a || x === design.b)
        );
      })
    )
      throw new ConflictException(
        "One of these posts is already part of an open test.",
      );
    const { count } = await tx.experiments.createMany({
      data: [{ ...where, design }],
      skipDuplicates: true,
    });
    if (!count) throw stale();
  } else if (input.action === "experiment_close") {
    const row = await tx.experiments.findFirst({
      where: { ...where, revision: input.revision },
    });
    if (!row || row.result) throw stale();
    const [a, b] = await arms(
      tx,
      workspace_id,
      experimentInput.parse(row.design),
      zone,
    );
    await tx.experiments.update({
      where: { id },
      data: {
        result: { a, b, note: input.note, at: today },
        revision: { increment: 1 },
      },
    });
  } else {
    const row = await tx.decisions.findFirst({
      where: { ...where, revision: input.revision },
    });
    if (!row) throw stale();
    if (input.action === "score") {
      await tx.decisions.update({
        where: { id },
        data: { score: input.score, revision: { increment: 1 } },
      });
      return;
    }
    if (row.state !== "accepted" || row.outcome) throw stale();
    if (row.review_on && row.review_on > today)
      throw new ConflictException(
        "The review date is " + row.review_on + ". Record the result then.",
      );
    const facts = await readFacts(tx, workspace_id, zone, Date.now());
    await tx.decisions.update({
      where: { id },
      data: {
        outcome: input.outcome,
        measured: measuredNow(facts, row, zone),
        ...(input.note
          ? {
              note: [row.note, input.note]
                .filter(Boolean)
                .join(" · ")
                .slice(0, 400),
            }
          : {}),
        revision: { increment: 1 },
      },
    });
  }
}
@Controller("v1/workspaces/:wid/strategy")
export class Strategy {
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOkResponse({ schema: inputSchema(desk) })
  get(@Req() req: Request, @Param("wid") id: string) {
    return owned(req, id, (tx) => readDesk(tx, id, modelEnabled(id)));
  }
  @Post()
  @Header("Cache-Control", "private, no-store")
  @JsonBody(command)
  @ApiCreatedResponse({ schema: inputSchema(desk) })
  post(@Req() req: Request, @Param("wid") id: string, @Body() raw: unknown) {
    return owned(req, id, async (tx, actor) => {
      const input = parse(command, raw);
      if (
        "task" in input &&
        input.task &&
        !(await team(tx, id)).some((m) => m.id === input.task!.assignee)
      )
        throw new NotFoundException("Choose a current owner or editor.");
      await apply(tx, id, actor.id, input);
      await audit(tx, actor, id, "strategy_" + input.action);
      return readDesk(tx, id, modelEnabled(id));
    });
  }
  @Get("budget")
  @Header("Cache-Control", "private, no-store")
  @ApiOkResponse({ schema: inputSchema(budgetView) })
  @ApiQuery({ name: "month", required: false, example: "2027-01" })
  budget(@Req() req: Request, @Param("wid") id: string, @Query() raw: unknown) {
    return owned(req, id, async (tx) => {
      const { month } = parse(budgetQuery, raw ?? {});
      await soon(tx, id, month);
      return readBudget(tx, id, month);
    });
  }
  @Post("budget")
  @Header("Cache-Control", "private, no-store")
  @JsonBody(budgetInput)
  @ApiCreatedResponse({ schema: inputSchema(budgetView) })
  saveBudget(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return owned(req, workspace_id, async (tx, actor) => {
      const { month, revision, content } = parse(budgetInput, raw);
      await soon(tx, workspace_id, month);
      const { count } = revision
        ? await tx.budget_plans.updateMany({
            where: { workspace_id, month, revision },
            data: { content, revision: { increment: 1 } },
          })
        : await tx.budget_plans.createMany({
            data: [{ workspace_id, month, content }],
            skipDuplicates: true,
          });
      if (!count) throw stale();
      await audit(tx, actor, workspace_id, "strategy_budget");
      return readBudget(tx, workspace_id, month);
    });
  }
  @Get("review")
  @Header("Cache-Control", "private, no-store")
  @ApiOkResponse({ schema: inputSchema(quarterView) })
  @ApiQuery({ name: "quarter", required: false, example: "2026-Q4" })
  review(@Req() req: Request, @Param("wid") id: string, @Query() raw: unknown) {
    return owned(req, id, (tx) =>
      lookBack(tx, id, parse(reviewQuery, raw ?? {}).quarter),
    );
  }
  @Post("review")
  @Header("Cache-Control", "private, no-store")
  @JsonBody(reviewInput)
  @ApiCreatedResponse({ schema: inputSchema(quarterView) })
  saveReview(
    @Req() req: Request,
    @Param("wid") workspace_id: string,
    @Body() raw: unknown,
  ) {
    return owned(req, workspace_id, async (tx, actor) => {
      const { quarter, revision, content } = parse(reviewInput, raw);
      const today = localDay(Date.now(), await zoneOf(tx, workspace_id));
      if (quarter > quarterOf(today))
        throw new BadRequestException("This quarter has not started.");
      const { count } = revision
        ? await tx.quarter_reviews.updateMany({
            where: { workspace_id, quarter, revision },
            data: { content, revision: { increment: 1 } },
          })
        : await tx.quarter_reviews.createMany({
            data: [{ workspace_id, quarter, content }],
            skipDuplicates: true,
          });
      if (!count) throw stale();
      await audit(tx, actor, workspace_id, "strategy_review");
      return lookBack(tx, workspace_id, quarter);
    });
  }
  // Off until the owner enables the model and 20 ratings reach a median of four.
  @Post("advise")
  @Header("Cache-Control", "private, no-store")
  @JsonBody(z.strictObject({}))
  @ApiCreatedResponse({ schema: inputSchema(narrative) })
  async advise(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    parse(z.strictObject({}), raw ?? {});
    const load = () =>
      owned(req, id, async (tx) => {
        const d = await readDesk(tx, id, modelEnabled(id));
        if (!d.model)
          throw new ForbiddenException(
            "AI explanations stay off until 20 ratings reach the quality gate.",
          );
        if (!d.advice.length)
          throw new ConflictException("There is no open recommendation.");
        return d;
      });
    const first = await load();
    let ok = false,
      tokens = 0,
      cost = 0;
    try {
      const input = deskInput(first);
      await reserveExtraction(id);
      const received = await ask(
        "desk",
        narrative,
        instructions,
        input,
        process.env.OPENAI_API_KEY!,
      );
      ({ tokens, cost } = received);
      const result = checkNarrative(received.raw, input, first.advice);
      // The records may have changed during the outside call.
      if (deskInput(await load()) !== input)
        throw new ConflictException("The desk changed. Try again.");
      ok = true;
      return result;
    } catch (e) {
      if (e instanceof HttpException) throw e;
      if (e instanceof Correction) throw new BadRequestException(e.message);
      throw new ServiceUnavailableException(
        "No usable explanation was returned. Your desk is unchanged.",
      );
    } finally {
      await owned(req, id, (tx, actor) =>
        audit(
          tx,
          actor,
          id,
          "strategy_advise",
          JSON.stringify({ version: advisorVersion, ok, tokens, cost }),
        ),
      );
    }
  }
}
