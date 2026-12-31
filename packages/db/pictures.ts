import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from ".";
import type { Graphic } from "../contracts/studio";
import { report } from "../providers/errors";
import { FacebookError } from "../providers/facebook";
import { renderGraphic } from "../providers/graphics";
import {
  deleteObject,
  getObject,
  picturesInBucket,
  putObject,
  StorageError,
} from "../providers/storage";
// Uploaded pictures are in the database or in the private bucket. Only this file
// knows the difference. The bucket is never used while a transaction is open,
// because a slow answer would hold up the whole workspace.
export type Stored = {
  image: Uint8Array | null;
  object_key: string | null;
  digest: string | null;
};
export type Artwork = { graphic: Graphic; photo: Stored; logo?: Stored };
// Writes down the name of a new file, so an unfinished upload leaves nothing behind.
export async function planPicture(
  tx: Prisma.TransactionClient,
  workspace_id: string,
) {
  if (!picturesInBucket()) return null;
  const key = `media/${workspace_id}/${randomUUID()}`;
  await tx.$queryRaw`SELECT plan_media(${key})::text`;
  return key;
}
export async function keepPicture(key: string | null, image: Uint8Array) {
  return key
    ? { object_key: key, digest: await putObject(key, image) }
    : { image: new Uint8Array(image) };
}
export async function loadPicture(p: Stored): Promise<Uint8Array> {
  return p.image ?? getObject(p.object_key!, p.digest!);
}
export async function draw(art: Artwork) {
  const [photo, logo] = await Promise.all([
    loadPicture(art.photo),
    art.logo && loadPicture(art.logo),
  ]);
  return renderGraphic(art.graphic, photo, logo);
}
// For a post that is about to leave. Nothing was sent yet, so it can be tried again.
export async function drawForPost<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    report(e, "picture");
    if (!(e instanceof StorageError))
      throw new FacebookError("Rejected image. Check it in Studio");
    throw new FacebookError(
      e.message.replace(/\.$/, ""),
      e.status === 503,
      300,
    );
  }
}
// Removes files of erased workspaces and of uploads that were never finished.
export async function sweepPictures(remove = deleteObject) {
  let count = 0;
  for (;;) {
    const due = await db.$queryRaw<
      { name: string }[]
    >`SELECT media_due() AS name`;
    if (!due.length) return count;
    for (let i = 0; i < due.length; i += 10) {
      const names = due.slice(i, i + 10).map((r) => r.name);
      await Promise.all(names.map((name) => remove(name)));
      await db.$queryRaw`SELECT media_removed(${names})::text`;
      count += names.length;
    }
  }
}
