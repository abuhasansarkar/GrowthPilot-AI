type Env = Record<string, string | undefined>;
// SMTP_URL holds everything in one line and wins when it is set. The separate
// names need no encoding of special characters, so they are easier to fill in.
export const separateSmtp = (env: Env) =>
  !env.SMTP_URL?.trim() &&
  ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"].some((k) => env[k]?.trim());
// The name of the setting that holds the sender.
export const senderName = (env: Env) =>
  env.SMTP_FROM?.trim() || (separateSmtp(env) && !env.MAIL_FROM?.trim())
    ? "SMTP_FROM"
    : "MAIL_FROM";
export const smtpPort = (env: Env) => Number(env.SMTP_PORT?.trim() || 465);
export const validPort = (port: number) =>
  Number.isInteger(port) && port > 0 && port < 65536;
export function smtpSettings(env: Env) {
  const [url, host, user, pass, from] = [
    "SMTP_URL",
    "SMTP_HOST",
    "SMTP_USER",
    "SMTP_PASS",
    senderName(env),
  ].map((name) => env[name]?.trim());
  if (!from) return null;
  if (url) return { from, server: { url } };
  const port = smtpPort(env);
  if (!host || !user || !pass || !validPort(port)) return null;
  // Port 465 is encrypted from the start. Any other port has to switch to
  // encryption first, so the password never travels in the clear.
  const secure = port === 465;
  return {
    from,
    server: { host, port, secure, requireTLS: !secure, auth: { user, pass } },
  };
}
