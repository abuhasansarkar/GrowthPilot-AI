import sharp from "sharp";
import { ConflictException } from "@nestjs/common";
import { sizes, type Item } from "../contracts/studio";
// The approved Studio graphic as an optional JPEG.
export async function photo(item: Item, png?: Uint8Array) {
  if (!item.graphic) return { alt: "", jpeg: Buffer.alloc(0) };
  if (!png) throw new ConflictException("Approved image unavailable.");
  const { data, info } = await sharp(png)
    .flatten({ background: "#fff" })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  const [width, height] = sizes[item.graphic.layout];
  if (info.width !== width || info.height !== height || data.length > 8000000)
    throw new ConflictException("Use a Studio image under 8 MB.");
  return { alt: item.graphic.alt, jpeg: data };
}
