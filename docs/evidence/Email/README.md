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

Undo: the previous version reads `SMTP_URL` and `MAIL_FROM` only. Fill those in before going back.
