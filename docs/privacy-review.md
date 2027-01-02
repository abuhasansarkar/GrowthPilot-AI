# P12 engineering privacy review

Scope is the private development system. Public release requires qualified review for applicable jurisdictions, consent, processor agreements, transfers, subprocessors and billing retention.

- Account records, MFA and sessions remain in PostgreSQL. Mailpit is shared local test infrastructure. Use fictional accounts only. Test captures can contain synthetic addresses. Inspect every artifact before sharing.
- Brand sources, assets, review history and campaign drafts can include customer data. Keep database, backups, logs and CI artifacts private. Restrict access to the workspace and authorized operators.
- The operator monitor records counts without routes, raw request bodies, cookies or user identifiers. Existing job logs can contain internal IDs. Limit access and redact incident copies.
- Export is a scoped JSON download, excluding media binaries. A deletion request records intent only. Cross-store deletion, backup tombstones and provider erasure remain unverified. Maintain an independent deletion register and check restored data before permitting access.
- Proposed retention pending approval is 30 days for operational logs and backups, 24 hours for temporary exports and seven days for expired invitations. Confirm accounting exceptions before deleting billing records. No automatic retention policy is claimed.
- Before launch validate HTTPS and secure cookies, OAuth redirects, encryption and key rotation, CSRF, upload and storage restrictions, egress filtering, provider scopes, live consent and revocation. No production privacy or compliance sign-off has been granted.

## Production server - 2026-12-27

This section replaces the statements above about deletion and retention. Qualified legal review is still open.

- **Workspace deletion.** Publishing stops at the request. After seven days every row of the workspace is erased, including content, images, connections and memberships. The owner can withdraw the request until then. Invoice numbers, amounts and dates stay for bookkeeping.
- **Account deletion.** Name, email, password hash, sessions, authenticator and memberships go. An empty record with a random address stays, because approvals and history refer to it.
- **Backups.** Encrypted copies stay three days on the server and 30 days outside it. A restore erases deleted workspaces again.
- **Expired data.** Sessions go when they expire, and invitations seven days after they expire. Container logs are limited to 200 MB for each service.
- **Error log.** It holds a code, the route, the type and the place. Database and provider messages are left out, because they can quote customer data.
- **Processors to name in the privacy text.** Hosting, email (SendPulse is planned) and backup storage. Google and Meta only when a customer connects them.
- **Open.** Processor agreements, the applicable law, a cookie statement if analytics are ever added, and approval of the Terms and Privacy drafts.

## Sales, strategy and client reports - 2026-12-30

- **Personal data.** Sales CRM holds customer names and optional addresses. Audience profiles describe groups, and the form asks for no names. Tasks and notes are free text.
- **Positioning.** The sentence from the CMO desk is part of the input of the writing assistant when the model is on. It describes a group of buyers and names no person. The model stays off by default.
- **AI explanation.** The input holds totals, goal names and recommendation texts. An address, link, phone-like number or key in it stops the request before it leaves the server. The model stays off by default.
- **Client reports.** The stored copy has no customer name, cost or margin. A link opens the report without an account, so the owner decides who receives it. The server keeps a digest of the token, the number of views and the time of the last view. It does not store the address of a visitor.
- **Downloads.** sales-strategy.json contains customer names and addresses. Logos, link digests and account ids are left out. Store the file securely and delete it after use.
- **Deletion.** Erasing a workspace removes all new tables. `pnpm release:scale` checked 75 tenant tables for leftovers. Erasing one customer keeps the payments under opaque references.
- **Open.** Legal review of shared reports and of the retention period for sales records.

## Live connections - 2026-12-30

- **Tokens.** Logins of websites and networks are encrypted with `TOKEN_KEY` and bound to their workspace. Only the owner can use them. Disconnecting deletes the token here and also asks Google and Pinterest to end it. For the other networks the customer removes the app in the network's settings.
- **Form link.** The server reads a form message only to compute a keyed digest and keeps no field of it. The workspace address and key are part of the link, so a leaked link can add false leads. The owner can replace it.
- **Images.** An approved image has a sealed public address for 45 minutes, so that a network can load it.
- **Payments.** Stripe, or Polar if it is chosen, receives the email address of the owner, the workspace ID and the plan. Card data never reaches this server.
- **Processors to add to the privacy text.** The chosen payment service, and each network or website platform that a customer connects. The published text names them and is still a draft.
- **Open.** Legal review, and a data processing agreement with the payment service.

## Phone app - 2026-12-31

- **On the phone.** The session token lies in the secure store. The client stores nothing else.
- **On the server.** Name, platform and version of the phone and its push address. They go with the session. The person sees every device under Settings and can end it.
- **Notifications.** Expo, Apple and Google pass a message on. It says what kind of news waits and holds identifiers, never a client, title or text.
- **Kept answers.** Redis keeps the answer to a repeatable change for 24 hours, encrypted with a key from SESSION_SECRET. Sign-in answers are never kept.
- **Processors to add to the privacy text when the app opens.** Expo, Apple and Google for notifications.
- **Open.** The published privacy text does not name them yet, because PUSH_LIVE is off.

## Pictures in Cloudflare R2

- **What is there.** Uploaded photos and logos under random names with the workspace ID. No file name of the person, no title and no text. Photos can show people, so the customer confirms the rights before each upload.
- **Deletion.** Files of an erased workspace go within the hour, unfinished uploads after a day. The offsite copy keeps removed pictures for 30 days, like the database backups.
- **Processor.** Cloudflare, once `MEDIA_STORE=r2` is set. The published text now names file storage. The place of the bucket is chosen once and cannot be changed, so decide on EU storage before the first upload.

## People who never had an account here - 2027-01-01

The owner approved storing these details on 2027-01-01, together with the privacy text and the deletion. Until then the form counted requests and kept nothing. Decisions [0048](adr/0048-quote-requests.md) to [0051](adr/0051-customer-emails.md).

- **Quote requests.** Name, telephone number or email address, place, request, photo and the answer to "How did you find us?". Only the owner of the workspace can read them, also in the database. Alerts name the service and the place, never the person. The GPS position of a photo is removed.
- **How long.** Spam goes after 30 days. Contact details and photos of somebody who did not become a customer go after 12 months, and the count stays. Erasing a customer erases their requests at once. An erased workspace loses all of it.
- **Review requests.** A time and a state for each customer, without a message text. The message leaves from the owner's own phone or mail program.
- **Google reviews.** Read when the page opens and not stored. We keep the owner's answer, the ID of the review and who sent it.
- **Weekly client emails.** Up to five addresses for each workspace, with the times of sending and stopping.
- **Emails to past customers.** When and how somebody agreed. A stop is kept as SHA-256 of the workspace and the address, also after the customer is erased. This is a fingerprint and not anonymous, because somebody who knows an address can test it.
- **Downloads.** sales-strategy.json now contains quote requests, answers to reviews, letters and consents. Keys of public links and stop links are left out.
- **Processors.** No new one. The email service receives the addresses and contents of client reports and customer emails once they are switched on.
- **Open.** Legal review. A business in the EU or the UK needs an agreement about processing with us and a privacy text of its own next to the form. The form names the business and links to the privacy page of GrowthPilot only.

## Follow-up emails and the CRM of a customer - 2027-01-01

- **Personal data.** The email address of a person who ticked a box on the website of a business, the time and the text they agreed to. Every other field of the form is still ignored.
- **Permission.** Two steps, the box and a click in the first email. Without the click the address is removed after 24 hours. An hourly job does it, also when the emails are switched off.
- **Leaving.** A link in every email, the button of the mail program, or the owner. The address of a person who left stays only to keep them out, until the owner removes it.
- **Who receives it.** The mail provider. The CRM of the business gets the address and the sales stage, if its owner connects one. After a withdrawal it gets the contact ID and no address.
- **Roles.** The business decides why it writes and we send for it. A processor agreement with each business is needed.
- **Open.** Legal review of the new paragraph in the privacy text and of the consent sentence, and the rules for commercial emails in the countries of the customers.
