# 0044 • Transactional email through SMTP

The product already sent its account emails with Nodemailer from the API and the worker. The owner chose SendPulse and asked for a `sendEmail` function with HTML and an endpoint for single emails.

**SMTP, not the SendPulse library.** SMTP keeps the provider replaceable by five settings. The library [sendpulse-api](https://github.com/sendpulse/sendpulse-rest-api-node.js) would add a dependency with callbacks and a token folder, and its main use for us would be the same sending.

**Settings.** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM`. A password needs no encoding there. The older `SMTP_URL` and `MAIL_FROM` still work, and `SMTP_URL` wins when both are filled in. Port 465 is encrypted from the start. Any other port must switch to encryption before the login, or nothing is sent.

**Where it runs.** `packages/providers/mail.ts` belongs to the API and the worker. Next.js gets no mail setting. Its route `/api/send-email` passes the request on to `POST /v1/emails`, like the other routes of the website. ESLint refuses an import of a provider in the website and in the phone client.

**Who may send.** Customers can sign up by themselves, so an open endpoint would let a stranger send spam in our name. Real sending needs a signed-in account from `EMAIL_API_USERS`. An empty list means nobody. An email that stays in the local inbox needs no listing. The limit is ten emails a minute for each account, one recipient for each email.

**Local mode.** Everything stays in Mailpit until `SMTP_LIVE=true`. Addresses that belong to nobody, such as `@example.test`, stay there even then, because undeliverable emails harm the reputation of a new sender. The configuration of Vitest empties every mail setting, so no test can use the login of the computer it runs on.

**Own connection.** Nodemailer 11.4.0 asks the DNS servers itself. On the owner's network 6 of 32 lookups of smtp-pulse.com failed after ten seconds, while the lookup of the system answered all 32. The helper therefore opens the connection with `getSocket`, a public option of Nodemailer.

**Code for a new account.** The verification email holds a six-digit code next to the link. The code works on every device, also when the email is opened on a phone and the account was made on a computer. It uses the emailOTP plugin of Better Auth, which is already installed, and the existing verification table. The code is stored as a hash. Only the route that confirms an address is open, because the plugin could also sign people in past the second step. An email that leaves a computer in local mode holds the code only: a link to 127.0.0.1 opens nowhere else and can look like phishing. The library hides a failed email from the person who signs up, so the status route says when the mail server accepts nothing.

**Limits for one person.** Anybody can type the address of somebody else. One account gets at most 3 verification emails a minute, 6 an hour and 15 a day. Reset emails count on their own, 3 a minute and 6 an hour. They have no limit for the day, because a stranger could use it up and keep a customer out. A link works for an hour, so a customer who meets the hourly limit still has one in the inbox. A request above that sends nothing and gets the usual answer, so it tells nothing about the account. The last code or link stays valid. Both kinds go through one function, which also notices a mail server that accepts nothing.

**Look.** Our own emails are written once as text. `systemEmail` gives the same words a layout: a code in large type and a button for each labeled address. The text goes along for programs without HTML. SendPulse can put its own address behind a button when link tracking is on, so the real address also stands below it as text. Names typed by other people are escaped, and a workspace name that contains a web address is replaced in invitations.

**Failures.** The endpoint answers 500 with the code `email_failed`. `retryable` is true only when the email was certainly not accepted. The log keeps the kind of failure and the place, never an address, a subject or a login.
