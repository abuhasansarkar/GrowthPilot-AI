import { photoLimit } from "../../../packages/contracts/leads";
// Draws a picture from the camera smaller. That also drops the place and the
// time that the phone wrote into the file.
async function draw(file: File, sizes: readonly (readonly [number, number])[]) {
  const source = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  const canvas = document.createElement("canvas");
  return {
    steps: sizes.map(([side, quality]) => (type: "blob" | "url") => {
      const scale = Math.min(1, side / Math.max(source.width, source.height));
      canvas.width = Math.max(1, Math.round(source.width * scale));
      canvas.height = Math.max(1, Math.round(source.height * scale));
      const pen = canvas.getContext("2d")!;
      // A transparent picture becomes white instead of black.
      pen.fillStyle = "#fff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(source, 0, 0, canvas.width, canvas.height);
      return type === "url"
        ? canvas.toDataURL("image/jpeg", quality)
        : new Promise<Blob | null>((done) =>
            canvas.toBlob(done, "image/jpeg", quality),
          );
    }),
    close: () => source.close(),
  };
}
// For the public form, where a weak signal has to be enough.
export async function smaller(file: File) {
  const { steps, close } = await draw(file, [
    [1400, 0.8],
    [1200, 0.68],
    [900, 0.55],
  ]);
  try {
    for (const step of steps) {
      const url = step("url") as string,
        data = url.slice(url.indexOf(",") + 1);
      if (data.length <= photoLimit) return { url, data };
    }
    throw Error("The picture stays too large.");
  } finally {
    close();
  }
}
// For a post, in the size that the studio keeps.
export async function forPost(file: File) {
  const { steps, close } = await draw(file, [[1800, 0.88]]);
  try {
    const blob = await steps[0]!("blob");
    if (!(blob instanceof Blob)) throw Error("The picture could not be drawn.");
    return blob;
  } finally {
    close();
  }
}
