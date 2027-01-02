import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { ApiParam, ApiQuery } from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { at } from "../../packages/contracts/agency";
import { wall } from "../../packages/contracts/calendar";
import {
  customerSources,
  sourcesView,
} from "../../packages/contracts/customer-sources";
import {
  addDays,
  command,
  desk,
  canMove,
  publicForm,
  received,
  reminders,
  setup,
  sheet,
  sheetLimit,
  states,
  submission,
  view,
  type Command,
  type State,
} from "../../packages/contracts/leads";
import { day } from "../../packages/contracts/planner";
import { agree } from "../../packages/db/customer-mail";
import { readSources } from "../../packages/db/customer-sources";
import {
  BadPicture,
  formOwner,
  newKey,
  opened,
  openToken,
  readDesk,
  readSheet,
  remind,
  StaleForm,
  stopReminder,
  submit,
} from "../../packages/db/leads";
import { asOwner } from "../../packages/db/delivery";
import { askAfter, dropAsk, planAsk } from "../../packages/db/reputation";
import { Creates, FileReply, JsonBody, Returns } from "./api-body";
import { origin, visitor } from "./identity";
import { throttle } from "./limits";
import { audit, owned, parse } from "./workspaces";
type Tx = Prisma.TransactionClient;
const secret = process.env.SESSION_SECRET!;
const address = z.string().regex(/^[A-Za-z0-9_-]{22}$/);
const closed = () =>
  new NotFoundException("This form is closed. Please contact the business.");
async function findForm(key: string) {
  if (!address.safeParse(key).success) throw closed();
  const w = await formOwner(key);
  if (!w) throw closed();
  return w;
}
// Open to everybody who has the address. It shows only what the owner wrote.
@Controller("v1/quote/:key")
@ApiParam({ name: "key", type: String })
export class QuoteForm {
  @Get()
  @Returns(publicForm)
  @Header("Cache-Control", "no-store")
  async read(@Param("key") key: string) {
    const w = await findForm(key);
    return asOwner(w, async (tx) => {
      const row = await tx.quote_forms.findFirst({
        where: { workspace_id: w, key, active: true },
        include: { workspace: { select: { name: true, locale: true } } },
      });
      if (!row) throw closed();
      return {
        business: row.workspace.name,
        locale: row.workspace.locale,
        setup: setup.parse(row.setup),
        token: openToken(secret, key),
        news: !!(await tx.news_setup.count({ where: { workspace_id: w } })),
      };
    });
  }
  @Post()
  @Returns(received)
  @JsonBody(submission)
  @HttpCode(200)
  async send(
    @Req() req: Request,
    @Param("key") key: string,
    @Body() raw: unknown,
  ) {
    const w = await findForm(key);
    const from = createHash("sha256")
      .update(secret + (visitor(req) ?? ""))
      .digest("hex")
      .slice(0, 24);
    await throttle("quote:from:" + from, 20, 600);
    await throttle("quote:form:" + w, 120, 3600);
    const input = parse(submission, raw);
    try {
      const seconds = opened(secret, key, input.token);
      if (!(await submit(w, key, input, seconds))) throw closed();
    } catch (e) {
      if (e instanceof StaleForm)
        throw new ConflictException({
          code: "stale_form",
          message: "The form was open for a long time. Please send it again.",
        });
      if (e instanceof BadPicture)
        throw new BadRequestException({
          code: "invalid_fields",
          message: "Use a JPEG, PNG or WebP picture, or send it without one.",
          field: "photo",
        });
      throw e;
    }
    // Junk and repeated requests get the same answer, so nobody can test the filter.
    return { status: "received" as const };
  }
}
async function change(tx: Tx, workspace_id: string, input: Command) {
  if (input.action === "form") {
    const row = await tx.quote_forms.findUnique({ where: { workspace_id } });
    if ((row?.revision ?? 0) !== input.revision)
      throw new ConflictException("The form changed. Reload before saving.");
    const { active, setup } = input;
    await tx.quote_forms.upsert({
      where: { workspace_id },
      create: { workspace_id, key: newKey(), active, setup },
      update: {
        active,
        setup,
        revision: { increment: 1 },
        updated_at: new Date(),
      },
    });
    return;
  }
  if (input.action === "replace") {
    const { count } = await tx.quote_forms.updateMany({
      where: { workspace_id, revision: input.revision },
      data: {
        key: newKey(),
        revision: { increment: 1 },
        updated_at: new Date(),
      },
    });
    if (!count)
      throw new ConflictException("The form changed. Reload before saving.");
    return;
  }
  if (input.action === "add") {
    const { action, day: on, ...fields } = input;
    void action;
    const { timezone } = await tx.workspace.findUniqueOrThrow({
      where: { id: workspace_id },
      select: { timezone: true },
    });
    const now = new Date(),
      today = wall(now.getTime(), timezone).slice(0, 10);
    if (on > today || on < day(today, -addDays))
      throw new BadRequestException({
        code: "invalid_fields",
        message: "Choose a day of the last " + addDays + " days.",
        field: "day",
      });
    const digest = createHash("sha256")
      .update(JSON.stringify({ ...fields, on }))
      .digest("hex");
    if (await tx.quote_requests.count({ where: { workspace_id, digest } }))
      throw new ConflictException("This person is already on the list.");
    const received_at =
      on === today ? now : new Date(at(on, "12:00", timezone));
    return (
      await tx.quote_requests.create({
        data: {
          ...fields,
          workspace_id,
          digest,
          manual: true,
          state: "answered",
          received_at,
          answered_at: received_at,
        },
      })
    ).id;
  }
  const { id, revision } = input;
  const row = await tx.quote_requests.findFirst({
    where: { workspace_id, id },
  });
  if (!row) throw new NotFoundException("Request unavailable.");
  if (row.revision !== revision)
    throw new ConflictException("This request changed. Reload and try again.");
  const save = (data: Prisma.quote_requestsUncheckedUpdateInput) =>
    tx.quote_requests.update({
      where: { workspace_id_id: { workspace_id, id } },
      data: { ...data, revision: { increment: 1 } },
    });
  if (input.action === "move") {
    const { state, value } = input;
    // The same state again only corrects the value of a won job.
    if (
      state === row.state
        ? state !== "won"
        : !canMove(row.state as State, state)
    )
      throw new ConflictException("Choose another step for this request.");
    if (value !== null && state !== "won")
      throw new BadRequestException("Only a won job has a value.");
    const now = new Date();
    await save({
      state,
      value,
      // Back to waiting means that nobody has answered yet.
      answered_at:
        state === "new" || state === "spam" ? null : (row.answered_at ?? now),
      closed_at:
        state === "won" || state === "lost"
          ? state === row.state
            ? row.closed_at
            : now
          : null,
    });
    const next = reminders[row.reminded];
    if (state === "new" && next)
      await remind(tx, workspace_id, id, new Date(Date.now() + next));
    else await stopReminder(tx, workspace_id, id);
    if (state !== "won") await dropAsk(tx, workspace_id, id);
    else if (state !== row.state)
      await planAsk(tx, workspace_id, id, new Date(Date.now() + askAfter));
    return;
  }
  if (input.action === "erase") {
    await tx.quote_photos.deleteMany({ where: { workspace_id, request: id } });
    await save({
      name: "Removed",
      email: null,
      phone: null,
      area: "",
      message: "",
      erased: true,
    });
    await stopReminder(tx, workspace_id, id);
    await dropAsk(tx, workspace_id, id);
    return;
  }
  if (row.erased || row.state === "spam")
    throw new ConflictException("This request has no contact details.");
  if (row.customer)
    throw new ConflictException("This person is already in Sales CRM.");
  const { segment } = input;
  // One address is one customer, so a second request joins the first profile.
  const known = row.email
    ? await tx.sales_customers.findFirst({
        where: { workspace_id, segment, email: row.email },
      })
    : null;
  if (known && !known.phone && row.phone)
    await tx.sales_customers.update({
      where: { workspace_id_id: { workspace_id, id: known.id } },
      data: { phone: row.phone, revision: { increment: 1 } },
    });
  const refused =
    !known &&
    !!row.email &&
    !!(
      (await tx.sales_customers.count({
        where: { workspace_id, email: row.email, blocked: true },
      })) ||
      (await tx.followup_contacts.count({
        where: {
          workspace_id,
          email: row.email,
          withdrawn_at: { not: null },
        },
      }))
    );
  const customer =
    known?.id ??
    (
      await tx.sales_customers.create({
        data: {
          id: randomUUID(),
          workspace_id,
          segment,
          name: row.name,
          // A business needs a person who decides. The sender is the first guess.
          decision: segment === "B2B" ? row.name : "",
          email: row.email,
          phone: row.phone,
          blocked: refused,
        },
      })
    ).id;
  await save({ customer });
  // The person agreed in the form, so the customer keeps it with that date.
  if (row.news && row.email && !refused && !known?.blocked)
    await agree(
      tx,
      workspace_id,
      { id: customer, email: row.email },
      "form",
      row.received_at,
    );
}
@Controller("v1/workspaces/:wid/leads")
export class Leads {
  @Get()
  @Returns(desk)
  @ApiQuery({ name: "state", enum: [...states], required: false })
  @ApiQuery({ name: "cursor", type: String, format: "uuid", required: false })
  @ApiQuery({ name: "id", type: String, format: "uuid", required: false })
  @ApiQuery({
    name: "find",
    required: false,
    schema: { type: "string", maxLength: 80 },
  })
  @Header("Cache-Control", "private, no-store")
  read(@Req() req: Request, @Param("wid") w: string, @Query() raw: unknown) {
    return owned(req, w, (tx) => readDesk(tx, w, origin, parse(view, raw)));
  }
  @Post()
  @Creates(desk)
  @JsonBody(command)
  @Header("Cache-Control", "private, no-store")
  write(@Req() req: Request, @Param("wid") w: string, @Body() raw: unknown) {
    return owned(req, w, async (tx, actor) => {
      const input = parse(command, raw);
      const id =
        (await change(tx, w, input)) || ("id" in input ? input.id : undefined);
      await audit(tx, actor, w, "lead_" + input.action, id);
      return readDesk(tx, w, origin, { state: "new", id });
    });
  }
  // The owner's own list of customers, to keep or to open in a spreadsheet.
  @Get("export")
  @FileReply("text/csv", 200)
  @Header("Cache-Control", "private, no-store")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="quote-requests.csv"')
  export(@Req() req: Request, @Param("wid") w: string) {
    return owned(req, w, async (tx, actor) => {
      const { timezone } = await tx.workspace.findUniqueOrThrow({
        where: { id: w },
        select: { timezone: true },
      });
      const rows = await readSheet(tx, w, sheetLimit);
      await audit(tx, actor, w, "lead_export");
      return sheet(rows, (time) =>
        wall(Date.parse(time), timezone).slice(0, 16).replace("T", " "),
      );
    });
  }
  @Get("sources")
  @Returns(customerSources)
  @ApiQuery({
    name: "month",
    type: String,
    example: "2026-12",
    required: false,
  })
  @Header("Cache-Control", "private, no-store")
  sources(@Req() req: Request, @Param("wid") w: string, @Query() raw: unknown) {
    return owned(req, w, (tx) =>
      readSources(tx, w, parse(sourcesView, raw).month),
    );
  }
  @Get(":id/photo")
  @FileReply("image/jpeg", 200)
  @Header("Cache-Control", "private, no-store")
  async photo(
    @Req() req: Request,
    @Param("wid") w: string,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const row = await owned(req, w, (tx) =>
      tx.quote_photos.findFirst({
        where: { workspace_id: w, request: parse(z.uuid(), id) },
      }),
    );
    if (!row) throw new NotFoundException("Picture unavailable.");
    res.type("image/jpeg").send(Buffer.from(row.image));
  }
}
