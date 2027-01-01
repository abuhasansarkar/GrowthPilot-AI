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
// The letters are drawn as lines, because a server may have no fonts.
const letters: Record<string, string> = {
  A: "M0 14 5 0l5 14M2 9h6",
  B: "M0 0v14h6a3.5 3.5 0 0 0 0-7H0h5.5a3.5 3.5 0 0 0 0-7H0",
  E: "M9 0H0v14h9M0 7h7",
  F: "M9 0H0v14M0 7h7",
  O: "M5 0a5 5 0 0 1 5 5v4a5 5 0 0 1-10 0V5a5 5 0 0 1 5-5",
  R: "M0 14V0h6a3.75 3.75 0 0 1 0 7.5H0M5 7.5 10 14",
  T: "M0 0h10M5 0v14",
};
function label(word: string) {
  const width = word.length * 15 + 19;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 4}" height="128" viewBox="0 0 ${width} 32"><rect width="${width}" height="32" rx="9" fill="#0d2b2f" fill-opacity=".82"/><g fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${[
      ...word,
    ]
      .map(
        (l, i) =>
          `<path transform="translate(${12 + i * 15} 9)" d="${letters[l]}"/>`,
      )
      .join("")}</g></svg>`,
  );
}
// Two photos side by side. The shape matches the picture area of a square post,
// so nothing is cut off later.
export async function beforeAfter(before: Buffer, after: Buffer) {
  const width = 1800,
    height = 1620,
    half = (width - 12) / 2;
  const side = (data: Buffer) =>
    normalizeImage(data).then((image) =>
      sharp(image).resize(half, height, { fit: "cover" }).png().toBuffer(),
    );
  const [left, right] = await Promise.all([side(before), side(after)]);
  return sharp({
    create: { width, height, channels: 3, background: "#ffffff" },
  })
    .composite([
      { input: left, left: 0, top: 0 },
      { input: right, left: half + 12, top: 0 },
      { input: label("BEFORE"), left: 36, top: height - 164 },
      { input: label("AFTER"), left: half + 48, top: height - 164 },
    ])
    .png()
    .toBuffer();
}
