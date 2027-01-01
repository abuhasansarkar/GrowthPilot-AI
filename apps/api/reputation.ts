import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import {
  command,
  desk,
  remindable,
  type Command,
} from "../../packages/contracts/reputation";
import { dropAsk, readDesk } from "../../packages/db/reputation";
import { Creates, JsonBody, Returns } from "./api-body";
import { audit, owned, parse } from "./workspaces";
type Tx = Prisma.TransactionClient;
async function change(tx: Tx, workspace_id: string, input: Command) {
  const stale = () =>
    new ConflictException("This list changed. Reload and try again.");
  if (input.action === "setup") {
    const { link, message } = input;
    const row = await tx.review_setup.findUnique({ where: { workspace_id } });
    if ((row?.revision ?? 0) !== input.revision) throw stale();
    await tx.review_setup.upsert({
      where: { workspace_id },
      create: { workspace_id, link, message },
      update: {
        link,
        message,
        revision: { increment: 1 },
        updated_at: new Date(),
      },
    });
    return;
  }
  const { people, setup } = await readDesk(tx, workspace_id);
  if (input.action === "ask") {
    const person = people.find(
      (p) => p.request === input.request && p.customer === input.customer,
    );
    if (!person) throw new NotFoundException("This person is not in the list.");
    if (person.ask) throw stale();
    if (!setup.link && !input.refused)
      throw new ConflictException("Add your Google review link first.");
    await tx.review_asks.create({
      data: {
        workspace_id,
        request: input.request,
        customer: input.customer,
        state: input.refused ? "refused" : "asked",
      },
    });
    if (input.request) await dropAsk(tx, workspace_id, input.request);
    return;
  }
  const row = await tx.review_asks.findFirst({
    where: { workspace_id, id: input.id },
  });
  if (!row) throw new NotFoundException("This person is not in the list.");
  if (row.revision !== input.revision) throw stale();
  const where = { workspace_id_id: { workspace_id, id: row.id } };
  if (input.action === "undo") {
    if (row.state === "reminded")
      await tx.review_asks.update({
        where,
        data: {
          state: "asked",
          reminded_at: null,
          revision: { increment: 1 },
        },
      });
    else await tx.review_asks.delete({ where });
    return;
  }
  const person = people.find((p) => p.ask?.id === row.id);
  if (!person || !remindable(person, Date.now()))
    throw new ConflictException(
      "One reminder is possible, a week after the first message.",
    );
  await tx.review_asks.update({
    where,
    data: {
      state: "reminded",
      reminded_at: new Date(),
      revision: { increment: 1 },
    },
  });
}
@Controller("v1/workspaces/:wid/reputation")
export class Reputation {
  @Get()
  @Returns(desk)
  @Header("Cache-Control", "private, no-store")
  read(@Req() req: Request, @Param("wid") w: string) {
    return owned(req, w, (tx) => readDesk(tx, w));
  }
  @Post()
  @Creates(desk)
  @JsonBody(command)
  @Header("Cache-Control", "private, no-store")
  write(@Req() req: Request, @Param("wid") w: string, @Body() raw: unknown) {
    return owned(req, w, async (tx, actor) => {
      const input = parse(command, raw);
      await change(tx, w, input);
      await audit(tx, actor, w, "ask_" + input.action);
      return readDesk(tx, w);
    });
  }
}
