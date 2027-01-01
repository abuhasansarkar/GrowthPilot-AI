import { isDeepStrictEqual } from "node:util";
import {
  Controller,
  Query,
  Get,
  Post,
  Req,
  Param,
  Body,
  Header,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { scope } from "../../packages/contracts/outcomes";
import { ApiCreatedResponse, ApiOkResponse, ApiQuery } from "@nestjs/swagger";
import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { createHmac, timingSafeEqual } from "node:crypto";
import { principal } from "./identity";
import { scoped, member, parse, audit } from "./workspaces";
import { inputSchema, JsonBody } from "./api-body";
import { read } from "../../packages/db/sales-book";
import { wake } from "../../packages/db/journeys";
import { withdraw } from "../../packages/db/followups";
import { wall } from "../../packages/contracts/calendar";
import {
  book,
  monthly,
  command,
  batch,
  current,
  checkEntries,
  totals,
  moveError,
  type Book,
  type Entry,
  type Command,
} from "../../packages/contracts/sales";

type Tx = Prisma.TransactionClient;
const signed = z.strictObject({
  rows: batch,
  expires: z.int(),
  signature: z.string(),
  added: z.int(),
});
const receipt = z.strictObject({ id: z.string(), added: z.int() });
function sign(w: string, actor: string, rows: Entry[], expires: number) {
  return createHmac("sha256", process.env.SESSION_SECRET!)
    .update(JSON.stringify(["sales-import-v1", w, actor, rows, expires]))
    .digest("hex");
}

async function today(tx: Tx, id: string) {
  const w = await tx.workspace.findUniqueOrThrow({
    where: { id },
    select: { timezone: true },
  });
  return wall(Date.now(), w.timezone).slice(0, 10);
}
function additions(data: Book, rows: Entry[], now: string) {
  const known = new Map(data.entries.map((r) => [r.ref, r])),
    added: Entry[] = [];
  for (const item of rows) {
    const old = known.get(item.ref);
    if (old) {
      if (!isDeepStrictEqual(old, item))
        throw new ConflictException(
          "Payment or refund reference already used with different details.",
        );
      continue;
    }
    known.set(item.ref, item);
    added.push(item);
  }
  for (const ref of new Set(added.map((e) => e.sale))) {
    const s = data.sales.find((v) => v.ref === ref);
    if (!s) throw new NotFoundException("Unknown sale reference.");
    if (
      current(s).stage === "Cancelled" ||
      (current(s).stage === "Returned" &&
        added.some((r) => r.sale === ref && r.kind === "payment"))
    )
      throw new ConflictException("This sale is closed.");
    const error = checkEntries(
      s,
      [...known.values()].filter((e) => e.sale === ref),
      now,
    );
    if (error) throw new ConflictException(error);
  }
  return added;
}
async function save(
  tx: Tx,
  workspace_id: string,
  actor: string,
  input: Command,
) {
  const now = await today(tx, workspace_id);
  const data = await read(tx, workspace_id);
  const conflict = new ConflictException(
    "Record changed. Refresh Sales CRM and check the latest version.",
  );
  if (input.action === "record" || input.action === "import") {
    if (
      input.action === "import" &&
      (input.expires <= Date.now() ||
        !timingSafeEqual(
          Buffer.from(input.signature),
          Buffer.from(sign(workspace_id, actor, input.rows, input.expires)),
        ))
    )
      throw new ConflictException(
        "Import preview invalid or expired. Review the file again.",
      );
    const rows =
      input.action === "record"
        ? [
            {
              ref: input.ref,
              sale: input.sale,
              kind: input.kind,
              currency: input.currency,
              day: input.day,
              amount: input.amount,
            },
          ]
        : input.rows;
    const added = additions(data, rows, now);
    if (added.length)
      await tx.sales_entries.createMany({
        data: added.map((e) => ({ ...e, workspace_id })),
      });
    return { added: added.length, id: rows[0]!.sale };
  }
  if (input.action === "open") {
    const c = data.customers.find((v) => v.id === input.customer && !v.erased);
    if (!c) throw new NotFoundException("Account unavailable.");
    if (input.day > now)
      throw new BadRequestException("Use today or an earlier opening date.");
    if (input.campaign && !data.campaigns.some((v) => v.id === input.campaign))
      throw new BadRequestException("Choose a campaign in this workspace.");
    const { title, ref, value, customer, campaign } = input;
    const existing = data.sales.find((s) => s.ref === ref);
    if (existing) {
      if (
        existing.title === title &&
        existing.value === value &&
        existing.customer === customer &&
        existing.campaign === campaign &&
        existing.history[0]!.day === input.day
      )
        return { id: existing.id, added: 0 };
      throw new ConflictException("Sale reference already used.");
    }
    const s = await tx.sales_deals.create({
      data: {
        workspace_id,
        title,
        ref,
        value,
        customer,
        campaign,
        history: [
          {
            stage: c.segment === "B2B" ? "New" : "Pending",
            day: input.day,
            reason: null,
          },
        ],
      },
    });
    return { id: s.id, added: 1 };
  }
  if (input.action === "advance") {
    const s = data.sales.find((v) => v.id === input.id);
    if (!s || s.revision !== input.revision) throw conflict;
    const { stage, day, reason } = input;
    const entries = data.entries.filter((e) => e.sale === s.ref);
    const error = moveError(s, input, now, totals(entries).net);
    if (error) throw new ConflictException(error);
    if (entries.some((e) => e.day > day))
      throw new ConflictException(
        "This stage must be on or after the most recent transaction.",
      );
    await tx.sales_deals.update({
      where: { id: s.id, workspace_id, revision: input.revision },
      data: {
        history: [...s.history, { stage, day, reason }],
        revision: { increment: 1 },
      },
    });
    return { id: s.id, added: 1 };
  }
  const { id } = input;
  const previous = data.customers.find((v) => v.id === id);
  if (
    input.action !== "create" &&
    (!previous || previous.erased || previous.revision !== input.revision)
  )
    throw conflict;
  if (input.action === "erase") {
    await tx.sales_customers.update({
      where: { workspace_id, id },
      data: {
        name: "Removed profile",
        decision: "",
        email: null,
        phone: null,
        due: null,
        blocked: true,
        erased: true,
        revision: { increment: 1 },
      },
    });
    await tx.sales_deals.updateMany({
      where: { workspace_id, customer: id },
      data: { title: "Archived sale", revision: { increment: 1 } },
    });
    return { id, added: 1 };
  }
  const segment = input.action === "create" ? input.segment : previous!.segment;
  const { name, email, decision } = input;
  if (segment === "B2B" ? !decision : !!decision)
    throw new BadRequestException(
      "Decision makers are required for business accounts only.",
    );
  if (previous && input.action === "create") throw conflict;
  if (previous?.email && email !== previous.email)
    throw new ConflictException("Linked addresses cannot be reassigned.");
  if (
    email &&
    data.customers.some(
      (c) => c.id !== id && c.email === email && c.segment === segment,
    )
  )
    throw new ConflictException(
      "This email already belongs to another profile in this market.",
    );
  const contact = email
    ? await tx.followup_contacts.findFirst({ where: { workspace_id, email } })
    : null;
  const blocked = !!(
    input.blocked ||
    contact?.withdrawn_at ||
    previous?.blocked ||
    (email && data.customers.some((c) => c.email === email && c.blocked))
  );
  if (blocked && email) {
    if (contact) await withdraw(tx, contact);
    await tx.sales_customers.updateMany({
      where: { workspace_id, email, blocked: false, id: { not: id } },
      data: { blocked: true, due: null, revision: { increment: 1 } },
    });
  }
  const fields = {
    name,
    email,
    // Older phone apps send no number. Theirs stays as it is.
    ...(input.phone === undefined ? {} : { phone: input.phone }),
    decision,
    due: blocked ? null : input.due,
    blocked,
  };
  if (input.action === "create") {
    const result = await tx.sales_customers.createMany({
      data: [{ ...fields, workspace_id, id, segment }],
      skipDuplicates: true,
    });
    if (!result.count) throw conflict;
  } else
    await tx.sales_customers.update({
      where: { workspace_id, id },
      data: { ...fields, revision: { increment: 1 } },
    });
  return { id, added: 1 };
}

@Controller("v1/workspaces/:wid/sales")
export class Sales {
  @Get("monthly")
  @Header("Cache-Control", "private, no-store")
  @ApiQuery({ name: "month", example: "2026-01" })
  @ApiQuery({ name: "segment", enum: ["B2B", "B2C"] })
  @ApiOkResponse({ schema: inputSchema(monthly) })
  async monthly(
    @Req() req: Request,
    @Param("wid") id: string,
    @Query() query: unknown,
  ) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      const { month, segment } = parse(scope, query);
      const [row] = await tx.$queryRaw<
        {
          sales: bigint;
          refunds: bigint;
          customers: bigint;
          activity: boolean;
        }[]
      >`
 WITH receipts AS (
 SELECT d.customer,e.amount,e.kind,left(e.day,7) AS period
 FROM sales_entries e JOIN sales_deals d ON d.workspace_id=e.workspace_id AND d.ref=e.sale
 JOIN sales_customers c ON c.workspace_id=d.workspace_id AND c.id=d.customer
 WHERE e.workspace_id=${id}::uuid AND c.segment=${segment} AND e.currency='USD'
 ),
 first_payment AS (SELECT customer,min(period) AS first_month FROM receipts WHERE kind='payment' GROUP BY customer)
 SELECT COALESCE(sum(amount) FILTER (WHERE kind='payment'),0)::bigint AS sales,
 COALESCE(sum(amount) FILTER (WHERE kind='refund'),0)::bigint AS refunds,
 (SELECT count(*) FROM first_payment WHERE first_month=${month}) AS customers,
 count(*)>0 AS activity FROM receipts WHERE period=${month}`;
      return monthly.parse({
        sales: Number(row!.sales),
        refunds: Number(row!.refunds),
        customers: Number(row!.customers),
        activity: row!.activity,
      });
    });
  }
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOkResponse({ schema: inputSchema(book) })
  async get(@Req() req: Request, @Param("wid") id: string) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      return read(tx, id);
    });
  }
  @Post("preview")
  @Header("Cache-Control", "private, no-store")
  @JsonBody(batch)
  @ApiCreatedResponse({ schema: inputSchema(signed) })
  async preview(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      const rows = parse(batch, raw);
      const added = additions(await read(tx, id), rows, await today(tx, id));
      const expires = Date.now() + 300000;
      return {
        rows,
        expires,
        signature: sign(id, actor.id, rows, expires),
        added: added.length,
      };
    });
  }
  @Post()
  @Header("Cache-Control", "private, no-store")
  @JsonBody(command)
  @ApiCreatedResponse({ schema: inputSchema(receipt) })
  async post(
    @Req() req: Request,
    @Param("wid") id: string,
    @Body() raw: unknown,
  ) {
    const actor = await principal(req);
    return scoped(actor, id, async (tx) => {
      if ((await member(tx, actor, id)).role !== "owner")
        throw new ForbiddenException();
      const input = parse(command, raw);
      const result = await save(tx, id, actor.id, input);
      if (result.added) await wake(tx, id);
      if (result.added) await audit(tx, actor, id, "sales_" + input.action);
      return result;
    });
  }
}
