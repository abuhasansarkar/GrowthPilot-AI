# 0055 • Follow-ups, CRM and weekly reports on a real server

Until now these three parts only worked with `DEMO_ENABLED=true`. A real server answered 404, and the phone app showed pages that could not open. This decision replaces the deployment boundary of [0027](0027-local-followup.md) and the configuration part of [0028](0028-crm-reports.md). The demo itself stays as it was.

**What a server offers.** `packages/providers/features.ts` decides it in one place, and `GET /v1/app` tells it to the website and the phone app.

| Part           | Demo | Real server                              |
| -------------- | ---- | ---------------------------------------- |
| Weekly reports | Yes  | Yes, without a setting                   |
| Follow-ups     | Yes  | `FOLLOWUP_LIVE=true`                     |
| CRM webhook    | Yes  | `CRM_LIVE=true` together with the first  |
| Inbox          | Yes  | No. It needs an approved reading of Meta |
| Client pilot   | Yes  | No                                       |

Both switches are false by default. A new server with an old app changes nothing, and a new app shows every part when an old server does not send the list.

## Follow-up emails

**Permission comes first.** A form of the customer's website sends `followup_email` and `followup_consent` to the form link of Insights. Without a clear yes the address is not read into the database. Then one email asks for a confirmation. Only the click in that email starts the sequence, and it expires after 24 hours.

**The form answers the same to everybody.** A known, blocked or refused address gets the same answer as a new one, so nobody can test who is a customer. One workspace takes 200 requests in 24 hours, because every request sends an email to a stranger.

**The business is the sender.** The name is "Harbor Wash via GrowthPilot" with the address of our own domain, so SPF and DKIM stay valid. Answers go to the reply address of the business, and its postal address stands below every email. Without both, no sequence can be switched on.

**Unsubscribe works in three ways.** A link in the text, the button of the mail program after [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058.html), and "Remove address" for the owner. The button sends one POST without cookies. It is accepted as multipart and as a short form, and it gets no redirect. Opening the same address in a browser only shows a page. All three still work when `FOLLOWUP_LIVE` is off or the workspace is read only.

**No email goes out twice.** The intent is saved before the mail server is called. A clear refusal is tried again after 1, 5, 30 and 120 minutes. A refused address ends the sequence. If the answer is lost, the state is "Delivery not confirmed" and nothing is repeated. The person can still confirm, because the click proves that the email arrived.

**Addresses do not stay without a reason.** Nobody confirmed within 24 hours, or the mail server refused the address before that: it is replaced by `removed-<id>@removed.invalid`. An hourly cleanup in the database makes sure of it, also for stopped people and while `FOLLOWUP_LIVE` is off. Somebody who left stays on the list, so nobody writes to them again. "Remove address" does the same at any time. The numbers stay. If a sales profile has the same address, it is marked as opted out first, so the wish survives.

## The CRM of the customer

- The owner enters the address of an incoming webhook, for example in Make, Zapier, n8n or their own system. It has to be public, with HTTPS and without a port, login or query.
- The server looks the name up once, accepts only public IPv4 addresses, connects to exactly that address and checks the certificate for the name. It follows no redirect and keeps nothing of the answer but the status. This closes the usual ways to reach our own network through such a field.
- Every workspace has its own signing key, sealed with `TOKEN_KEY`. Showing and replacing it leaves an entry in the access history.
- Updates can only be switched on after the receiver accepted a test. Another receiver gets another key, starts with a test and never gets the open updates of the one before.
- An update gets five attempts, a test gets one. A withdrawal is delivered even while updates are paused, and the receiver cannot be changed while one is on its way.

The signed body is the one of [decision 0028](0028-crm-reports.md).

## Database and way back

[Migration 0048](../../packages/db/migrations/0048_live_followups/migration.sql) adds five columns that may be empty and allows real addresses in `followup_contacts`. Take a dump, stop the app, run `pnpm migrate` and `pnpm generate`.

To stop, set both switches to false and restart. Nothing is sent from then on, and unsubscribe keeps working. An older build can run on the new columns. Put the old address rule back only when no real address is left.

## Limits

- **Late bounces.** We see what the mail server says while it takes the email. A mailbox that refuses it minutes later, or a person who reports spam, is only visible at the mail provider. Look there every week until an adapter for its messages exists.
- **DKIM for the button.** RFC 8058 wants both unsubscribe headers inside the DKIM signature. The mail provider signs, so this has to be read from the first real email.
- **Volume.** The free plan of SendPulse takes 50 emails an hour and 400 a day, sign-in emails included.
- **IPv4 only** for CRM receivers.
- **Not tested with the outside world.** No email went to a real customer and no outside CRM took an update. Local tests cover both with a mail server and a receiver on this computer. Only the connection itself was tried on public servers: a good certificate is accepted, a self-signed one and one for another name are refused.
