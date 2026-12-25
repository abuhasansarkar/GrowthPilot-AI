import { useEffect, useState } from "react";
import { Button } from "../../../../../packages/ui/components/button";
import { sizes, type Graphic } from "../../../../../packages/contracts/studio";
export function Artwork({
  root,
  value,
  start,
  attach,
}: {
  root: string;
  value: Graphic | null;
  start: Graphic["layout"];
  attach: (image: Graphic | null) => void;
}) {
  const [g, set] = useState<Graphic>(
    value ?? {
      photo: "",
      logo: null,
      layout: start,
      x: 50,
      y: 50,
      zoom: 1,
      alt: "",
      color: "#127263",
    },
  );
  const [rights, confirm] = useState(false),
    [preview, show] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function upload(file: File, key: "photo" | "logo") {
    if (!rights) return;
    wait(true);
    fail("");
    try {
      const data = new FormData();
      data.set("image", file);
      data.set("rights", "true");
      const result = await fetch(root + "/assets", {
        method: "POST",
        body: data,
      });
      if (!result.ok)
        throw Error(
          "Upload failed. Use a static PNG, JPEG or WebP under 5 MB and 16 MP.",
        );
      const { id } = await result.json();
      set((prev) => ({ ...prev, [key]: id }));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    show("");
    if (!g.photo || !g.alt.trim()) return;
    const controller = new AbortController();
    let src = "";
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(root + "/render", {
          method: "POST",
          body: JSON.stringify(g),
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
        });
        if (!r.ok) throw Error();
        const blob = await r.blob();
        if (!controller.signal.aborted) {
          src = URL.createObjectURL(blob);
          show(src);
          fail("");
        }
      } catch {
        if (!controller.signal.aborted)
          fail("Check image, dimensions and alt text.");
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [g, root]);
  return (
    <details>
      <summary>Graphics &amp; image rights</summary>
      <label>
        <input
          type="checkbox"
          checked={rights}
          onChange={() => confirm(!rights)}
        />{" "}
        I have rights to use these images
      </label>
      {(["photo", "logo"] as const).map((key) => (
        <label key={key}>
          Upload {key}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={!rights || busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f, key);
            }}
          />
        </label>
      ))}
      <label>
        Image alt text
        <input
          value={g.alt}
          maxLength={300}
          onChange={(e) => set({ ...g, alt: e.target.value })}
        />
      </label>
      <label>
        Brand color
        <input
          type="color"
          value={g.color}
          onChange={(e) => set({ ...g, color: e.target.value })}
        />
      </label>
      {(["x", "y", "zoom"] as const).map((k) => (
        <label key={k}>
          {k === "zoom" ? "Crop zoom" : "Focal " + k}
          <input
            type="range"
            min={k === "zoom" ? 1 : 0}
            max={k === "zoom" ? 3 : 100}
            step={k === "zoom" ? 0.1 : 1}
            value={g[k]}
            onChange={(e) => set({ ...g, [k]: Number(e.target.value) })}
          />
        </label>
      ))}
      <div className="tools">
        {(Object.keys(sizes) as Graphic["layout"][]).map((layout) => (
          <Button
            key={layout}
            variant={g.layout === layout ? "default" : "outline"}
            onClick={() => set({ ...g, layout })}
          >
            {layout[0]!.toUpperCase() + layout.slice(1)}
          </Button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <img src={preview} alt={g.alt} />
          <div className="tools">
            <a download={g.layout + ".png"} href={preview}>
              Download PNG
            </a>
            <Button disabled={busy} onClick={() => attach(g)}>
              Attach graphic
            </Button>
          </div>
        </>
      )}
      {value && (
        <Button variant="outline" onClick={() => attach(null)}>
          Remove graphic
        </Button>
      )}
    </details>
  );
}
