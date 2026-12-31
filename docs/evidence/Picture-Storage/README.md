# Pictures in Cloudflare R2 • local evidence

Date: 2026-12-31. Path: sign in → Studio → Graphics & image rights → Upload photo → Send for review → Approvals. [Decision](../../adr/0045-picture-storage.md) · [R2 facts](../../providers.md#pictures-in-cloudflare-r2) · Migration 0039_picture_storage · No new package

**No bucket at Cloudflare was used, because no account is connected yet.** The checks ran against a small copy of the storage in the tests and against two real S3 servers on this computer, MinIO and RustFS. The live gate stays closed until `media-check` passes with the owner's own bucket.

## What was checked

| Scenario           | Expected and observed locally                                                                                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signature          | Equal to two examples that Amazon publishes. MinIO and RustFS accepted it and refused a wrong secret, a wrong key ID and a wrong bucket, each with its own reason                                   |
| Files              | 9 MB came back byte for byte. A list of 1,005 files came complete in two pages                                                                                                                      |
| Upload             | 201. The row held a name and a SHA-256 and no picture. The answer did not name the storage                                                                                                          |
| Whole app on MinIO | The nine browser files that use pictures passed with every picture in the bucket                                                                                                                    |
| Storage away       | An upload answered 503 with `retryable` in 0.4 seconds and saved nothing. [Studio](studio-storage-away.png) showed the reason. After the return the same picture was uploaded                       |
| Scheduled post     | Stayed scheduled while the storage was away, then went out once. A file that differed from the approved picture was never sent                                                                      |
| Tenants            | A file name of another workspace, an unplanned name and a look at the list of names were refused by the database                                                                                    |
| Deletion           | The running worker erased a workspace. Its two pictures left the bucket within a minute, the eight of others stayed                                                                                 |
| Moving             | Eight pictures went to the database and back with `media-move`. A broken connection in the middle lost nothing                                                                                      |
| Backup             | The real backup script copied new pictures, kept a removed one under `removed/`, deleted a folder from 2020 and stopped without a success mark at a wrong login. The pictures came back with rclone |
| Upgrade            | A picture from before the migration stayed readable. 29 tenant tables checked                                                                                                                       |
| Settings           | Only the API, the worker, the operator and the backup get the storage login, not the website                                                                                                        |
| Unknown account    | Cloudflare itself refused a made-up account ID. `media-check` names `S3_ENDPOINT` as the reason                                                                                                     |

## Results on the final code

| Check                                                                      | Result                                                                                                  |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Lint, format, strict TypeScript, production build                          | PASS                                                                                                    |
| Unit                                                                       | 262 of 262 in 27 files, without a database                                                              |
| Integration                                                                | 154 of 154 in 15 files. After the last changes to the storage client five files with 62 tests ran again |
| Browser                                                                    | 64 of 64 in 40 files. After the last changes instagram, pinterest and preview ran again                 |
| Migration check, restore of a dump with stored pictures                    | PASS                                                                                                    |
| Deployment and backup rehearsal in three shells, compose file, secret scan | PASS                                                                                                    |

## Not checked

- A real R2 bucket: the login, the limits, the speed and the bill.
- An offsite copy at Cloudflare. The rehearsal used RustFS as the second storage.
- GitHub Actions with this version.

Undo: set `MEDIA_STORE=database` and restart. Before going back to a build without migration 0039, also run `pnpm ops media-move database`.
