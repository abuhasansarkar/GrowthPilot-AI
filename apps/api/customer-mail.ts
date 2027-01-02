import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Req,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import {
  choose,
  command,
  desk,
  letter,
  mostPeople,
  newsEmail,
  type Command,
} from "../../packages/contracts/customer-mail";
import {
  agree,
  dropNews,
  planNews,
  readDesk,
  readPeople,
} from "../../packages/db/customer-mail";
import { newsMode, sendEmail } from "../../packages/providers/mail";
import { Creates, JsonBody, Returns } from "./api-body";
import { throttle } from "./limits";
import { audit, owned, parse } from "./workspaces";
import type { Actor } from "./identity";
type Tx = Prisma.TransactionClient;
const stale = () =>
  new ConflictException("This email changed. Reload and try again.");
async function change(
  tx: Tx,
  workspace_id: string,
  actor: Actor,
  input: Command,
) {
  const now = new Date();
  if (input.action === "setup") {
    const row = await tx.news_setup.findUnique({ where: { workspace_id } });
    if ((row?.revision ?? 0) !== input.revision)
      throw new ConflictException("The sender changed. Reload and try again.");
    await tx.news_setup.upsert({
      where: { workspace_id },
      create: { workspace_id, ...input.setup },
      update: { ...input.setup, revision: { increment: 1 } },
    });
    return;
  }
  if (input.action === "agree" || input.action === "withdraw") {
    const person = (await readPeople(tx, workspace_id)).find(
      (p) => p.customer === input.customer,
    );
    if (!person)
      throw new NotFoundException("This customer has no email address.");
    if (input.action === "withdraw") {
      await tx.news_consents.updateMany({
        where: { workspace_id, customer: input.customer, withdrawn_at: null },
        data: { withdrawn_at: now },
      });
      return;
    }
    if (person.state === "blocked")
      throw new ConflictException(
        "This customer does not want contact. Change that in Sales CRM first.",
      );
    if (
      !(await agree(
        tx,
        workspace_id,
        { id: person.customer, email: person.email },
        input.how,
        now,
      ))
    )
      throw new ConflictException(
        "This person stopped your emails, so nobody can add them again.",
      );
    return;
  }
  const { id } = input,
    where = { workspace_id_id: { workspace_id, id } };
  const row = await tx.news_letters.findUnique({ where });
  if (input.action === "save") {
    if ((row?.revision ?? 0) !== input.revision) throw stale();
    if (row && row.state !== "draft") throw stale();
    if (!row) {
      if (
        (await tx.news_letters.count({
          where: { workspace_id, state: "draft" },
        })) >= 20
      )
        throw new ConflictException("Delete an old draft first.");
      await tx.news_letters.create({
        data: {
          id,
          workspace_id,
          actor: actor.id,
          content: input.letter,
        },
      });
      return;
    }
    await tx.news_letters.update({
      where,
      data: {
        actor: actor.id,
        content: input.letter,
        revision: { increment: 1 },
      },
    });
    return;
  }
  if (!row) throw new NotFoundException("This email is gone.");
  if (row.revision !== input.revision) throw stale();
  const to = (data: Prisma.news_lettersUpdateInput) =>
    tx.news_letters.update({
      where,
      data: { ...data, revision: { increment: 1 } },
    });
  if (input.action === "delete") {
    if (row.state !== "draft") throw stale();
    await tx.news_letters.delete({ where });
    return;
  }
  if (input.action === "cancel") {
    if (!["sending", "paused"].includes(row.state)) throw stale();
    await tx.news_sends.updateMany({
      where: { workspace_id, letter: id, state: "waiting" },
      data: { state: "skipped" },
    });
    await dropNews(tx, workspace_id, id);
    await to({ state: "cancelled", finished_at: now });
    return;
  }
  if (newsMode() === "off")
    throw new ConflictException("Sending is turned off on this server.");
  if (input.action === "resume") {
    if (row.state !== "paused") throw stale();
    await to({ state: "sending", issue: null, actor: actor.id });
    await planNews(tx, workspace_id, id);
    return;
  }
  if (input.action === "send") {
    if (row.state !== "draft") throw stale();
    if (!(await tx.news_setup.count({ where: { workspace_id } })))
      throw new ConflictException("Add the sender and the address first.");
    if (
      await tx.news_letters.count({
        where: { workspace_id, state: { in: ["sending", "paused"] } },
      })
    )
      throw new ConflictException(
        "Another email is still going out. Wait until it is finished.",
      );
    const { ready } = choose(
      await readPeople(tx, workspace_id),
      letter.parse(row.content).audience,
      now.getTime(),
    );
    if (ready.length !== input.people)
      throw new ConflictException(
        "The list changed. " +
          ready.length +
          (ready.length === 1 ? " person" : " people") +
          " would get it now. Check it again.",
      );
    if (ready.length > mostPeople)
      throw new BadRequestException(
        "One email goes to " + mostPeople + " people at most.",
      );
    await tx.news_sends.createMany({
      data: ready.map((p) => ({
        workspace_id,
        letter: id,
        customer: p.customer,
      })),
    });
    await to({ state: "sending", started_at: now, actor: actor.id });
    await planNews(tx, workspace_id, id);
  }
}
@Controller("v1/workspaces/:wid/customer-mail")
export class CustomerMail {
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
  async write(
    @Req() req: Request,
    @Param("wid") w: string,
    @Body() raw: unknown,
  ) {
    const input = parse(command, raw);
    if (input.action === "test") await this.test(req, w, input);
    return owned(req, w, async (tx, actor) => {
      if (input.action !== "test") await change(tx, w, actor, input);
      await audit(tx, actor, w, "news_" + input.action);
      return readDesk(tx, w);
    });
  }
  // One copy to the address of the owner. It has no stop link that could work.
  private async test(
    req: Request,
    w: string,
    input: { id: string; revision: number },
  ) {
    const copy = await owned(req, w, async (tx, actor) => {
      const row = await tx.news_letters.findUnique({
          where: { workspace_id_id: { workspace_id: w, id: input.id } },
        }),
        from = await tx.news_setup.findUnique({ where: { workspace_id: w } });
      if (!row) throw new NotFoundException("This email is gone.");
      if (row.revision !== input.revision) throw stale();
      if (!from)
        throw new ConflictException("Add the sender and the address first.");
      const { name, reply, address } = from;
      return {
        to: actor.email,
        from: { name, reply, address },
        mail: newsEmail(
          letter.parse(row.content),
          { name, reply, address },
          {
            name: actor.name ?? "",
            stop: process.env.APP_URL! + "/stop-emails",
          },
        ),
      };
    });
    await throttle("news-test:" + w, 5, 600);
    try {
      await sendEmail(
        { to: copy.to, ...copy.mail, subject: "Test: " + copy.mail.subject },
        { from: copy.from.name, replyTo: copy.from.reply },
      );
    } catch (e) {
      console.warn(
        JSON.stringify({
          event: "news_test",
          workspace: w,
          message: (e as Error).message.slice(0, 200),
        }),
      );
      throw new ServiceUnavailableException(
        "The test email did not go out. Try again in a few minutes.",
      );
    }
  }
}
