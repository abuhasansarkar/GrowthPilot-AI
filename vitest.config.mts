import { defineConfig } from "vitest/config";
// Some tests act like a live server. The logins of this computer for mail,
// picture storage and payments stay out of them, so a test never reaches a real service.
// Values here win over .env.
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
        "MEDIA_STORE",
        "S3_ENDPOINT",
        "S3_BUCKET",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
        "BILLING_LIVE",
        "BILLING_PROVIDER",
        "STRIPE_SECRET_KEY",
        "STRIPE_WEBHOOK_SECRET",
        "STRIPE_PRICE_SOLO",
        "STRIPE_PRICE_AGENCY",
        "STRIPE_PORTAL",
        "STRIPE_API",
      ].map((name) => [name, ""]),
    ),
  },
});
