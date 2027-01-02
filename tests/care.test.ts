import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { Agency } from "../apps/api/agency";
import { Billing } from "../apps/api/billing";
import { ClientReports, ReportsHub } from "../apps/api/client-reports";
import { redis } from "../apps/api/limits";
import { Reviews } from "../apps/api/reviews";
import { StopEmails } from "../apps/api/stop-emails";
import { processTask, type Task } from "../apps/worker/automation";
import { expo } from "../apps/worker/push";
import type { MailDesk } from "../packages/contracts/report-mail";
import { db } from "../packages/db";
import {
  EmailError,
  sendMail,
  type Envelope,
} from "../packages/providers/mail";
import type { EmailInput } from "../packages/contracts/email";
import { documented } from "./documented";
import {
  fixturePost,
  openReviews,
  publishedPosts,
  siteEvent,
  website,
} from "./helpers";
const fixture = vi.hoisted(() => ({ actor: "" }));
vi.mock("../apps/api/identity", () => ({
  origin: "http://127.0.0.1:3000",
  visitor: () => "care",
  principal: async () => ({
    id: fixture.actor,
    createdAt: new Date(),
    twoFactorEnabled: true,
    checkWrite: true,
  }),
}));
const admin = new Pool({
  connectionString: process.env.MIGRATION_DATABASE_URL,
});
const req = {} as Request,
  day = 86400000;
const people = ["owner", "client", "backup", "editor", "rival"] as const;
type Person = (typeof people)[number];
const user = Object.fromEntries(people.map((p) => [p, randomUUID()])) as Record<
    Person,
    string
  >,
  seat = {} as Record<Person, string>;
const wid = randomUUID(),
  foreign = randomUUID();
const agency = documented(new Agency()),
  queue = documented(new Reviews()),
  reports = documented(new ClientReports()),
  hub = documented(new ReportsHub()),
  stops = documented(new StopEmails()),
  billing = documented(new Billing());
const code = (e: { status?: number }) => e.status ?? e;
const as = <T>(who: Person, run: () => T) => {
  fixture.actor = user[who];
  return run();
};
let campaign: string, links: string[];
beforeAll(async () => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.MIGRATION_DATABASE_URL!).hostname).toBe(
    "127.0.0.1",
  );
  await admin.query(
    `INSERT INTO "user"(id,name,email,"emailVerified","twoFactorEnabled") SELECT id,'Demo',id||'@example.test',true,true FROM unnest($1::text[]) id`,
    [Object.values(user)],
  );
  for (const [payer, id] of [
    ["owner", wid],
    ["rival", foreign],
  ] as const) {
    const org = (
      await admin.query(
        "INSERT INTO organizations(payer) VALUES($1) RETURNING id",
        [user[payer]],
      )
    ).rows[0].id;
    await admin.query(
      "INSERT INTO workspaces(workspace_id,name,timezone,locale,updated_at,organization_id) VALUES($1,'Harbor Wash','UTC','en-US',now(),$2)",
      [id, org],
    );
  }
  for (const [who, id, role] of [
    ["owner", wid, "owner"],
    ["client", wid, "reviewer"],
    ["backup", wid, "reviewer"],
    ["editor", wid, "editor"],
    ["rival", foreign, "owner"],
  ] as const)
    seat[who] = (
      await admin.query(
        "INSERT INTO memberships(workspace_id,user_id,role) VALUES($1,$2,$3) RETURNING id",
        [id, user[who], role],
      )
    ).rows[0].id;
  campaign = (await website(admin, wid)).campaign;
  links = await publishedPosts(admin, wid, campaign);
});
afterAll(async () => {
  redis.disconnect();
  await admin.end();
  await db.$disconnect();
});
let revision = 1;
beforeEach(async () => {
  await admin.query("DELETE FROM notices WHERE workspace_id=$1", [wid]);
});
const sent = (days: number, action = "submitted") =>
  JSON.stringify([
    {
      id: randomUUID(),
      actor: user.owner,
      at: new Date(Date.now() - days * day).toISOString(),
      action,
      parent: null,
      text: "",
    },
  ]);
// A new version closes the open posts of the version before it.
async function open(days: number, titles = ["Gutters"]) {
  const list = await openReviews(
    admin,
    wid,
    campaign,
    seat.client,
    titles.map((title, i) => ({ ...fixturePost("Facebook", i), title })),
    ++revision,
  );
  await admin.query("UPDATE reviews SET history=$2 WHERE id=ANY($1)", [
    list,
    sent(days),
  ]);
  // The database names the person who replaced a version. Plain SQL has none.
  await admin.query(
    "UPDATE reviews SET history='[]' WHERE workspace_id=$1 AND state='superseded'",
    [wid],
  );
  await admin.query("DELETE FROM notices WHERE workspace_id=$1", [wid]);
  return list;
}
const row = async (id: string) =>
  (await admin.query("SELECT * FROM reviews WHERE id=$1", [id])).rows[0];
const notices = async () =>
  (
    await admin.query(
      "SELECT user_id,kind,title,review_id FROM notices WHERE workspace_id=$1 ORDER BY created_at,kind",
      [wid],
    )
  ).rows.map((n) => ({
    who: people.find((p) => user[p] === n.user_id),
    kind: n.kind,
    title: n.title,
    one: !!n.review_id,
  }));
async function work(
  kind: Task["kind"],
  subject: string,
  now = Date.now(),
  letters?: Parameters<typeof processTask>[4],
) {
  const token = randomUUID();
  const { rows } = await admin.query(
    "UPDATE automation_queue SET lease_token=$4,lease_until=now()+interval '1 minute' WHERE workspace_id=$1 AND kind=$2 AND subject=$3 RETURNING id",
    [wid, kind, subject, token],
  );
  if (!rows[0]) return null;
  await processTask(
    { id: rows[0].id, workspace: wid, kind, subject, token },
    sendMail,
    now,
    expo,
    letters,
  );
  return (
    await admin.query(
      "SELECT next_at FROM automation_queue WHERE workspace_id=$1 AND kind=$2 AND subject=$3",
      [wid, kind, subject],
    )
  ).rows[0]?.next_at as Date | undefined;
}
const rules = (part: object, who: Person = "owner") =>
  as(who, () =>
    agency.change(req, wid, {
      action: "waiting",
      rules: { remind: 2, backup: null, handover: 4, ...part },
    }),
  );
it("looks at open posts a day after the first one", async () => {
  await open(0);
  const { rows } = await admin.query(
    "SELECT next_at FROM automation_queue WHERE workspace_id=$1 AND kind='waiting'",
    [wid],
  );
  const wait = rows[0].next_at.getTime() - Date.now();
  expect(wait).toBeGreaterThan(day - 60000);
  expect(wait).toBeLessThan(day + 60000);
});
it("reminds the reviewer once, then tells the owner once", async () => {
  const [one] = await open(2);
  const next = await work("waiting", "reviews");
  expect(next!.getTime()).toBeGreaterThan(Date.now() + day - 60000);
  const reminder = {
    who: "client",
    kind: "review_waiting",
    title: "Gutters",
    one: true,
  };
  expect(await notices()).toEqual([reminder]);
  await work("waiting", "reviews");
  expect(await notices()).toHaveLength(1);
  await work("waiting", "reviews", Date.now() + 2 * day);
  await work("waiting", "reviews", Date.now() + 3 * day);
  expect(await notices()).toEqual([
    reminder,
    { who: "owner", kind: "review_stuck", title: "Gutters", one: true },
  ]);
  expect((await row(one!)).version).toBe(1);
  // Both answers keep their documented shape. The times of a reminder stay inside.
  const list = await as("owner", () => queue.read(req, wid)),
    copy = await as("owner", () => billing.export(req, wid));
  for (const rows of [list.rows, copy.reviews]) {
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r).not.toHaveProperty("reminded_at");
  }
});
it("puts several posts into one reminder", async () => {
  await open(5, ["Gutters", "Windows", "Driveway"]);
  await work("waiting", "reviews");
  expect(await notices()).toEqual([
    { who: "client", kind: "review_waiting", title: "3 posts", one: false },
  ]);
});
it("only the owner sets the rules, with people of this workspace", async () => {
  expect(await rules({}, "editor").catch(code)).toBe(403);
  expect(await rules({}, "client").catch(code)).toBe(403);
  expect(await rules({}, "rival").catch(code)).toBe(404);
  expect(await rules({ backup: seat.rival }).catch(code)).toBe(400);
  expect(await rules({ backup: seat.editor }).catch(code)).toBe(400);
  expect(await rules({ backup: seat.backup, handover: 2 }).catch(code)).toBe(
    400,
  );
  await rules({ backup: seat.backup });
  const view = await as("owner", () => agency.read(req, wid));
  expect(view.waiting).toEqual({
    remind: 2,
    backup: seat.backup,
    handover: 4,
  });
});
it("gives the post to the second approver, who can decide", async () => {
  const [id] = await open(4);
  const decide = (who: Person, version: number) =>
    as(who, () =>
      queue.act(req, wid, { id, version, action: "approve", text: "" }),
    );
  // The database hides the post from everybody who does not decide on it.
  expect(await decide("backup", 1).catch(code)).toBe(404);
  await work("waiting", "reviews");
  const moved = await row(id!);
  expect(moved).toMatchObject({ reviewer: seat.backup, version: 2 });
  expect(moved.history.at(-1)).toMatchObject({
    action: "handed_over",
    actor: user.owner,
  });
  expect(await notices()).toEqual(
    expect.arrayContaining([
      { who: "backup", kind: "review_handed", title: "Gutters", one: true },
      { who: "owner", kind: "review_moved", title: "Gutters", one: true },
    ]),
  );
  expect(await decide("client", 2).catch(code)).toBe(404);
  const portal = await as("backup", () => agency.portal(req, wid));
  expect(portal.items.find((i) => i.id === id)?.history.at(-1)?.action).toBe(
    "handed_over",
  );
  await decide("backup", 2);
  expect((await row(id!)).state).toBe("approved");
});
it("lets the owner give an open post away at any time", async () => {
  await rules({});
  const [id] = await open(0);
  const give = (who: Person, reviewer: string, version = 1) =>
    as(who, () => queue.assign(req, wid, { id, version, reviewer }));
  expect(await give("editor", seat.backup).catch(code)).toBe(403);
  expect(await give("client", seat.backup).catch(code)).toBe(403);
  expect(await give("rival", seat.backup).catch(code)).toBe(404);
  expect(await give("owner", seat.editor).catch(code)).toBe(400);
  expect(await give("owner", seat.rival).catch(code)).toBe(400);
  expect(await give("owner", seat.client).catch(code)).toBe(400);
  expect(await give("owner", seat.backup, 9).catch(code)).toBe(409);
  await give("owner", seat.backup);
  expect(await row(id!)).toMatchObject({ reviewer: seat.backup, version: 2 });
  expect(await give("owner", seat.client, 1).catch(code)).toBe(409);
  await admin.query("UPDATE reviews SET state='approved' WHERE id=$1", [id]);
  expect(await give("owner", seat.client, 2).catch(code)).toBe(409);
  // The function of the database refuses it too, whoever calls it.
  const direct = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.actor',${user.editor},true),set_config('app.workspace',${wid},true)`;
    return tx.$queryRaw<
      { ok: boolean }[]
    >`SELECT hand_over_review(${id}::uuid,${seat.client}::uuid) AS ok`;
  });
  expect(direct[0]!.ok).toBe(false);
});
it("ends when nothing is open", async () => {
  await admin.query(
    "UPDATE reviews SET state='approved' WHERE workspace_id=$1 AND state='in_review'",
    [wid],
  );
  expect(await work("waiting", "reviews")).toBeUndefined();
});

// The weekly report.
const plan = {
  revision: 0,
  active: true,
  weekday: 1,
  clock: "09:00",
  note: "Good week.",
  sales: false,
  people: ["Pat@Example.test", "lee@example.test"],
};
const save = (part: object = {}, who: Person = "owner") =>
  as(who, () =>
    reports.plan(req, wid, { action: "save", plan: { ...plan, ...part } }),
  ) as Promise<MailDesk>;
const desk = (who: Person = "owner") =>
  as(who, () => reports.weekly(req, wid)) as Promise<MailDesk>;
const force = () =>
  admin.query(
    "UPDATE client_report_plans SET next_at=now()-interval '1 minute',sent_at=NULL WHERE workspace_id=$1",
    [wid],
  );
const mails: { mail: EmailInput; stop?: string }[] = [];
const letters = async (mail: EmailInput, as: Envelope = {}) => {
  mails.push({ mail, stop: as.unsubscribe });
  return { status: "sent" as const, id: "1", live: false };
};
const linkOf = (text: string, page: string) =>
  Object.fromEntries(
    new URLSearchParams(text.match(new RegExp(page + "#(\\S+)"))![1]),
  );
it("keeps the weekly report with the owner", async () => {
  for (const who of ["editor", "client"] as const) {
    expect(await desk(who).catch(code)).toBe(403);
    expect(await save({}, who).catch(code)).toBe(403);
  }
  expect(await desk("rival").catch(code)).toBe(404);
  expect(await desk()).toMatchObject({
    plan: { revision: 0, active: false, people: [] },
    next: null,
  });
  expect(await save({ people: [] }).catch(code)).toBe(400);
  const saved = await save();
  expect(saved.plan).toMatchObject({
    revision: 1,
    active: true,
    people: ["lee@example.test", "pat@example.test"],
  });
  expect(new Date(saved.next!).getUTCDay()).toBe(1);
  expect(saved.next).toMatch(/T09:00/);
  expect(await save().catch(code)).toBe(409);
});
it("sends nothing for a week without any result", async () => {
  await admin.query(
    "UPDATE tracking_links SET published_at=now()-interval '20 days' WHERE workspace_id=$1",
    [wid],
  );
  await force();
  await work("client_report", "weekly", Date.now(), letters);
  expect(mails).toHaveLength(0);
  const now = await desk();
  expect(now.issue).toContain("nothing to report");
  expect(new Date(now.next!).getTime()).toBeGreaterThan(Date.now());
  expect((await notices())[0]).toMatchObject({
    who: "owner",
    kind: "automation",
  });
});
it("sends one email to each person, with an own link", async () => {
  await admin.query(
    "UPDATE tracking_links SET published_at=now()-interval '3 days' WHERE workspace_id=$1",
    [wid],
  );
  await siteEvent(admin, wid, "click", "v1", links[0]!, 50);
  await siteEvent(admin, wid, "form_success", "v1", links[0]!, 49);
  // Measured since the events came in, not since somebody typed them here.
  await admin.query(
    "UPDATE conversion_events SET received_at=occurred_at WHERE workspace_id=$1",
    [wid],
  );
  await force();
  const next = await work("client_report", "weekly", Date.now(), letters);
  expect(next!.getTime()).toBeGreaterThan(Date.now() + 3600000);
  expect(mails.map((m) => m.mail.to).sort()).toEqual([
    "lee@example.test",
    "pat@example.test",
  ]);
  const { text, subject } = mails[0]!.mail;
  expect(subject).toContain("Harbor Wash: marketing report");
  expect(text).toContain("Good week.");
  expect(text).toContain("Posts published: 2");
  expect(text).toContain("Requests: 1");
  const open = linkOf(text!, "/shared-report");
  const other = linkOf(mails[1]!.mail.text!, "/shared-report");
  expect(open.token).not.toBe(other.token);
  const shared = await hub.shared(req, open);
  expect(shared.content).toMatchObject({ title: "Weekly report" });
  // Members without the email hear about it in the app.
  expect((await notices()).map((n) => n.who + " " + n.kind).sort()).toEqual([
    "backup client_report",
    "client client_report",
  ]);
  const now = await desk();
  expect(now.issue).toBeNull();
  expect(now.history.every((p) => p.sent)).toBe(true);
  // The same task again sends nothing.
  await work("client_report", "weekly", Date.now(), letters);
  expect(mails).toHaveLength(2);
});
it("waits a day before the owner can send again", async () => {
  const { plan } = await desk();
  const now = () =>
    as("owner", () =>
      reports.plan(req, wid, { action: "now", revision: plan.revision }),
    );
  expect(await now().catch(code)).toBe(409);
  await admin.query(
    "UPDATE client_report_plans SET sent_at=now()-interval '25 hours' WHERE workspace_id=$1",
    [wid],
  );
  await now();
  mails.length = 0;
  await work("client_report", "weekly", Date.now(), letters);
  expect(mails).toHaveLength(2);
});
it("tries again when the server was busy, and names a bad address", async () => {
  await force();
  mails.length = 0;
  let busy = true;
  const shaky = async (mail: EmailInput, as?: Envelope) => {
    if (mail.to.startsWith("pat"))
      throw new EmailError("refused", "No such address");
    if (busy) throw new EmailError("unreachable", "Busy", true);
    return letters(mail, as);
  };
  const again = await work("client_report", "weekly", Date.now(), shaky);
  expect(again!.getTime()).toBeLessThan(Date.now() + 700000);
  expect((await desk()).issue).toContain("pat@example.test did not go out");
  busy = false;
  await work("client_report", "weekly", Date.now(), shaky);
  expect(mails.map((m) => m.mail.to)).toEqual(["lee@example.test"]);
  await hub.shared(req, linkOf(mails[0]!.mail.text!, "/shared-report"));
  // Links of emails that never arrived are off.
  const { rows } = await admin.query(
    "SELECT count(*)::int AS n FROM report_shares s JOIN client_reports r ON r.id=s.report WHERE s.workspace_id=$1 AND s.revoked_at IS NULL AND r.created_at=(SELECT max(created_at) FROM client_reports WHERE workspace_id=$1)",
    [wid],
  );
  expect(rows[0].n).toBe(1);
});
it("stops for one person, by the page or by the mail program", async () => {
  const page = linkOf(mails[0]!.mail.text!, "/stop-emails"),
    button = Object.fromEntries(new URL(mails[0]!.stop!).searchParams);
  expect(button).toEqual(page);
  for (const bad of [
    { ...page, token: "a".repeat(43) },
    { ...page, id: randomUUID() },
    { ...page, kind: "news" },
    {},
  ])
    expect(await stops.stop(req, bad, {}).catch(code)).toBe(404);
  expect(await stops.stop(req, page, {})).toEqual({ status: "stopped" });
  expect(await stops.stop(req, {}, button)).toEqual({ status: "stopped" });
  const now = await desk();
  expect(now.plan.people).toEqual(["pat@example.test"]);
  expect(
    now.history.find((p) => p.email === "lee@example.test")!.stopped,
  ).toBeTruthy();
  // The owner cannot put this person back on the list.
  const error = await save({ revision: now.plan.revision }).catch((e) => e);
  expect(error.status).toBe(409);
  expect(error.message).toContain("lee@example.test stopped");
  await force();
  mails.length = 0;
  await work("client_report", "weekly", Date.now(), letters);
  expect(mails.map((m) => m.mail.to)).toEqual(["pat@example.test"]);
});
it("never sends test data to a real address", async () => {
  const { plan: now } = await desk();
  await save({ revision: now.revision, people: ["pat@harbor-wash.com"] });
  vi.stubEnv("SMTP_LIVE", "true");
  await force();
  mails.length = 0;
  await work("client_report", "weekly", Date.now(), letters);
  vi.unstubAllEnvs();
  expect(mails).toHaveLength(0);
  expect((await desk()).issue).toContain("Test data");
});
it("pauses when the owner changes", async () => {
  await admin.query(
    "UPDATE client_report_plans SET actor=$2,next_at=now() WHERE workspace_id=$1",
    [wid, user.rival],
  );
  await work("client_report", "weekly", Date.now(), letters);
  expect(await desk()).toMatchObject({
    plan: { active: false },
    issue: "The owner changed. Turn it on again.",
  });
  expect(await work("client_report", "weekly")).toBeNull();
});
