import sharp from "sharp";
import { ConflictException } from "@nestjs/common";
import { googleProblem } from "../contracts/google";
import { body, type Item } from "../contracts/studio";
// A standard post. The tracked link sits in the button, not in the text.
export async function prepareGoogle(item: Item, png?: Uint8Array) {
  const problem = googleProblem(item);
  if (problem) throw new ConflictException(problem);
  const text = {
    caption: body(item),
    button: "LEARN_MORE",
    url: item.cta,
  };
  if (!item.graphic) return { ...text, alt: "", jpeg: Buffer.alloc(0) };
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
  return { ...text, alt: item.graphic.alt, jpeg: data };
}
