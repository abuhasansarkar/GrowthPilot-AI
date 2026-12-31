# 0044 • Transactional email through SMTP

The product already sent its account emails with Nodemailer from the API and the worker. The owner chose SendPulse and asked for a `sendEmail` function with HTML and an endpoint for single emails.

**SMTP, not the SendPulse library.** SMTP keeps the provider replaceable by five settings. The library [sendpulse-api](https://github.com/sendpulse/sendpulse-rest-api-node.js) would add a dependency with callbacks and a token folder, and its main use for us would be the same sending.

**Settings.** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM`. A password needs no encoding there. The older `SMTP_URL` and `MAIL_FROM` still work, and `SMTP_URL` wins when both are filled in. Port 465 is encrypted from the start. Any other port must switch to encryption before the login, or nothing is sent.

**Where it runs.** `packages/providers/mail.ts` belongs to the API and the worker. Next.js gets no mail setting. Its route `/api/send-email` passes the request on to `POST /v1/emails`, like the other routes of the website. ESLint refuses an import of a provider in the website and in the phone client.

**Who may send.** Customers can sign up by themselves, so an open endpoint would let a stranger send spam in our name. Real sending needs a signed-in account from `EMAIL_API_USERS`. An empty list means nobody. An email that stays in the local inbox needs no listing. The limit is ten emails a minute for each account, one recipient for each email.

**Local mode.** Everything stays in Mailpit until `SMTP_LIVE=true`. Addresses that belong to nobody, such as `@example.test`, stay there even then, because undeliverable emails harm the reputation of a new sender. The configuration of Vitest empties every mail setting, so no test can use the login of the computer it runs on.

**Own connection.** Nodemailer 11.4.0 asks the DNS servers itself. On the owner's network 6 of 32 lookups of smtp-pulse.com failed after ten seconds, while the lookup of the system answered all 32. The helper therefore opens the connection with `getSocket`, a public option of Nodemailer.

**Failures.** The endpoint answers 500 with the code `email_failed`. `retryable` is true only when the email was certainly not accepted. The log keeps the kind of failure and the place, never an address, a subject or a login.
