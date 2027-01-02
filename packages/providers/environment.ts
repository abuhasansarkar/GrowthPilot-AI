import { brokenConnections } from "./connections";
import { senderName, separateSmtp, validPort } from "./smtp";
import { endpoint, picturesInBucket, validBucket } from "./storage";
import { partners, serviceOf } from "../contracts/billing";
import { keyMode, priceOf, wrongMode } from "./stripe";
// Names what is missing before a server starts. It never prints a value.
type Env = Record<string, string | undefined>;
const placeholder = /change.?me|replace|example|your[-_]|<|>/i;
// These can hold such signs or words in a correct value.
const free = ["MAIL_FROM", "SMTP_FROM", "SMTP_PASS"];
const key = (value: string) =>
  value.split(",").every((k) => Buffer.from(k.trim(), "base64").length === 32);
export type Finding = { name: string; problem: string };
export function required(env: Env, service: "api" | "worker" | "monitor") {
  const found: Finding[] = [];
  const need = (
    name: string,
    valid: (v: string) => boolean,
    problem: string,
  ) => {
    const value = env[name]?.trim();
    if (!value) found.push({ name, problem: "is missing" });
    else if (placeholder.test(value) && !free.includes(name))
      found.push({ name, problem: "still has a placeholder" });
    else if (!valid(value)) found.push({ name, problem });
  };
  const origin = (v: string) =>
    URL.canParse(v) && v.startsWith("https://") && new URL(v).origin === v;
  need("APP_URL", origin, "must be an https address without a path");
  need("DATABASE_URL", (v) => v.startsWith("postgresql://"), "is not valid");
  need("REDIS_URL", (v) => /^rediss?:\/\//.test(v), "is not valid");
  if (separateSmtp(env)) {
    need(
      "SMTP_HOST",
      (v) => /^[a-z\d-]+(\.[a-z\d-]+)+$/i.test(v),
      "is no host",
    );
    if (env.SMTP_PORT?.trim())
      need("SMTP_PORT", (v) => validPort(Number(v)), "is no port number");
    for (const name of ["SMTP_USER", "SMTP_PASS"]) need(name, () => true, "");
  } else
    need("SMTP_URL", (v) => /^smtps?:\/\//.test(v), "must start with smtp");
  need(senderName(env), (v) => /@[^\s@]+\.[^\s@]+/.test(v), "needs an address");
  if (service === "monitor") return found;
  need("TOKEN_KEY", key, "must be a 32-byte key in base64");
  if (picturesInBucket(env)) {
    need(
      "S3_ENDPOINT",
      () => !!endpoint(env),
      "must be https://ACCOUNT_ID.r2.cloudflarestorage.com",
    );
    need("S3_BUCKET", validBucket, "is no bucket name");
    for (const name of ["S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"])
      need(name, (v) => !/\s/.test(v), "contains a space");
  } else if (env.MEDIA_STORE?.trim())
    need("MEDIA_STORE", (v) => v === "database", "must be database or r2");
  if (service === "api")
    need("SESSION_SECRET", (v) => v.length >= 32, "is too short");
  return found;
}
// Allowed to be empty, but the owner should know what that means.
export function advice(env: Env) {
  const found: Finding[] = [];
  const note = (bad: boolean, name: string, problem: string) => {
    if (bad) found.push({ name, problem });
  };
  note(
    !env.SUPPORT_EMAIL,
    "SUPPORT_EMAIL",
    "is empty, so Help shows no contact",
  );
  note(!env.LEGAL_NAME, "LEGAL_NAME", "is empty, so Terms name no company");
  note(
    env.LEGAL_REVIEWED !== "true",
    "LEGAL_REVIEWED",
    "is not true, so Terms and Privacy are marked as drafts",
  );
  note(
    !env.ALERT_EMAIL && !env.ALERT_WEBHOOK_URL,
    "ALERT_EMAIL",
    "is empty, so nobody hears about problems",
  );
  note(!env.BACKUP_KEY, "BACKUP_KEY", "is empty, so backups stay off");
  note(
    !env.OFFSITE_BUCKET,
    "OFFSITE_BUCKET",
    "is empty, so backups stay on this server only",
  );
  note(
    !picturesInBucket(env),
    "MEDIA_STORE",
    "is not r2, so uploaded pictures stay in the database",
  );
  note(
    env.LIVE_PUBLISH_ENABLED !== "true",
    "LIVE_PUBLISH_ENABLED",
    "is not true, so nothing is published",
  );
  note(
    env.FOLLOWUP_LIVE !== "true",
    "FOLLOWUP_LIVE",
    "is not true, so nobody gets follow-up emails",
  );
  note(
    env.SIGNUP_MODE !== "open" && !env.SIGNUP_EMAILS,
    "SIGNUP_EMAILS",
    "is empty, so nobody can create the first account",
  );
  return found;
}
// Compose supplies domain, DB and Redis URLs. Validate file-only settings before starting containers.
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function deploymentChecks(env: Env): Finding[] {
  const findings: Finding[] = [];
  const requireFix = (name: string, problem: string) =>
    findings.push({ name, problem });
  if (env.APP_ENV !== "production" && env.APP_ENV !== "staging")
    requireFix("APP_ENV", "must be production or staging");
  if (
    !env.DOMAIN ||
    env.DOMAIN.length > 253 ||
    !env.DOMAIN.includes(".") ||
    !env.DOMAIN.split(".").every((p) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(p),
    ) ||
    /^[\d.]+$/.test(env.DOMAIN)
  )
    requireFix("DOMAIN", "must contain a hostname only");
  for (const name of ["DEMO_ENABLED", "INBOX_TEST_ENABLED", "CRM_TEST_SEND"])
    if (env[name] && env[name] !== "false")
      requireFix(name, "must be disabled");
  for (const name of [
    "INBOX_TEST_KEY",
    "INBOX_TEST_WORKSPACE",
    "CRM_LOCAL_WORKSPACE",
    "CRM_LOCAL_SIGNING_KEY",
    "CRM_LOCAL_URL",
    "SANDBOX_WEBHOOK_SECRET",
  ])
    if (env[name]) requireFix(name, "belongs to local testing");
  for (const name of [
    "MONITOR_SECONDS",
    "BACKUP_MINUTES",
    "BACKUP_LOCAL_DAYS",
    "BACKUP_OFFSITE_DAYS",
  ]) {
    const v = env[name];
    if (v && (!/^[1-9]\d*$/.test(v) || Number(v) > 1000000))
      requireFix(name, "must be a positive interval within range");
  }
  findings.push(...brokenConnections(env));
  for (const name of ["FOLLOWUP_LIVE", "CRM_LIVE"])
    if (env[name] && !["true", "false"].includes(env[name]))
      requireFix(name, "must be true or false");
  if (env.CRM_LIVE === "true" && env.FOLLOWUP_LIVE !== "true")
    requireFix(
      "CRM_LIVE",
      "needs FOLLOWUP_LIVE, because its contacts come from there",
    );
  if (
    env.BILLING_PROVIDER?.trim() &&
    !(env.BILLING_PROVIDER.trim() in partners)
  )
    requireFix("BILLING_PROVIDER", "must be stripe or polar");
  if (env.BILLING_LIVE === "true" && serviceOf(env) === "polar") {
    if (env.APP_ENV === "production" && env.POLAR_SANDBOX === "true")
      requireFix("POLAR_SANDBOX", "is true, so nobody really pays");
  } else if (env.BILLING_LIVE === "true") {
    if (env.STRIPE_SECRET_KEY && !keyMode(env))
      requireFix("STRIPE_SECRET_KEY", "starts with sk_live_ or rk_live_");
    if (wrongMode(env))
      requireFix("STRIPE_SECRET_KEY", "is a test key, so nobody really pays");
    if (
      env.STRIPE_WEBHOOK_SECRET &&
      !env.STRIPE_WEBHOOK_SECRET.trim().startsWith("whsec_")
    )
      requireFix("STRIPE_WEBHOOK_SECRET", "starts with whsec_");
    for (const plan of ["solo", "agency"] as const)
      if (priceOf(plan, env) && !priceOf(plan, env).startsWith("price_"))
        requireFix(
          "STRIPE_PRICE_" + plan.toUpperCase(),
          "is the ID of a price and starts with price_",
        );
    if (priceOf("solo", env) && priceOf("solo", env) === priceOf("agency", env))
      requireFix("STRIPE_PRICE_AGENCY", "is the price of the other plan");
  }
  if (env.CHANNEL_TEST_WORKSPACE && !uuid.test(env.CHANNEL_TEST_WORKSPACE))
    requireFix("CHANNEL_TEST_WORKSPACE", "must be one workspace ID");
  if (
    env.EMAIL_API_USERS &&
    !env.EMAIL_API_USERS.split(",").every((a) =>
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.trim()),
    )
  )
    requireFix("EMAIL_API_USERS", "lists emails of accounts, not a key");
  // Such a sender is refused or replaced, and its mail lands in spam.
  if (
    /@(gmail|googlemail|yahoo|outlook|hotmail|live|icloud|proton(mail)?)\.[a-z.]+>?\s*$/i.test(
      env[senderName(env)] ?? "",
    )
  )
    requireFix(senderName(env), "needs an address of your own domain");
  if (env.OFFSITE_BUCKET) {
    for (const name of [
      "BACKUP_KEY",
      "OFFSITE_ACCESS_KEY",
      "OFFSITE_SECRET_KEY",
    ])
      if (!env[name]?.trim())
        requireFix(name, "is missing for offsite backups");
    // The app may delete pictures, so its login must not reach the backups.
    if (
      env.OFFSITE_BUCKET === env.S3_BUCKET &&
      env.S3_ENDPOINT?.startsWith(env.OFFSITE_ENDPOINT || "-")
    )
      requireFix("OFFSITE_BUCKET", "must not be the bucket of the pictures");
  }
  for (const name of ["ALERT_WEBHOOK_URL", "OFFSITE_ENDPOINT"]) {
    const v = env[name];
    if (
      v &&
      (!URL.canParse(v) ||
        new URL(v).protocol !== "https:" ||
        new URL(v).username ||
        new URL(v).password)
    )
      requireFix(name, "needs an HTTPS endpoint without embedded credentials");
  }
  if (
    env.SMTP_URL &&
    (!URL.canParse(env.SMTP_URL) ||
      !["smtp:", "smtps:"].includes(new URL(env.SMTP_URL).protocol) ||
      !new URL(env.SMTP_URL).hostname)
  )
    requireFix("SMTP_URL", "needs a mail server");
  return findings;
}
export function assertReady(service: "api" | "worker" | "monitor") {
  if (process.env.APP_ENV === "local") return;
  const found = required(process.env, service);
  if (found.length)
    throw Error(
      "Server settings are incomplete. " +
        found.map((f) => f.name + " " + f.problem).join(". "),
    );
}
