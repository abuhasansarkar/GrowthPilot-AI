import { defineConfig } from "vitest/config";
// Some tests act like a live server. The mail login of this computer stays out
// of them, so a test can never send a real email. Values here win over .env.
export default defineConfig({
  test: {
    env: Object.fromEntries(
      [
        "SMTP_URL",
        "SMTP_HOST",
        "SMTP_PORT",
        "SMTP_USER",
        "SMTP_PASS",
        "SMTP_FROM",
        "SMTP_LIVE",
        "MAIL_FROM",
        "EMAIL_API_USERS",
      ].map((name) => [name, ""]),
    ),
  },
});
