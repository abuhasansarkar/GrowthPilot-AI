import { connect } from "node:net";
import { createTransport, type Transporter } from "nodemailer";
import type { Options } from "nodemailer/lib/smtp-transport";
import {
  emailInput,
  type EmailInput,
  type EmailReceipt,
} from "../contracts/email";
import { smtpSettings } from "./smtp";
// Server only. ESLint refuses this folder in the website and the phone client.
type Reason = "invalid" | "settings" | "login" | "refused" | "unreachable";
export class EmailError extends Error {
  override name = "EmailError";
  constructor(
    readonly code: Reason,
    message: string,
    // True only when the email was certainly not accepted.
    readonly retryable = false,
    cause?: unknown,
  ) {
    super(message, { cause });
  }
}
const wait = 10000;
// Nodemailer asks the DNS servers itself and fails when a single answer gets
// lost. The lookup of the system asks again, so the connection is opened here.
// Nodemailer still does the encryption and checks the certificate.
const open: Options["getSocket"] = ({ host, port, secure }, done) => {
  const socket = connect({
    host: host || "localhost",
    port: Number(port) || (secure ? 465 : 587),
    timeout: wait,
  });
  const failed = (cause?: unknown) => {
    socket.destroy();
    done(
      new EmailError(
        "unreachable",
        "The mail server could not be reached.",
        true,
        cause,
      ),
      false,
    );
  };
  socket.once("error", failed).once("timeout", failed);
  socket.once("connect", () => {
    socket.setTimeout(0).off("error", failed).off("timeout", failed);
    done(null, { connection: socket });
  });
};
let smtp: Transporter | undefined;
// Any provider with SMTP works. The connection settings are read once.
function transporter() {
  const settings = smtpSettings(process.env);
  if (!settings)
    throw new EmailError(
      "settings",
      "Configure SMTP_URL, or SMTP_HOST, SMTP_USER and SMTP_PASS, and a sender first",
    );
  return (smtp ??= createTransport(
    {
      ...settings.server,
      getSocket: open,
      connectionTimeout: wait,
      greetingTimeout: wait,
      socketTimeout: 2 * wait,
    },
    // A bare address has no name to show in the inbox.
    {
      from: settings.from.includes("<")
        ? settings.from
        : { name: "GrowthPilot", address: settings.from },
    },
  ));
}
function explain(error: unknown) {
  if (error instanceof EmailError) return error;
  const e = error as { code?: string; responseCode?: number; message?: string };
  if (e.code === "EAUTH")
    return new EmailError(
      "login",
      "The mail server refused the login. Check the SMTP user and password.",
      false,
      error,
    );
  // A certificate of another server, or no encryption at all.
  if (e.code === "ETLS" || /certificate|altnames/i.test(e.message ?? ""))
    return new EmailError(
      "unreachable",
      "The mail server offers no safe connection, so nothing was sent.",
      false,
      error,
    );
  if (e.responseCode)
    return new EmailError(
      "refused",
      "The mail server refused this email with code " + e.responseCode + ".",
      e.responseCode < 500,
      error,
    );
  return new EmailError(
    "unreachable",
    "The connection to the mail server broke. The email may have arrived.",
    false,
    error,
  );
}
async function toServer(message: EmailInput) {
  const transport = transporter();
  try {
    const { messageId } = await transport.sendMail({
      ...message,
      disableUrlAccess: true,
      disableFileAccess: true,
    });
    return { status: "sent", id: messageId, live: true } as const;
  } catch (error) {
    throw explain(error);
  }
}
// Local development uses the Mailpit inbox instead.
async function toInbox({ to, subject, html, text }: EmailInput) {
  const response = await fetch("http://127.0.0.1:58025/api/v1/send", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      From: { Name: "GrowthPilot", Email: "accounts@growthpilot.test" },
      To: [{ Email: to }],
      Subject: subject,
      HTML: html,
      Text: text,
    }),
  });
  if (!response.ok) throw Error("Local inbox unavailable");
  const { ID } = (await response.json()) as { ID: string };
  return { status: "sent", id: ID, live: false } as const;
}
// Nobody owns these addresses, so they would only return as undeliverable.
const reserved =
  /[@.](?:test|example|invalid|localhost|example\.(?:com|net|org))$/i;
export const staysLocal = (to: string) =>
  process.env.APP_ENV === "local" &&
  (process.env.SMTP_LIVE !== "true" || reserved.test(to));
export async function sendEmail(input: EmailInput): Promise<EmailReceipt> {
  const message = emailInput.safeParse(input);
  if (!message.success)
    throw new EmailError(
      "invalid",
      "An email needs one address, a subject in one line, and html or text",
    );
  return staysLocal(message.data.to)
    ? toInbox(message.data)
    : toServer(message.data);
}
// Plain text from our own code. A business name in the subject can hold a break.
export async function sendMail(to: string, subject: string, text: string) {
  const line = subject.replace(/[\s\p{Cc}]+/gu, " ").trim();
  await sendEmail({ to, subject: [...line].slice(0, 200).join(""), text });
}
