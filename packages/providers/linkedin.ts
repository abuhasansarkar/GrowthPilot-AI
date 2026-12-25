import sharp from "sharp";
import { ConflictException } from "@nestjs/common";
import { linkedInProblem } from "../contracts/linkedin";
import { body, type Item } from "../contracts/studio";
export async function prepareLinkedIn(item: Item, png?: Uint8Array) {
  const problem = linkedInProblem(item);
  if (problem) throw new ConflictException(problem);
  const caption = body(item) + "\n\n" + item.cta;
  if (!item.graphic) return { caption, alt: "", jpeg: Buffer.alloc(0) };
  if (!png) throw new ConflictException("Approved image unavailable.");
  const { data, info } = await sharp(png)
    .flatten({ background: "#fff" })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  const wide = item.graphic.layout === "wide";
  if (
    info.width !== (wide ? 1200 : 1080) ||
    info.height !== (wide ? 630 : 1080) ||
    data.length > 8000000
  )
    throw new ConflictException("Use a Studio image under 8 MB.");
  return { caption, alt: item.graphic.alt, jpeg: data };
}
