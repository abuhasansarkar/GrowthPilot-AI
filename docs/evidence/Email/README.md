# Transactional email • local evidence

Date: 2026-12-31. Path: sign in → `POST /api/send-email` → local inbox at http://127.0.0.1:58025. [Decision](../../adr/0044-transactional-email.md) · [API guide](../../api.md#single-emails) · [SendPulse facts](../../providers.md#transactional-email-with-sendpulse) · No migration, no new package

**One real email was sent, to the owner's own address.** SendPulse accepted it on port 2525 within about two seconds. Accepted is not delivered: the owner still has to confirm the arrival and the shown sender. The live gate stays closed, because the sender is a Gmail address and not one at a verified domain.

## What was checked

| Scenario                | Expected and observed locally                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Send                    | 200, one email with HTML and text in the inbox. The same request with the same key gave the first answer and no second email                                                       |
| Refusals                | 401 without a sign-in, 403 from another website and for an account that is not listed, 400 with the names of the wrong fields, 429 after ten emails in a minute                    |
| More than one recipient | A second address, a line break in the address or subject, and an unknown field such as attachments were refused                                                                    |
| Mail server down        | 500 with `email_failed`. The answer and the log held no address and no password. The same key worked again                                                                         |
| Port 465, encrypted     | 30 of 30 emails arrived at a throwaway mail server with a password that contains `#`, `$` and `<`. A wrong password was named as such                                              |
| Port 587, STARTTLS      | 30 of 30 emails were accepted                                                                                                                                                      |
| No or wrong encryption  | A server without encryption saw EHLO and STARTTLS only, never the login. A certificate of another host and an untrusted one were refused                                           |
| smtp-pulse.com          | Without a login: port 465 answered with a valid certificate for that name. Ports 587 and 2525 offered STARTTLS                                                                     |
| Name lookup             | Before the change 6 of 32 lookups by Nodemailer failed on this network. The lookup of the system answered 32 of 32                                                                 |
| Production settings     | `prod:check` named the missing login. With it the file was complete, and the password reached the containers unchanged. Only the API, the worker and the monitor get mail settings |
| Website                 | The finished website build contains no mail setting and no Nodemailer                                                                                                              |
| Login in `.env`         | With a false login and `SMTP_LIVE=true` on this computer, every test passed and none tried to use it. Before the fix two tests did                                                 |

## Results on the final code

| Check                                                             | Result                                                                                                                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lint, format, strict TypeScript, production build                 | PASS                                                                                                                                                   |
| Unit                                                              | 254 of 254 in 26 files, without a database                                                                                                             |
| Integration                                                       | 146 of 146 in 14 files                                                                                                                                 |
| Browser                                                           | 64 of 64 in 40 files. After the last changes the files that send email ran again: email, identity, agency and followups. preview ran again before them |
| Documents                                                         | 12 real answers of the endpoint matched its document. 147 operations are documented                                                                    |
| Deployment rehearsal, compose file, dependency audit, secret scan | PASS                                                                                                                                                   |

## Not checked

- Arrival in a real inbox, the shown sender, SPF, DKIM, DMARC, bounces, complaints and the limits of a SendPulse plan.
- GitHub Actions with this version.

## Verification code

Date: 2026-12-31. Path: Create an account → code from the email → workspace. No migration, no new package. Undo: go back to the previous version. Codes that are still open then stop working, and the link stays.

**Report of the owner:** no email after a sign-up with a real address. What was found:

| Step                                  | Observed                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| App                                   | The account was saved at 10:17. No error in the log, and no copy in the local inbox              |
| Login at smtp-pulse.com               | Accepted on ports 2525 and 465, and the sender as well                                           |
| A plain test email to the same person | "250 OK: message queued"                                                                         |
| DNS of the sender                     | SPF includes SendPulse, a DKIM key and a DMARC record are public                                 |
| After that                            | **Not known.** Only SMTP > Sending history in the SendPulse account and the spam folder can tell |

| Check                                      | Result                                                                                                                             |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| New tests with the code before this change | 6 of 7 failed, as expected                                                                                                         |
| New tests with this change                 | 7 of 7 with a database, 4 of 4 in a browser at 360, 768 and 1440 pixels with an accessibility check                                |
| Lint, format, strict TypeScript, build     | PASS                                                                                                                               |
| Unit                                       | 262 of 262                                                                                                                         |
| Integration                                | 161 of 161                                                                                                                         |
| Browser                                    | 67 of 68. "Redis failure and recovery" did not run: it stops Redis, and the only Redis on this computer serves the running preview |
| Postman                                    | The two new requests and the folders with a sign-up: 37 of 37                                                                      |

These runs used a copy of the last commit with this change only, without the unfinished work on payments. Screens: [360](code-360.png), [768](code-768.png), [1440](code-1440.png). A real email with a code was not sent yet.

Undo of the first part: the previous version reads `SMTP_URL` and `MAIL_FROM` only. Fill those in before going back.
