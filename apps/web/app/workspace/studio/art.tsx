import { useEffect, useState } from "react";
import { Button } from "../../../../../packages/ui/components/button";
import { sizes, type Graphic } from "../../../../../packages/contracts/studio";
// The server explains a problem of its own. Otherwise the file is the reason.
async function reason(r: Response, file: string) {
  if (r.status !== 409 && r.status !== 503) return file;
  const { message } = await r.json().catch(() => ({}));
  return typeof message === "string" ? message : later;
}
const later = "GrowthPilot did not answer. Try again in a moment.";
// Fetch reports a lost connection as a TypeError with a technical text.
const told = (e: unknown) =>
  e instanceof TypeError ? later : (e as Error).message;
function useRender(root: string, g: Graphic) {
  const [rendered, show] = useState<{ value: Graphic; src: string }>(),
    [problem, fail] = useState("");
  useEffect(() => {
    show(undefined);
    fail("");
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
        if (!r.ok)
          throw Error(await reason(r, "Check image, dimensions and alt text."));
        const blob = await r.blob();
        if (!controller.signal.aborted) {
          src = URL.createObjectURL(blob);
          show({ value: g, src });
          fail("");
        }
      } catch (e) {
        if (!controller.signal.aborted) fail(told(e));
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [g, root]);
  return { preview: rendered?.value === g ? rendered.src : "", problem };
}
export function Attached({ root, value }: { root: string; value: Graphic }) {
  const { preview, problem } = useRender(root, value);
  return preview ? (
    <img className="block w-full" src={preview} alt={value.alt} />
  ) : (
    <p className="copy">{problem || "Preparing the image…"}</p>
  );
}
function Variant({
  root,
  value,
  select,
}: {
  root: string;
  value: Graphic;
  select: (v: Graphic) => void;
}) {
  const { preview, problem } = useRender(root, value);
  return (
    <div className="inset stack tight min-w-0">
      <strong className="capitalize">
        {value.layout} · {sizes[value.layout].join(" × ")}
      </strong>
      {preview ? (
        <>
          <img
            src={preview}
            alt={value.layout + " preview · " + value.alt}
            className="w-full h-36 object-contain"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => select(value)}
          >
            Use {value.layout} crop
          </Button>
          <a
            className="link text-sm"
            href={preview}
            download={value.layout + ".png"}
          >
            Download {value.layout}
          </a>
        </>
      ) : (
        <p role="status">{problem || "Rendering…"}</p>
      )}
    </div>
  );
}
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
  const [variants, generate] = useState<Graphic[]>([]);
  const { preview, problem } = useRender(root, g);
  const [rights, confirm] = useState(false),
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
          await reason(
            result,
            "Upload failed. Use a static PNG, JPEG or WebP under 5 MB and 16 MP.",
          ),
        );
      const { id } = await result.json();
      set((prev) => ({ ...prev, [key]: id }));
    } catch (e) {
      fail(told(e));
    } finally {
      wait(false);
    }
  }
  const slider = (key: "x" | "y" | "zoom", label: string) => (
    <label>
      {label}
      <input
        type="range"
        min={key === "zoom" ? 1 : 0}
        max={key === "zoom" ? 3 : 100}
        step={key === "zoom" ? 0.1 : 1}
        value={g[key]}
        onChange={(e) => set({ ...g, [key]: Number(e.target.value) })}
      />
    </label>
  );
  return (
    <details className="card">
      <summary className="font-semibold">Graphics &amp; image rights</summary>
      <div className="stack mt-4">
        <label>
          <input
            type="checkbox"
            checked={rights}
            onChange={() => confirm(!rights)}
          />
          I have rights to use these images
        </label>
        <div className="fields">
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
        </div>
        {!rights && (
          <p className="hint">Confirm the image rights to upload files.</p>
        )}
        <label>
          Image alt text
          <input
            value={g.alt}
            maxLength={300}
            placeholder="Describe what the image shows"
            onChange={(e) => set({ ...g, alt: e.target.value })}
          />
        </label>
        <div className="row between items-end!">
          <div>
            <span className="mb-1.5 block text-[13.5px] font-semibold">
              Shape
            </span>
            <div className="segments">
              {(Object.keys(sizes) as Graphic["layout"][]).map((layout) => (
                <button
                  key={layout}
                  type="button"
                  aria-pressed={g.layout === layout}
                  onClick={() => set({ ...g, layout })}
                >
                  {layout[0]!.toUpperCase() + layout.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <label className="w-28">
            Brand color
            <input
              type="color"
              value={g.color}
              onChange={(e) => set({ ...g, color: e.target.value })}
            />
          </label>
        </div>
        {g.photo && (
          <div className="fields">
            {slider("zoom", "Crop zoom")}
            {slider("x", "Focus left to right")}
            {slider("y", "Focus top to bottom")}
          </div>
        )}
        {(error || problem) && (
          <p role="alert" className="banner bad">
            {error || problem}
          </p>
        )}
        {preview && <img className="shot" src={preview} alt={g.alt} />}
        {preview && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              generate(
                (Object.keys(sizes) as Graphic["layout"][]).map((layout) => ({
                  ...g,
                  layout,
                })),
              )
            }
          >
            Generate three sizes
          </Button>
        )}
        {variants.length > 0 &&
          variants.some((v) => JSON.stringify(v) === JSON.stringify(g)) && (
            <section className="stack tight" aria-label="Branded sizes">
              <p className="hint">
                Review the crop and alt text for each size. Only the selected
                version will be attached.
              </p>
              <div
                className="grid gap-3"
                style={{
                  gridTemplateColumns:
                    "repeat(auto-fit,minmax(min(100%,156px),1fr))",
                }}
              >
                {variants.map((v) => (
                  <Variant key={v.layout} root={root} value={v} select={set} />
                ))}
              </div>
            </section>
          )}
        <div className="row">
          {preview && (
            <>
              <Button disabled={busy} onClick={() => attach(g)}>
                Attach graphic
              </Button>
              <a
                className="btn-link"
                download={g.layout + ".png"}
                href={preview}
              >
                Download PNG
              </a>
            </>
          )}
          {value && (
            <Button variant="danger" onClick={() => attach(null)}>
              Remove graphic
            </Button>
          )}
        </div>
      </div>
    </details>
  );
}
