import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { wall } from "../contracts/calendar";
import {
  audiences,
  choose,
  letter,
  type Audience,
  type Desk,
  type Person,
  type Way,
} from "../contracts/customer-mail";
import { current, type Book } from "../contracts/sales";
import { newsHourly, newsMode } from "../providers/mail";
import { read } from "./sales-book";
type Tx = Prisma.TransactionClient;
// The same address gives the same value in one workspace and another one elsewhere.
export const mailDigest = (workspace_id: string, email: string) =>
  createHash("sha256")
    .update(workspace_id + ":" + email.trim().toLowerCase())
    .digest("hex");
export async function readPeople(
  tx: Tx,
  workspace_id: string,
  known?: Pick<Book, "customers" | "sales">,
): Promise<Person[]> {
  const where = { workspace_id };
  const { customers, sales } = known ?? (await read(tx, workspace_id, false));
  const consents = new Map(
    (
      await tx.news_consents.findMany({
        where: { ...where, withdrawn_at: null },
      })
    ).map((c) => [c.customer, c]),
  );
  const stops = new Set(
    (await tx.news_stops.findMany({ where })).map((s) => s.digest),
  );
  const mails = new Map(
    (
      await tx.news_sends.groupBy({
        by: ["customer"],
        where: { ...where, state: "sent" },
        _max: { sent_at: true },
      })
    ).map((m) => [m.customer, m._max.sent_at]),
  );
  const jobs = new Map<string, string>();
  const job = (customer: string | null, day: string) => {
    if (customer && day > (jobs.get(customer) ?? "")) jobs.set(customer, day);
  };
  for (const s of sales)
    if (current(s).stage !== "Cancelled")
      for (const step of s.history)
        if (["Won", "Ordered", "Fulfilled"].includes(step.stage))
          job(s.customer, step.day);
  for (const r of await tx.quote_requests.findMany({
    where: { ...where, state: "won", customer: { not: null } },
    select: { customer: true, closed_at: true },
  }))
    job(r.customer, r.closed_at!.toISOString().slice(0, 10));
  return customers.flatMap((c): Person[] => {
    if (!c.email || c.erased) return [];
    const digest = mailDigest(workspace_id, c.email),
      yes = consents.get(c.id);
    const agreed = yes?.digest === digest;
    return [
      {
        customer: c.id,
        name: c.name,
        email: c.email,
        state: c.blocked
          ? "blocked"
          : stops.has(digest)
            ? "stopped"
            : agreed
              ? "agreed"
              : "none",
        how: agreed ? (yes.how as Way) : null,
        agreed: agreed ? yes.agreed_at.toISOString() : null,
        lastJob: jobs.get(c.id) ?? null,
        lastMail: mails.get(c.id)?.toISOString() ?? null,
      },
    ];
  });
}
export async function readDesk(
  tx: Tx,
  workspace_id: string,
  now = Date.now(),
): Promise<Desk> {
  const where = { workspace_id };
  const { name, timezone, service } = await tx.workspace.findUniqueOrThrow({
    where: { id: workspace_id },
    select: { name: true, timezone: true, service: true },
  });
  const saved = await tx.news_setup.findUnique({ where });
  const people = await readPeople(tx, workspace_id);
  const letters = await tx.news_letters.findMany({
    where,
    orderBy: { created_at: "desc" },
    take: 50,
  });
  const counts = await tx.news_sends.groupBy({
    by: ["letter", "state"],
    where: { ...where, letter: { in: letters.map((l) => l.id) } },
    _count: true,
  });
  const tally = (id: string, state: string) =>
    counts.find((c) => c.letter === id && c.state === state)?._count ?? 0;
  const size = (a: Audience) => {
    const { ready, resting } = choose(people, a, now);
    return { ready: ready.length, resting: resting.length };
  };
  return {
    business: name,
    service: service ?? "",
    month: Number(wall(now, timezone).slice(5, 7)) - 1,
    sending: newsMode(),
    hourly: newsHourly(),
    revision: saved?.revision ?? 0,
    setup: saved && {
      name: saved.name,
      reply: saved.reply,
      address: saved.address,
    },
    people,
    audiences: Object.fromEntries(
      (Object.keys(audiences) as Audience[]).map((a) => [a, size(a)]),
    ) as Desk["audiences"],
    letters: letters.map((l) => ({
      id: l.id,
      revision: l.revision,
      state: l.state as "draft",
      letter: letter.parse(l.content),
      issue: l.issue,
      created: l.created_at.toISOString(),
      started: l.started_at?.toISOString() ?? null,
      waiting: tally(l.id, "waiting"),
      sent: tally(l.id, "sent"),
      failed: tally(l.id, "failed"),
      skipped: tally(l.id, "skipped"),
    })),
  };
}
// Writes down that somebody agreed. A stop is final for this address.
export async function agree(
  tx: Tx,
  workspace_id: string,
  customer: { id: string; email: string },
  how: Way,
  agreed_at: Date,
) {
  const digest = mailDigest(workspace_id, customer.email);
  if (await tx.news_stops.count({ where: { workspace_id, digest } }))
    return false;
  const data = { digest, how, agreed_at, withdrawn_at: null };
  await tx.news_consents.upsert({
    where: {
      workspace_id_customer: { workspace_id, customer: customer.id },
    },
    create: { workspace_id, customer: customer.id, ...data },
    update: data,
  });
  return true;
}
// Pressing it again changes nothing and gives the same answer.
export async function stopNews(
  tx: Tx,
  workspace_id: string,
  id: string,
  stop_token: string,
) {
  const row = await tx.news_consents.findFirst({
    where: { workspace_id, id, stop_token },
  });
  if (!row) return false;
  await tx.news_stops.createMany({
    data: [{ workspace_id, digest: row.digest }],
    skipDuplicates: true,
  });
  return true;
}
const job = (workspace_id: string, subject: string) => ({
  workspace_id,
  kind: "news",
  subject,
});
export async function planNews(tx: Tx, workspace_id: string, id: string) {
  const key = job(workspace_id, id),
    next_at = new Date();
  await tx.automation_queue.upsert({
    where: { workspace_id_kind_subject: key },
    create: { ...key, next_at },
    update: { next_at, lease_token: null, lease_until: null },
  });
}
export const dropNews = (tx: Tx, workspace_id: string, id: string) =>
  tx.automation_queue.deleteMany({ where: job(workspace_id, id) });
