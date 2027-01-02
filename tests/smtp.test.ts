import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "../apps/web/app/api/send-email/route";
import { deploymentChecks, required } from "../packages/providers/environment";
import { launchChecklist } from "../packages/providers/launch";
import { smtpSettings } from "../packages/providers/smtp";
const post = vi.hoisted(() => ({ send: vi.fn(), create: vi.fn() }));
vi.mock("nodemailer", () => ({ createTransport: post.create }));
const login = {
  SMTP_HOST: "smtp-pulse.com",
  SMTP_USER: "ana@acme.invalid",
  SMTP_PASS: "p#a$s<s",
  SMTP_FROM: "GrowthPilot <accounts@acme.invalid>",
};
const message = {
  to: "ana@customer.dk",
  subject: "Your receipt",
  html: "<p>Thanks</p>",
  text: "Thanks",
};
let mail: typeof import("../packages/providers/mail");
beforeEach(async () => {
  // The connection is kept, so each test loads its own copy.
  vi.resetModules();
  post.create.mockReturnValue({ sendMail: post.send });
  post.send.mockResolvedValue({ messageId: "<1@acme.invalid>" });
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("SMTP_URL", "");
  for (const [name, value] of Object.entries(login)) vi.stubEnv(name, value);
  mail = await import("../packages/providers/mail");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it("signs in encrypted on every port and keeps one connection", async () => {
  expect(smtpSettings(login)).toEqual({
    from: login.SMTP_FROM,
    server: {
      host: "smtp-pulse.com",
      port: 465,
      secure: true,
      requireTLS: false,
      auth: { user: login.SMTP_USER, pass: login.SMTP_PASS },
    },
  });
  for (const SMTP_PORT of ["587", "2525"])
    expect(smtpSettings({ ...login, SMTP_PORT })?.server).toMatchObject({
      secure: false,
      requireTLS: true,
    });
  for (const wrong of [
    { SMTP_PORT: "0" },
    { SMTP_PORT: "ssl" },
    { SMTP_PASS: " " },
    { SMTP_FROM: "" },
  ])
    expect(smtpSettings({ ...login, ...wrong })).toBeNull();
  // The older line keeps working and wins.
  const SMTP_URL = "smtps://user:secret@mail.acme.invalid:465",
    MAIL_FROM = "old@acme.invalid";
  expect(smtpSettings({ SMTP_URL, MAIL_FROM })).toEqual({
    from: MAIL_FROM,
    server: { url: SMTP_URL },
  });
  expect(smtpSettings({ ...login, SMTP_URL })?.server).toEqual({
    url: SMTP_URL,
  });
  expect(await mail.sendEmail(message)).toEqual({
    status: "sent",
    id: "<1@acme.invalid>",
    live: true,
  });
  await mail.sendMail("ana@customer.dk", "News from\r\nBcc: Harbor", "Hello");
  expect(post.create).toHaveBeenCalledTimes(1);
  expect(post.create.mock.calls[0]![0]).toMatchObject({
    port: 465,
    secure: true,
  });
  expect(post.send.mock.calls[0]![0]).toMatchObject({
    ...message,
    disableUrlAccess: true,
    disableFileAccess: true,
  });
  expect(post.send.mock.calls[1]![0].subject).toBe("News from Bcc: Harbor");
  expect(post.send.mock.calls[1]![0]).not.toHaveProperty("from");
  // In the name of a business, but always from the verified address.
  const unsubscribe = "https://app.acme.invalid/v1/email-choice/a/b/c";
  await mail.sendMail("ana@customer.dk", "Hi", "Hello", {
    from: 'Harbor "Wash"\r\nBcc: eve@x.dk via GrowthPilot',
    replyTo: "quotes@harbor.dk",
    unsubscribe,
  });
  expect(post.send.mock.calls[2]![0]).toMatchObject({
    from: {
      name: 'Harbor "Wash" Bcc: eve@x.dk via GrowthPilot',
      address: "accounts@acme.invalid",
    },
    replyTo: "quotes@harbor.dk",
    headers: {
      "List-Unsubscribe": "<" + unsubscribe + ">",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
});
it("refuses a message without an address, a subject or a body before it connects", async () => {
  for (const wrong of [
    { ...message, to: "" },
    { ...message, to: "ana@customer.dk, eve@customer.dk" },
    { ...message, to: "ana@customer.dk\r\nBcc: eve@customer.dk" },
    { ...message, subject: "  " },
    { ...message, subject: "Hi\r\nBcc: eve@customer.dk" },
    { to: message.to, subject: message.subject },
    { ...message, html: "", text: "" },
    { ...message, attachments: [{ path: "/etc/passwd" }] },
  ])
    await expect(mail.sendEmail(wrong as never)).rejects.toMatchObject({
      code: "invalid",
    });
  expect(post.create).not.toHaveBeenCalled();
  vi.stubEnv("SMTP_PASS", "");
  await expect(mail.sendEmail(message)).rejects.toMatchObject({
    code: "settings",
  });
});
it("names the cause of a failure without the address or the password", async () => {
  const cases = [
    [{ code: "EAUTH", responseCode: 535 }, "login", false],
    [{ code: "EENVELOPE", responseCode: 554 }, "refused", false],
    // SendPulse answers this above the hourly limit.
    [{ code: "EENVELOPE", responseCode: 451 }, "refused", true],
    [{ code: "ETLS", responseCode: 502 }, "unreachable", false, "nothing was"],
    [
      { code: "ESOCKET", message: "self-signed certificate" },
      "unreachable",
      false,
      "nothing was",
    ],
    // Here the server may have taken the email already.
    [{ code: "ETIMEDOUT" }, "unreachable", false, "may have arrived"],
  ] as const;
  for (const [details, code, retryable, says = ""] of cases) {
    post.send.mockRejectedValueOnce(
      Object.assign(Error(login.SMTP_PASS + message.to), details),
    );
    const error = await mail.sendEmail(message).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(mail.EmailError);
    expect(error).toMatchObject({ code, retryable });
    expect((error as Error).message).not.toMatch(/customer|p#a/);
    expect((error as Error).message).toContain(says);
  }
});
it("finds the mail server with the lookup of the system", async () => {
  await mail.sendEmail(message);
  const open = post.create.mock.calls[0]![0].getSocket as (
    options: object,
    done: (error: unknown, result: { connection?: Socket } | false) => void,
  ) => void;
  const dial = (port: number) =>
    new Promise<{ error: unknown; socket?: Socket }>((done) =>
      open({ host: "localhost", port }, (error, result) =>
        done({ error, socket: result ? result.connection : undefined }),
      ),
    );
  const server = createServer((s) => s.on("error", () => {}));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const { error, socket } = await dial(port);
  expect(error).toBeNull();
  expect(socket?.remotePort).toBe(port);
  // Nodemailer adds its own handlers. Ours may not answer a second time.
  expect(socket?.listenerCount("timeout")).toBe(0);
  socket?.destroy();
  await new Promise((done) => server.close(done));
  expect((await dial(port)).error).toMatchObject({
    code: "unreachable",
    retryable: true,
  });
});
it("sends real email from a developer's computer only after the switch", async () => {
  const inbox = vi.fn(async () => Response.json({ ID: "local-1" }));
  vi.stubGlobal("fetch", inbox);
  vi.stubEnv("APP_ENV", "local");
  const local = { status: "sent", id: "local-1", live: false };
  expect(await mail.sendEmail(message)).toEqual(local);
  vi.stubEnv("SMTP_LIVE", "true");
  for (const to of [
    "owner@growthpilot.test",
    "a@example.test",
    "a@example.com",
    "a@mail.example.org",
  ])
    expect(await mail.sendEmail({ ...message, to })).toEqual(local);
  expect(post.send).not.toHaveBeenCalled();
  for (const to of [message.to, "a@myexample.com", "a@contest.dk"])
    expect(await mail.sendEmail({ ...message, to })).toMatchObject({
      live: true,
    });
  expect(inbox).toHaveBeenCalledTimes(5);
});
it("names the missing mail settings before a server starts", () => {
  const missing = (env: Record<string, string>) =>
    required(env, "monitor")
      .map((f) => f.name)
      .filter((n) => /MAIL|SMTP/.test(n));
  expect(missing({})).toEqual(["SMTP_URL", "MAIL_FROM"]);
  expect(missing({ SMTP_HOST: "smtp-pulse.com", SMTP_PORT: "465" })).toEqual([
    "SMTP_USER",
    "SMTP_PASS",
    "SMTP_FROM",
  ]);
  expect(missing(login)).toEqual([]);
  expect(missing({ ...login, SMTP_FROM: "", MAIL_FROM: "a@b.dk" })).toEqual([]);
  expect(
    missing({ ...login, SMTP_HOST: "https://smtp-pulse.com", SMTP_PORT: "x" }),
  ).toEqual(["SMTP_HOST", "SMTP_PORT"]);
  const problems = (env: Record<string, string>) =>
    deploymentChecks({ APP_ENV: "production", DOMAIN: "a.dk", ...env }).map(
      (f) => f.name,
    );
  const users = "ana@acme.invalid, ben@acme.invalid";
  expect(problems({ ...login, EMAIL_API_USERS: users })).toEqual([]);
  for (const SMTP_FROM of ["ana@gmail.com", "Ana <ana@yahoo.co.uk>"])
    expect(
      problems({ ...login, SMTP_FROM, EMAIL_API_USERS: "sp_key_123" }),
    ).toEqual(["EMAIL_API_USERS", "SMTP_FROM"]);
  const email = (env: Record<string, string>) =>
    launchChecklist(env).find((r) => r.area === "Email")!.missing;
  expect(email({ ...login, SMTP_HOST: "smtp-pulse.com" })).toEqual([]);
  expect(email({ ...login, SMTP_HOST: "localhost" })).toEqual(["SMTP_HOST"]);
  expect(
    JSON.stringify([
      launchChecklist(login),
      required({ ...login, SMTP_PORT: "x" }, "api"),
      deploymentChecks(login),
    ]),
  ).not.toMatch(/p#a|ana@acme/);
});
it("passes the sender on to the API and returns its answer", async () => {
  const api = vi.fn<typeof fetch>(async () =>
    Response.json(
      { statusCode: 429, code: "rate_limited" },
      { status: 429, headers: { "Retry-After": "60", "Set-Cookie": "a=b" } },
    ),
  );
  vi.stubGlobal("fetch", api);
  vi.stubEnv("API_URL", "http://api:4000");
  const ask = () =>
    POST(
      new Request("https://app.acme.invalid/api/send-email", {
        method: "POST",
        headers: {
          Authorization: "Bearer token",
          "Idempotency-Key": "k".repeat(16),
          "X-Local-Peer": "127.0.0.1",
        },
        body: JSON.stringify(message),
      }),
    );
  const answer = await ask();
  const [url, sent] = api.mock.calls[0]!;
  expect(url).toBe("http://api:4000/v1/emails");
  expect(Object.fromEntries(sent!.headers as Headers)).toEqual({
    authorization: "Bearer token",
    "content-type": "application/json",
    "idempotency-key": "k".repeat(16),
  });
  expect(JSON.parse(sent!.body as string)).toEqual(message);
  expect(answer.status).toBe(429);
  expect(answer.headers.get("retry-after")).toBe("60");
  expect(answer.headers.has("set-cookie")).toBe(false);
  expect(await answer.json()).toMatchObject({ code: "rate_limited" });
  api.mockRejectedValueOnce(Error("down"));
  const down = await ask();
  expect(down.status).toBe(502);
  expect(await down.json()).toMatchObject({ retryable: false });
});
it("keeps the mail login away from the website", async () => {
  // The website gets its settings from these two lists only.
  const compose = readFileSync("compose.production.yaml", "utf8");
  const web = compose.slice(
    compose.indexOf("\n  web:"),
    compose.indexOf("\n  api:"),
  );
  expect(web).toContain("API_URL");
  expect(web).not.toMatch(/SMTP|MAIL_FROM|<<: \*(common|delivery)/);
  const start = readFileSync("infra/start.mjs", "utf8");
  expect(start.slice(start.lastIndexOf("launch("))).not.toMatch(
    /mailKeys|SMTP/,
  );
  const { stdout } = await promisify(execFile)(process.execPath, [
    "--input-type=module",
    "-e",
    `import { ESLint } from "eslint";
    const [r] = await new ESLint().lintText(
      'import { sendEmail } from "../../../packages/providers/mail"; sendEmail();',
      { filePath: "apps/web/app/any.tsx" });
    console.log(r.messages.map((m) => m.ruleId).join());`,
  ]);
  expect(stdout.trim()).toBe("no-restricted-imports");
}, 60000);
