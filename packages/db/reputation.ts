import type { Prisma } from "@prisma/client";
import {
  days,
  firstMessage,
  freshFor,
  same,
  type Desk,
  type Person,
} from "../contracts/reputation";
import { current, type Book } from "../contracts/sales";
import { read } from "./sales-book";
type Tx = Prisma.TransactionClient;
type Ask = Prisma.review_asksGetPayload<object>;
const show = (a: Ask): Person["ask"] => ({
  id: a.id,
  revision: a.revision,
  state: a.state as "asked",
  asked: a.asked_at.toISOString(),
  reminded: a.reminded_at?.toISOString() ?? null,
});
// Everybody with a finished job, each person once. Nobody is left out for
// being unhappy. Only people who do not want contact are missing.
export async function readDesk(
  tx: Tx,
  workspace_id: string,
  now = Date.now(),
  known?: Pick<Book, "customers" | "sales">,
): Promise<Desk> {
  const { name: business } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { name: true },
  });
  const setup = await tx.review_setup.findUnique({ where: { workspace_id } });
  const since = new Date(now - freshFor);
  const requests = await tx.quote_requests.findMany({
    where: {
      workspace_id,
      state: "won",
      erased: false,
      closed_at: { gte: since },
    },
    orderBy: [{ closed_at: "desc" }, { id: "asc" }],
  });
  const asks = await tx.review_asks.findMany({ where: { workspace_id } });
  const book = known ?? (await read(tx, workspace_id, false));
  const people = new Map(book.customers.map((c) => [c.id, c]));
  const found: Person[] = [
    ...requests.map((r) => ({
      request: r.id,
      customer: r.customer,
      name: r.name,
      phone: r.phone,
      email: r.email,
      job: r.service,
      finished: r.closed_at!.toISOString(),
      ask: null,
    })),
    ...book.sales.flatMap((s) => {
      const step = current(s),
        c = people.get(s.customer);
      const at = step.day + "T12:00:00.000Z";
      return c &&
        ["Won", "Fulfilled"].includes(step.stage) &&
        at >= since.toISOString()
        ? [
            {
              request: null,
              customer: c.id,
              name: c.name,
              phone: c.phone,
              email: c.email,
              job: s.title,
              finished: at,
              ask: null,
            },
          ]
        : [];
    }),
  ].sort((a, b) => b.finished.localeCompare(a.finished));
  const blocked = book.customers.filter((c) => c.blocked || c.erased);
  const once: Person[] = [];
  for (const p of found) {
    if (!p.phone && !p.email) continue;
    if (
      blocked.some(
        (c) => c.id === p.customer || (!!c.email && c.email === p.email),
      )
    )
      continue;
    const known = once.find((o) => same(o, p));
    const ask = asks.find(
      (a) =>
        (!!a.request && a.request === p.request) ||
        (!!a.customer && a.customer === p.customer),
    );
    if (!known) once.push({ ...p, ask: ask ? show(ask) : null });
    else if (ask && !known.ask) known.ask = show(ask);
  }
  return {
    business,
    setup: {
      revision: setup?.revision ?? 0,
      link: setup?.link ?? null,
      message: setup?.message ?? firstMessage,
    },
    people: once,
    asked: asks.filter(
      (a) => a.state !== "refused" && +a.asked_at > now - 90 * days,
    ).length,
  };
}
// Tells the owner a few days after a job was won. The job may not be finished yet.
export const askAfter = 3 * days;
const job = (workspace_id: string, subject: string) => ({
  workspace_id,
  kind: "ask",
  subject,
});
export async function planAsk(
  tx: Tx,
  workspace_id: string,
  id: string,
  next_at: Date,
) {
  const key = job(workspace_id, id);
  await tx.automation_queue.upsert({
    where: { workspace_id_kind_subject: key },
    create: { ...key, next_at },
    update: { next_at, lease_token: null, lease_until: null },
  });
}
export const dropAsk = (tx: Tx, workspace_id: string, id: string) =>
  tx.automation_queue.deleteMany({ where: job(workspace_id, id) });
