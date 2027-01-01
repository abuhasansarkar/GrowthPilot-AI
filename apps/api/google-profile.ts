import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ApiQuery } from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { wall } from "../../packages/contracts/calendar";
import { month, shift } from "../../packages/contracts/customer-sources";
import {
  checkProfile,
  googleCommand,
  googleDesk,
  googleMonth,
  type GoogleDesk,
  type GoogleMonth,
} from "../../packages/contracts/google-profile";
import {
  googleIssue,
  open,
  openProfile,
  type Opened,
} from "../../packages/db/google-profile";
import { Creates, JsonBody, Returns } from "./api-body";
import { throttle } from "./limits";
import { audit, owned, parse } from "./workspaces";
type Tx = Prisma.TransactionClient;
// Google allows 300 questions a minute for the whole app, so one workspace
// gets a small part of it.
const guard = (w: string) => throttle("google:" + w, 20);
const log = (w: string, e: unknown) =>
  console.warn(
    JSON.stringify({
      event: "google_profile",
      workspace: w,
      message: (e as Error).message.slice(0, 200),
    }),
  );
async function show(w: string, opened: Opened): Promise<GoogleDesk> {
  const { profile, ...rest } = opened;
  const empty: GoogleDesk = {
    ...rest,
    average: null,
    total: 0,
    reviews: [],
    checks: [],
    reviewLink: null,
    mapsLink: null,
  };
  if (!profile) return empty;
  try {
    const [list, facts] = await Promise.all([
      profile.reviews(),
      profile.facts(),
    ]);
    return {
      ...empty,
      ...list,
      checks: checkProfile(
        facts,
        {
          total: list.total,
          unanswered: list.reviews.filter(open).length,
        },
        Date.now(),
      ),
      reviewLink: facts.reviewLink,
      mapsLink: facts.mapsLink,
    };
  } catch (e) {
    log(w, e);
    return {
      ...empty,
      state: "issue",
      canReply: false,
      issue: googleIssue(e),
    };
  }
}
const today = async (tx: Tx, id: string) => {
  const { timezone } = await tx.workspace.findUniqueOrThrow({
    where: { id },
    select: { timezone: true },
  });
  const now = wall(Date.now(), timezone).slice(0, 10);
  // Google has no numbers for a day that is not over.
  const yesterday = new Date(
    Date.parse(now + "T12:00:00Z") - 86400000,
  ).toISOString();
  return { now, yesterday: yesterday.slice(0, 10) };
};
const last = (m: string) =>
  new Date(Date.parse(shift(m, 1) + "-01T12:00:00Z") - 86400000)
    .toISOString()
    .slice(0, 10);
@Controller("v1/workspaces/:wid/google")
export class GoogleProfile {
  @Get()
  @Returns(googleDesk)
  @Header("Cache-Control", "private, no-store")
  async read(@Req() req: Request, @Param("wid") w: string) {
    const opened = await owned(req, w, (tx, a) => openProfile(tx, w, a.id));
    if (opened.profile) await guard(w);
    return show(w, opened);
  }
  @Get("month")
  @Returns(googleMonth)
  @ApiQuery({ name: "month", required: false })
  @Header("Cache-Control", "private, no-store")
  async numbers(
    @Req() req: Request,
    @Param("wid") w: string,
    @Query("month") raw?: string,
  ): Promise<GoogleMonth> {
    const asked = raw === undefined ? undefined : parse(month, raw);
    const { opened, now, yesterday } = await owned(req, w, async (tx, a) => ({
      opened: await openProfile(tx, w, a.id),
      ...(await today(tx, w)),
    }));
    const thisMonth = now.slice(0, 7);
    const shown = asked && asked < thisMonth ? asked : thisMonth;
    const { profile, state, demo, issue } = opened;
    const empty = {
      state,
      demo,
      issue,
      month: shown,
      current: null,
      before: null,
    };
    if (!profile) return empty;
    await guard(w);
    const first = shown + "-01",
      end = last(shown) < yesterday ? last(shown) : yesterday,
      before = shift(shown, -1);
    try {
      const [current, previous] = await Promise.all([
        end < first ? null : profile.numbers(first, end),
        profile.numbers(before + "-01", last(before)),
      ]);
      return { ...empty, current, before: previous };
    } catch (e) {
      log(w, e);
      return { ...empty, state: "issue", issue: googleIssue(e) };
    }
  }
  @Post()
  @Creates(googleDesk)
  @JsonBody(googleCommand)
  @Header("Cache-Control", "private, no-store")
  async write(
    @Req() req: Request,
    @Param("wid") w: string,
    @Body() raw: unknown,
  ) {
    const input = parse(googleCommand, raw);
    const body = input.action === "reply" ? input.text : null;
    await guard(w);
    const { profile, id } = await owned(req, w, async (tx, actor) => {
      const { profile, canReply, demo } = await openProfile(tx, w, actor.id);
      if (!profile)
        throw new ConflictException("Connect your Google profile first.");
      if (!profile.holds(input.review))
        throw new NotFoundException("This review is not in your profile.");
      if (!canReply)
        throw new ConflictException(
          "Answers are turned off on this server. Write this one on Google.",
        );
      const row = await tx.google_replies.create({
        data: {
          workspace_id: w,
          actor: actor.id,
          review: input.review,
          body,
          simulated: demo,
        },
      });
      return { profile, id: row.id };
    });
    try {
      if (body === null) await profile.remove(input.review);
      else await profile.reply(input.review, body);
    } catch (e) {
      log(w, e);
      throw new ServiceUnavailableException(googleIssue(e));
    }
    return show(
      w,
      await owned(req, w, async (tx, actor) => {
        await tx.google_replies.updateMany({
          where: { workspace_id: w, id },
          data: { sent_at: new Date() },
        });
        await audit(
          tx,
          actor,
          w,
          body === null ? "ask_answer_removed" : "ask_answer",
        );
        return openProfile(tx, w, actor.id);
      }),
    );
  }
}
