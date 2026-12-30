import sharp from "sharp";
import { sizes, type Graphic } from "../contracts/studio";
export async function normalizeImage(data: Buffer) {
  const input = sharp(data, { limitInputPixels: 16000000, failOn: "warning" });
  const meta = await input.metadata();
  if (!["jpeg", "png", "webp"].includes(meta.format) || (meta.pages ?? 1) !== 1)
    throw Error("Unsupported image");
  return input
    .rotate()
    .resize({
      width: 1800,
      height: 1800,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();
}
// A small logo for a report header. The original file is not kept.
export async function normalizeLogo(data: Buffer) {
  return sharp(await normalizeImage(data))
    .resize({
      width: 360,
      height: 120,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png({ palette: true })
    .toBuffer();
}
export async function renderGraphic(
  g: Graphic,
  photo: Uint8Array,
  logo?: Uint8Array,
) {
  const [width, height] = sizes[g.layout];
  const band = Math.round(height * 0.1);
  const meta = await sharp(photo).metadata();
  const scale =
    Math.max(width / meta.width, (height - band) / meta.height) * g.zoom;
  const w = Math.max(1, Math.floor(width / scale)),
    h = Math.max(1, Math.floor((height - band) / scale));
  const image = sharp(photo)
    .extract({
      left: Math.round(((meta.width - w) * g.x) / 100),
      top: Math.round(((meta.height - h) * g.y) / 100),
      width: w,
      height: h,
    })
    .resize(width, height - band, { fit: "fill" })
    .extend({ bottom: band, background: g.color });
  if (logo)
    image.composite([
      {
        input: await sharp(logo)
          .resize(210, band - 12, { fit: "contain", background: "#00000000" })
          .png()
          .toBuffer(),
        left: 25,
        top: height - band + 6,
      },
    ]);
  return image.png().toBuffer();
}
