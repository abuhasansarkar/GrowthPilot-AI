import sharp from "sharp";
import { createHash } from "node:crypto";
import { ConflictException } from "@nestjs/common";
import { imageProblem } from "../contracts/instagram";
import { body, type Item } from "../contracts/studio";
export async function prepareInstagram(item: Item, png?: Uint8Array) {
  const problem = imageProblem(item);
  if (problem || !png || !item.graphic)
    throw new ConflictException(problem ?? "Image unavailable.");
  const { data, info } = await sharp(png)
    .flatten({ background: "#fff" })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  if (info.width !== 1080 || info.height !== 1080 || data.length > 8_000_000)
    throw new ConflictException("Use a 1080 square image under 8 MB.");
  return {
    caption: body(item) + "\n\n" + item.cta,
    alt: item.graphic.alt,
    jpeg: data,
  };
}
export function fingerprint(post: {
  handle: string;
  caption: string;
  alt: string;
  jpeg: Uint8Array;
  approved_hash: string;
  button?: string;
  url?: string;
  title?: string;
}) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        post.handle,
        post.caption,
        post.alt,
        post.approved_hash,
        ...(post.url ? [post.button, post.url] : []),
        ...(post.title ? [post.title] : []),
      ]),
    )
    .update(post.jpeg)
    .digest("hex");
}
