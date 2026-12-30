# 0037 • Client reports, sharing and portfolio

A report is a frozen copy. Creating it stores the business name, the report brand, the period, published posts with visits and leads, optional search totals and optional net sales. The content contract has no field for costs, margins, customer names, internal titles or notes, so they cannot be added by accident. A report from demo data says so on every copy.

Drafts are visible to the owner. Publishing lets every member of the workspace read the report. Withdrawing hides it and ends its links.

**Links.** A link holds a random 256-bit token in the part after `#`, which browsers do not send in requests or referrer headers. The page posts it to `POST /v1/shared-reports`. The database keeps a SHA-256 digest only. A link lasts 1 to 30 days, can be turned off in a read-only workspace, and counts its views. Wrong, expired, revoked and withdrawn links return the same 404. Each address may try 60 times a minute. The page asks search engines not to index it.

**Brand.** The accent color must reach a contrast of 4.5 to 1 with white. An uploaded logo is decoded and written again as a small PNG, so scripts and metadata do not survive.

**Portfolio** lists the first 20 workspaces that the signed-in person owns, with the ones that carry a risk first. It reads each workspace in its own scoped transaction. Two agencies never see each other.

**Sales and strategy download.** `GET /billing/growth-export` returns the records of this and the previous three decisions. `packages/contracts/growth-archive.ts` lists every exported field and is the only source for the query. Logos, link digests and account ids are left out. It works in a read-only workspace.

Migration `0035_client_reports` adds three tables. Members may read published reports. Everything else is owner-only.
