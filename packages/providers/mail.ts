import { createTransport, type Transporter } from "nodemailer";
let smtp: Transporter | undefined;
// Any provider with SMTP works. Local development uses the Mailpit inbox instead.
async function send(to: string, subject: string, text: string) {
  if (!process.env.SMTP_URL || !process.env.MAIL_FROM)
    throw Error("Configure SMTP_URL and MAIL_FROM first");
  smtp ??= createTransport(process.env.SMTP_URL, {
    from: process.env.MAIL_FROM,
  });
  await smtp.sendMail({ to, subject, text, disableUrlAccess: true });
}
export async function sendMail(to: string, subject: string, text: string) {
  if (process.env.APP_ENV !== "local") return send(to, subject, text);
  const response = await fetch("http://127.0.0.1:58025/api/v1/send", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      From: { Name: "GrowthPilot", Email: "accounts@growthpilot.test" },
      To: [{ Email: to }],
      Subject: subject,
      Text: text,
    }),
  });
  if (!response.ok) throw Error("Local inbox unavailable");
}
