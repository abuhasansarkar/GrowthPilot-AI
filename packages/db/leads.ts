import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { Prisma } from "@prisma/client";
import sharp from "sharp";
import {
  firstSetup,
  looksLikeSpam,
  median,
  reminders,
  setup,
  type Desk,
  type Lead,
  type Setup,
  type Source,
  type State,
  type submission,
} from "../contracts/leads";
import type { z } from "zod";
import { db } from ".";
import { asOwner } from "./delivery";
import { ingest } from "./insights";
type Tx = Prisma.TransactionClient;
type Sent = z.output<typeof submission>;
export class StaleForm extends Error {}
export class BadPicture extends Error {}
export const newKey = () => randomBytes(16).toString("base64url");
export const formOwner = async (key: string) =>
  (
    await db.$queryRaw<
      { w: string | null }[]
    >`SELECT quote_form_owner(${key})::text AS w`
  )[0]?.w ?? null;
// Says when the page was opened, so a program that answers at once stands out.
const seal = (secret: string, key: string, at: number) =>
  createHmac("sha256", secret)
    .update("quote-form:" + key + ":" + at)
    .digest("base64url");
export const openToken = (secret: string, key: string, now = Date.now()) =>
  now + "." + seal(secret, key, now);
export function opened(
  secret: string,
  key: string,
  token: string,
  now = Date.now(),
) {
  const [at = "", mark = ""] = token.split("."),
    expected = Buffer.from(seal(secret, key, Number(at))),
    given = Buffer.from(mark);
  if (
    !/^\d{13}$/.test(at) ||
    given.length !== expected.length ||
    !timingSafeEqual(given, expected) ||
    Number(at) > now + 60000 ||
    now - Number(at) > 86400000
  )
    throw new StaleForm();
  return (now - Number(at)) / 1000;
}
// Turned upright and written again, so the place where it was taken is gone.
export async function customerPhoto(base64: string) {
  const data = Buffer.from(base64, "base64");
  try {
    const input = sharp(data, {
      limitInputPixels: 16000000,
      failOn: "warning",
    });
    const meta = await input.metadata();
    if (
      !["jpeg", "png", "webp"].includes(meta.format ?? "") ||
      (meta.pages ?? 1) !== 1
    )
      throw Error("Unsupported image");
    return await input
      .rotate()
      .resize({
        width: 1400,
        height: 1400,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 76 })
      .toBuffer();
  } catch (cause) {
    throw new BadPicture("The picture could not be read.", { cause });
  }
}
const job = (workspace_id: string, subject: string) => ({
  workspace_id,
  kind: "lead",
  subject,
});
export async function remind(
  tx: Tx,
  workspace_id: string,
  subject: string,
  next_at: Date,
) {
  const key = job(workspace_id, subject);
  await tx.automation_queue.upsert({
    where: { workspace_id_kind_subject: key },
    create: { ...key, next_at },
    update: { next_at, lease_token: null, lease_until: null },
  });
}
// The lock screen and the email name the service and the place, never a person.
export const noticeTitle = (row: { service: string; area: string }) =>
  row.service + (row.area ? ", " + row.area : "");
export const tell = (
  tx: Tx,
  workspace_id: string,
  owner: string,
  kind: "lead" | "lead_waiting" | "ask",
  title: string,
) =>
  tx.$executeRaw`SELECT notify_members(${workspace_id}::uuid,ARRAY[${owner}],${kind},${title},NULL)`;
export async function submit(
  workspace_id: string,
  key: string,
  input: Sent,
  seconds: number,
  now = Date.now(),
) {
  const image = input.photo ? await customerPhoto(input.photo) : null;
  return asOwner(workspace_id, async (tx, owner) => {
    const form = await tx.quote_forms.findFirst({
      where: { workspace_id, key, active: true },
    });
    if (!form) return null;
    const { token, utm, photo, company_site, news, ...fields } = input;
    void token;
    const digest = createHash("sha256")
      .update(JSON.stringify({ ...fields, photo }))
      .digest("hex");
    // A second press or a repeated request is the same request.
    if (
      await tx.quote_requests.count({
        where: {
          workspace_id,
          digest,
          received_at: { gt: new Date(now - 86400000) },
        },
      })
    )
      return "duplicate";
    const allowed = setup.parse(form.setup);
    const spam = looksLikeSpam({ ...fields, company_site }, seconds);
    const link = utm
      ? await tx.tracking_links.findFirst({
          where: {
            workspace_id,
            code: utm.content,
            utm_source: utm.source,
            utm_medium: utm.medium,
            utm_campaign: utm.campaign,
          },
          select: { id: true },
        })
      : null;
    const row = await tx.quote_requests.create({
      data: {
        ...fields,
        workspace_id,
        digest,
        // Without an address there is nothing to agree to.
        news: news && !!fields.email,
        // A list that changed while the page was open still keeps the wish.
        service: fields.service,
        state: spam ? "spam" : "new",
        link_id: link?.id ?? null,
        received_at: new Date(now),
      },
    });
    if (image && allowed.photo)
      await tx.quote_photos.create({
        data: { workspace_id, request: row.id, image: new Uint8Array(image) },
      });
    if (spam) return "spam";
    // Insights counts it like every other form that was sent.
    await tx.event_keys.createMany({
      data: [{ workspace_id }],
      skipDuplicates: true,
    });
    await ingest(
      tx,
      workspace_id,
      {
        id: "quote-" + row.id,
        at: new Date(now).toISOString(),
        consent: !!link,
        type: "form_success",
      },
      false,
      now,
      link?.id,
    );
    await tell(tx, workspace_id, owner.id, "lead", noticeTitle(row));
    await remind(tx, workspace_id, row.id, new Date(now + reminders[0]!));
    return "received";
  });
}
const shown = {
  link: { select: { title: true, channel: true } },
  photo: { select: { request: true } },
} as const;
type Row = Prisma.quote_requestsGetPayload<{ include: typeof shown }>;
const show = (r: Row): Lead => ({
  id: r.id,
  revision: r.revision,
  state: r.state as State,
  name: r.name,
  email: r.email,
  phone: r.phone,
  service: r.service,
  area: r.area,
  message: r.message,
  heard: r.heard as Source | null,
  post: r.link,
  photo: !!r.photo,
  news: r.news,
  manual: r.manual,
  value: r.value === null ? null : Number(r.value),
  customer: r.customer,
  received: r.received_at.toISOString(),
  answered: r.answered_at?.toISOString() ?? null,
  erased: r.erased,
});
export async function readForm(tx: Tx, workspace_id: string, origin: string) {
  const row = await tx.quote_forms.findUnique({ where: { workspace_id } });
  const saved: Setup = row
    ? setup.parse(row.setup)
    : firstSetup(
        (
          await tx.workspace.findUniqueOrThrow({
            where: { id: workspace_id },
            select: { service: true },
          })
        ).service,
      );
  return {
    revision: row?.revision ?? 0,
    active: !!row?.active,
    setup: saved,
    url: row ? origin + "/quote/" + row.key : null,
    script: origin + "/quote-form.js",
  };
}
const size = 30;
// People write numbers in many ways, so a number is compared by its digits.
async function matches(
  tx: Tx,
  workspace_id: string,
  find: string,
): Promise<Prisma.quote_requestsWhereInput> {
  const contains = find.replace(/[\\%_]/g, "\\$&"),
    digits = find.replace(/\D/g, "");
  const called =
    digits.length >= 3 && /^[\d\s().+\-/]+$/.test(find)
      ? await tx.$queryRaw<{ id: string }[]>`
          SELECT id::text FROM quote_requests WHERE workspace_id=${workspace_id}::uuid
            AND regexp_replace(phone,'[^0-9]','','g') LIKE ${"%" + digits + "%"}
          ORDER BY received_at DESC LIMIT 1000`
      : [];
  return {
    OR: [
      ...(["name", "email", "service", "area", "message"] as const).map(
        (field) => ({
          [field]: { contains, mode: "insensitive" as const },
        }),
      ),
      { id: { in: called.map((r) => r.id) } },
    ],
  };
}
// Everything except spam, with the latest first.
export const readSheet = async (tx: Tx, workspace_id: string, take: number) =>
  (
    await tx.quote_requests.findMany({
      where: { workspace_id, state: { not: "spam" } },
      include: shown,
      orderBy: [{ received_at: "desc" }, { id: "desc" }],
      take,
    })
  ).map(show);
export async function readDesk(
  tx: Tx,
  workspace_id: string,
  origin: string,
  view: { state: State; cursor?: string; id?: string; find?: string },
  now = Date.now(),
): Promise<Desk> {
  const wanted = view.find ? await matches(tx, workspace_id, view.find) : {};
  const groups = await tx.quote_requests.groupBy({
    by: ["state"],
    where: { workspace_id, ...wanted },
    _count: true,
  });
  const counts = { new: 0, answered: 0, won: 0, lost: 0, spam: 0 };
  for (const g of groups) counts[g.state as State] = g._count;
  const times = await tx.quote_requests.findMany({
    where: {
      workspace_id,
      manual: false,
      answered_at: { not: null },
      received_at: { gt: new Date(now - 90 * 86400000) },
    },
    select: { received_at: true, answered_at: true },
    orderBy: { received_at: "desc" },
    take: 1000,
  });
  const rows = await tx.quote_requests.findMany({
    where: {
      workspace_id,
      ...(view.id ? { id: view.id } : { state: view.state, ...wanted }),
    },
    include: shown,
    // The one that waits longest comes first. Everything else starts with the latest.
    orderBy:
      view.state === "new" && !view.id
        ? [{ received_at: "asc" }, { id: "asc" }]
        : [{ received_at: "desc" }, { id: "desc" }],
    ...(view.cursor
      ? {
          cursor: { workspace_id_id: { workspace_id, id: view.cursor } },
          skip: 1,
        }
      : {}),
    take: size + 1,
  });
  return {
    state: view.state,
    form: await readForm(tx, workspace_id, origin),
    counts,
    typicalMinutes: median(
      times.map((t) =>
        Math.max(0, Math.round((+t.answered_at! - +t.received_at) / 60000)),
      ),
    ),
    items: rows.slice(0, size).map(show),
    nextCursor: rows.length > size ? rows[size - 1]!.id : null,
  };
}
export const stopReminder = (tx: Tx, workspace_id: string, id: string) =>
  tx.automation_queue.deleteMany({ where: job(workspace_id, id) });
// Runs once an hour next to the other cleaning.
export async function cleanRequests() {
  const [row] = await db.$queryRaw<
    { n: number }[]
  >`SELECT clean_quote_requests() AS n`;
  return row?.n ?? 0;
}
