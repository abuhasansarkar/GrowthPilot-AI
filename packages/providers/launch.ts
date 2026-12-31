import { required, deploymentChecks } from "./environment";
import { senderName, separateSmtp } from "./smtp";
type Env = Record<string, string | undefined>;
export type Checklist = { area: string; missing: string[]; verify: string };
const placeholder =
  /change.?me|replace.?me|example\.(?:org|net|com|test)|localhost|\.test(?:$|[\s/>:])|your[-_]|<[^@>]*>/i;
const address = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;
function endpoint(value: string, schemes: string[]) {
  try {
    const u = new URL(value);
    return (
      schemes.includes(u.protocol) &&
      u.hostname.includes(".") &&
      !/^[\d.]+$/.test(u.hostname) &&
      !u.hostname.endsWith(".local")
    );
  } catch {
    return false;
  }
}
// Nothing in this report includes a supplied value or triggers an external request.
export function launchChecklist(
  env: Env,
  mode: "general" | "pilot" = "general",
): Checklist[] {
  const rows: Checklist[] = [];
  const value = (key: string) => env[key]?.trim() ?? "";
  const present = (key: string) =>
    !!value(key) && !placeholder.test(value(key));
  const add = (area: string, missing: string[], verify: string) =>
    rows.push({ area, missing: [...new Set(missing)], verify });
  const core = required(
    {
      ...env,
      APP_URL: "https://" + value("DOMAIN"),
      DATABASE_URL: "postgresql://compose",
      REDIS_URL: "redis://compose",
    },
    "api",
  ).map((f) => (f.name === "APP_URL" ? "DOMAIN" : f.name));
  const mail = /^(SMTP_|MAIL_FROM)/;
  const pictures = /^(S3_|MEDIA_STORE)/;
  const hosting = core.filter((k) => !mail.test(k) && !pictures.test(k));
  if (value("APP_ENV") !== "production") hosting.push("APP_ENV");
  if (!present("DOMAIN") || !endpoint("https://" + value("DOMAIN"), ["https:"]))
    hosting.push("DOMAIN");
  for (const name of ["POSTGRES_PASSWORD", "APP_PASSWORD", "REDIS_PASSWORD"])
    if (!present(name) || !/^[A-Za-z0-9]{24,}$/.test(value(name)))
      hosting.push(name);
  for (const key of [
    "DEMO_ENABLED",
    "INBOX_TEST_ENABLED",
    "CRM_TEST_SEND",
    "META_TEST_SEND",
    "WP_STAGING_WRITES",
    "WP_STAGING_PUBLISH",
  ])
    if (value(key) && value(key) !== "false") hosting.push(key);
  for (const key of [
    "INBOX_TEST_WORKSPACE",
    "INBOX_TEST_KEY",
    "CRM_LOCAL_WORKSPACE",
    "CRM_LOCAL_URL",
    "CRM_LOCAL_SIGNING_KEY",
  ])
    if (value(key)) hosting.push(key);
  if (
    mode === "pilot"
      ? value("SIGNUP_MODE") !== "invite"
      : !["open", "invite"].includes(value("SIGNUP_MODE"))
  )
    hosting.push("SIGNUP_MODE");
  if (
    (mode === "pilot" || value("SIGNUP_MODE") !== "open") &&
    (!present("SIGNUP_EMAILS") ||
      !value("SIGNUP_EMAILS")
        .split(",")
        .every((a) => address.test(a.trim())))
  )
    hosting.push("SIGNUP_EMAILS");
  add(
    "Hosting and access",
    hosting,
    "Check HTTPS, workspace isolation, backups and owner sign-in on staging.",
  );
  const email = core.filter((k) => mail.test(k)),
    sender = senderName(env);
  const from = value(sender).match(/<([^<>]+)>$/)?.[1] ?? value(sender);
  if (!present(sender) || !address.test(from)) email.push(sender);
  const [server, url] = separateSmtp(env)
    ? ["SMTP_HOST", "smtps://" + value("SMTP_HOST")]
    : ["SMTP_URL", value("SMTP_URL")];
  if (!present(server!) || !endpoint(url!, ["smtp:", "smtps:"]))
    email.push(server!);
  add(
    "Email",
    email,
    "Verify sender identity, test delivery, opt-out, bounce and complaint handling.",
  );
  const alerts =
    (present("ALERT_EMAIL") && address.test(value("ALERT_EMAIL"))) ||
    (present("ALERT_WEBHOOK_URL") &&
      endpoint(value("ALERT_WEBHOOK_URL"), ["https:"]));
  add(
    "Monitoring",
    alerts ? [] : ["ALERT_EMAIL or ALERT_WEBHOOK_URL"],
    "Confirm a test alert and external uptime monitoring.",
  );
  const storage = [
    "BACKUP_KEY",
    "OFFSITE_BUCKET",
    "OFFSITE_ACCESS_KEY",
    "OFFSITE_SECRET_KEY",
  ].filter((k) => !present(k));
  if (value("BACKUP_KEY").length < 32) storage.push("BACKUP_KEY");
  if (
    !present("OFFSITE_ENDPOINT") ||
    !endpoint(value("OFFSITE_ENDPOINT"), ["https:"])
  )
    storage.push("OFFSITE_ENDPOINT");
  add(
    "Offsite recovery",
    storage,
    "Restore an isolated backup and reconcile outstanding deliveries.",
  );
  add(
    "Pictures",
    core.filter((k) => pictures.test(k)),
    "Run media-check, upload a picture in Studio and open it in an approval.",
  );
  const legal = ["LEGAL_NAME", "LEGAL_ADDRESS", "SUPPORT_EMAIL"].filter(
    (k) => !present(k),
  );
  if (!address.test(value("SUPPORT_EMAIL"))) legal.push("SUPPORT_EMAIL");
  if (value("LEGAL_REVIEWED") !== "true") legal.push("LEGAL_REVIEWED");
  add(
    "Business and legal",
    legal,
    "Review published terms, privacy, consent and data retention with the owner.",
  );
  add(
    "Billing",
    [],
    "Confirm the billing provider, reconcile a test charge and refund, and verify access changes.",
  );
  add(
    "Supervised pilot",
    [],
    "Verify provider permissions, approved recipients, stop controls and rollback with the owner.",
  );
  for (const issue of deploymentChecks(env)) {
    if (!rows.some((row) => row.missing.includes(issue.name)))
      rows[0]!.missing.push(issue.name);
  }
  return rows;
}
