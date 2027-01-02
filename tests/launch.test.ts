import { it, expect } from "vitest";
import { randomBytes } from "node:crypto";
import { deploymentChecks } from "../packages/providers/environment";
it("blocks local demo flags, misconfigured alerts and unsafe retention settings in a release file", () => {
  const clean = {
    APP_ENV: "production",
    DOMAIN: "app.acme.invalid",
    SMTP_URL: "smtps://mail.acme.invalid",
  };
  expect(deploymentChecks(clean)).toEqual([]);
  const live = (env: object) =>
    deploymentChecks({ ...clean, ...env }).map((f) => f.name);
  expect(live({ FOLLOWUP_LIVE: "true", CRM_LIVE: "true" })).toEqual([]);
  expect(live({ CRM_LIVE: "true" })).toEqual(["CRM_LIVE"]);
  expect(live({ FOLLOWUP_LIVE: "yes" })).toEqual(["FOLLOWUP_LIVE"]);
  const found = deploymentChecks({
    ...clean,
    APP_ENV: "local",
    DOMAIN: "host.invalid/path",
    CRM_TEST_SEND: "true",
    INBOX_TEST_KEY: "private-value",
    MONITOR_SECONDS: "NaN",
    BACKUP_OFFSITE_DAYS: "0",
    OFFSITE_BUCKET: "archive",
    ALERT_WEBHOOK_URL: "http://name:secret@host.invalid",
    SMTP_URL: "smtp://",
  });
  expect(found.map((f) => f.name)).toEqual(
    expect.arrayContaining([
      "APP_ENV",
      "DOMAIN",
      "CRM_TEST_SEND",
      "INBOX_TEST_KEY",
      "MONITOR_SECONDS",
      "BACKUP_OFFSITE_DAYS",
      "BACKUP_KEY",
      "OFFSITE_ACCESS_KEY",
      "OFFSITE_SECRET_KEY",
      "ALERT_WEBHOOK_URL",
      "SMTP_URL",
    ]),
  );
  expect(JSON.stringify(found)).not.toMatch(/private-value|secret@/);
});
import { launchChecklist } from "../packages/providers/launch";
it("checks private pilot invitations separately without revealing addresses", () => {
  const env = { SIGNUP_MODE: "open", SIGNUP_EMAILS: "review@brand.invalid" };
  const missing = (mode: string, emails: string) =>
    launchChecklist(
      { SIGNUP_MODE: mode, SIGNUP_EMAILS: emails },
      "pilot",
    ).flatMap((r) => r.missing);
  expect(launchChecklist(env).flatMap((r) => r.missing)).not.toContain(
    "SIGNUP_MODE",
  );
  expect(missing("open", env.SIGNUP_EMAILS)).toContain("SIGNUP_MODE");
  for (const email of [
    "",
    "bad",
    "a@example.test",
    "one@brand.invalid,",
    "name@brand.invalid,broken",
  ])
    expect(missing("invite", email)).toContain("SIGNUP_EMAILS");
  expect(missing("invite", env.SIGNUP_EMAILS)).not.toContain("SIGNUP_MODE");
  expect(missing("invite", env.SIGNUP_EMAILS)).not.toContain("SIGNUP_EMAILS");
  expect(JSON.stringify(launchChecklist(env, "pilot"))).not.toContain(
    env.SIGNUP_EMAILS,
  );
});
it("keeps a redacted pilot checklist without treating local demo or SMTP values as evidence", () => {
  const local = launchChecklist({
    APP_ENV: "local",
    DOMAIN: "127.0.0.1",
    CRM_TEST_SEND: "true",
    CRM_LOCAL_SIGNING_KEY: "secret-value",
    DEMO_ENABLED: "true",
    SMTP_URL: "smtp://hidden:secret@localhost:1025",
    MAIL_FROM: "fake@example.test",
  });
  const missing = local.flatMap((r) => r.missing);
  expect(missing).toEqual(
    expect.arrayContaining([
      "APP_ENV",
      "DOMAIN",
      "SMTP_URL",
      "MAIL_FROM",
      "CRM_LOCAL_SIGNING_KEY",
      "CRM_TEST_SEND",
      "DEMO_ENABLED",
      "LEGAL_REVIEWED",
      "OFFSITE_BUCKET",
    ]),
  );
  expect(JSON.stringify(local)).not.toMatch(/secret-value|hidden|fake@/);
});
it("retains manual launch decisions even with complete-looking configuration", () => {
  const secret = randomBytes(32).toString("hex");
  const rows = launchChecklist({
    APP_ENV: "production",
    DOMAIN: "app.acme.invalid",
    POSTGRES_PASSWORD: secret,
    APP_PASSWORD: secret,
    REDIS_PASSWORD: secret,
    TOKEN_KEY: randomBytes(32).toString("base64"),
    SESSION_SECRET: secret,
    SIGNUP_MODE: "invite",
    SIGNUP_EMAILS: "owner@acme.invalid",
    SMTP_URL: "smtps://mail.acme.invalid",
    MAIL_FROM: "Team <mail@acme.invalid>",
    ALERT_EMAIL: "ops@acme.invalid",
    BACKUP_KEY: secret,
    OFFSITE_BUCKET: "reports",
    OFFSITE_ENDPOINT: "https://storage.acme.invalid",
    OFFSITE_ACCESS_KEY: secret,
    OFFSITE_SECRET_KEY: secret,
    LEGAL_NAME: "Practice",
    LEGAL_ADDRESS: "45 North Lane",
    SUPPORT_EMAIL: "support@acme.invalid",
    LEGAL_REVIEWED: "true",
  });
  expect(rows.flatMap((r) => r.missing)).toEqual([]);
  expect(rows.every((r) => r.verify.length > 0)).toBe(true);
  expect(JSON.stringify(rows)).not.toContain(secret);
});
