# 0045 • Uploaded pictures in Cloudflare R2

Pictures from Studio were kept in PostgreSQL. [Decision 0022](0022-production.md) planned to move them at about 20 GB. The owner chose Cloudflare R2 for uploads. It has an S3 interface, as the handbook asks, and no charge for reading traffic.

**A switch.** `MEDIA_STORE=r2` sends new uploads to the bucket, `database` keeps them where they were. Each picture remembers its own place, so both kinds work next to each other and the switch can be turned at any time. Settings: `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`.

**Private.** The bucket has no public address. People still get a picture from our API after the same checks as before, and no answer names a file or the bucket. A phone uploads to the same address as the website. Direct uploads to R2 are left out, because the server has to check and redraw every file anyway.

**No package.** Four small requests and Signature Version 4 take about 100 lines. The official SDK has 3 MB. aws4fetch is small, but had its last release in August 2024. The signature is tested with two examples that Amazon publishes and was tried with two real S3 servers.

**The approved picture stays the approved one.** The database keeps the SHA-256 of each file and compares it at every reading. A changed file is refused, not shown and not posted.

**No open transaction during a request.** The rights are checked in the database first. Reading and drawing follow afterwards, so a slow storage cannot hold up a workspace. A post whose picture cannot be loaded was never sent, so it is tried again after five minutes, at most five times.

**Nothing is left behind.** A file name is written to `media_removals` before the upload and taken out when the picture is saved. The worker removes files from unfinished uploads after a day and files of an erased workspace within the hour. A picture that moved back to the database leaves its file for 35 days, because a backup may still point to it. The database refuses a file name of another workspace.

**Backups.** The encrypted database backup holds the names of the files, no longer the files. R2 keeps no older versions. The backup job therefore copies the pictures to the offsite bucket and keeps removed ones for 30 days. Use a second bucket with its own token, because the token of the app may delete files. The copies of pictures are private and encrypted by the provider, but not with `BACKUP_KEY`.

**Left in the database.** Report logos of at most 400 KB, because a published report holds its own copy, and the posts of the local demo.
