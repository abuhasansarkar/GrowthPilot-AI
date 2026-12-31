import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  deleteObject,
  digestOf,
  endpoint,
  getObject,
  listObjects,
  putObject,
  StorageError,
  validBucket,
} from "../packages/providers/storage";
// Operator commands for the pictures in Cloudflare R2. They print counts and
// random file names, never a login.
function configured(env = process.env) {
  const wrong = [
    !endpoint(env) && "S3_ENDPOINT",
    !validBucket(env.S3_BUCKET?.trim() ?? "") && "S3_BUCKET",
    !env.S3_ACCESS_KEY_ID?.trim() && "S3_ACCESS_KEY_ID",
    !env.S3_SECRET_ACCESS_KEY?.trim() && "S3_SECRET_ACCESS_KEY",
  ].filter(Boolean);
  if (wrong.length) throw Error("Check these settings: " + wrong.join(", "));
}
async function step<T>(name: string, run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (!(e instanceof StorageError)) throw e;
    throw Error(`Could not ${name}. ${e.detail || e.message}`);
  }
}
const some = (names: string[]) =>
  names
    .slice(0, 10)
    .map((n) => "\n  " + n)
    .join("") + (names.length > 10 ? "\n  and more" : "");
export async function checkPictures(pg: PoolClient, clean: boolean) {
  configured();
  const key = "check/" + randomUUID(),
    data = Buffer.from("GrowthPilot storage check " + key);
  await step("write a test file", () => putObject(key, data));
  await step("read the test file", () => getObject(key, digestOf(data)));
  await step("remove the test file", () => deleteObject(key));
  const gone = await getObject(key, "").then(
    () => false,
    (e: unknown) => e instanceof StorageError && e.code === "missing",
  );
  if (!gone) throw Error("The test file is still there after its removal.");
  console.log("The storage works. A test file was written, read and removed.");
  // The list comes first, so an upload that happens now is never called unknown.
  const files = await step("list the files", () => listObjects("media/"));
  const { rows } = await pg.query<{ object_key: string | null }>(
    "SELECT object_key FROM studio_assets",
  );
  const planned = await pg.query<{ object_key: string }>(
    "SELECT object_key FROM media_removals",
  );
  const stored = rows.flatMap((r) => r.object_key ?? []);
  console.log(
    `Pictures: ${rows.length - stored.length} in the database, ${stored.length} in the storage.`,
  );
  const present = new Set(files),
    known = new Set([...stored, ...planned.rows.map((r) => r.object_key)]);
  const lost = stored.filter((name) => !present.has(name)),
    unknown = files.filter((name) => !known.has(name));
  if (unknown.length) {
    if (clean)
      await pg.query(
        "INSERT INTO media_removals(object_key,due) SELECT unnest($1::text[]),now()+interval '7 days' ON CONFLICT DO NOTHING",
        // A file that somebody put there by hand has another name and stays.
        [
          unknown.filter((n) =>
            /^media\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(n),
          ),
        ],
      );
    console.log(
      `${unknown.length} file(s) belong to no picture of this database. ` +
        (clean
          ? "The worker removes them in 7 days."
          : "This happens after a restore. Add --clean to remove them, but only if no other server uses this bucket.") +
        some(unknown),
    );
  }
  if (lost.length)
    console.log(
      `${lost.length} picture(s) are missing in the storage. Copy them back from the offsite backup:` +
        some(lost),
    );
  return !lost.length;
}
// Every picture is saved on its own, so the command can be stopped and run again.
export async function movePictures(
  pg: PoolClient,
  to: string | undefined,
  workspace: string | undefined,
) {
  if (to !== "r2" && to !== "database") throw Error("Choose r2 or database.");
  if (
    workspace &&
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(workspace)
  )
    throw Error("Give the full workspace ID. See: list");
  configured();
  const failed: string[] = [];
  let last = "00000000-0000-0000-0000-000000000000",
    moved = 0;
  for (;;) {
    const { rows } = await pg.query<{
      id: string;
      workspace_id: string;
      image: Buffer | null;
      object_key: string | null;
      digest: string | null;
    }>(
      `SELECT id,workspace_id,image,object_key,digest FROM studio_assets
       WHERE id>$1 AND ($2::uuid IS NULL OR workspace_id=$2) AND ${to === "r2" ? "image" : "object_key"} IS NOT NULL ORDER BY id LIMIT 1`,
      [last, workspace ?? null],
    );
    const row = rows[0];
    if (!row) break;
    last = row.id;
    try {
      if (to === "r2") {
        const key = `media/${row.workspace_id}/${randomUUID()}`;
        await pg.query(
          "INSERT INTO media_removals(object_key,due) VALUES($1,now()+interval '1 day')",
          [key],
        );
        const digest = await putObject(key, row.image!);
        await getObject(key, digest);
        await pg.query(
          "UPDATE studio_assets SET image=NULL,object_key=$2,digest=$3 WHERE id=$1 AND image IS NOT NULL",
          [row.id, key, digest],
        );
      } else
        await pg.query(
          "UPDATE studio_assets SET image=$2,object_key=NULL,digest=NULL WHERE id=$1 AND object_key=$3",
          [
            row.id,
            await getObject(row.object_key!, row.digest!),
            row.object_key,
          ],
        );
      moved++;
    } catch (e) {
      if (!(e instanceof StorageError)) throw e;
      // One lost file must not stop the others. A broken connection must.
      if (e.status === 503)
        throw Error(
          `Stopped after ${moved} picture(s). ${e.detail || e.message} Run the command again.`,
        );
      failed.push(row.id);
    }
  }
  console.log(
    `${moved} picture(s) moved to ${to === "r2" ? "the storage" : "the database"}.`,
  );
  if (failed.length)
    console.log(
      `${failed.length} picture(s) could not be read and stay as they are:` +
        some(failed),
    );
  return !failed.length;
}
