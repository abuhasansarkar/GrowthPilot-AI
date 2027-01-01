"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Camera, ImagePlus, Lightbulb, X } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import { day } from "../../../../../packages/contracts/planner";
import {
  photoChannels,
  type Options,
  type PhotoChannel,
  type PhotoPost,
} from "../../../../../packages/contracts/photo-post";
import {
  seasonNames,
  seasonOf,
  tradeOf,
  trades,
  withService,
  type TradeId,
} from "../../../../../packages/contracts/trades";
import { forPost } from "../../picture";
import { request } from "../../request";
import { ChannelIcon, Empty, Loading, PageHead, when } from "../ui";
import {
  InWorkspace,
  Messages,
  onSubmit,
  text,
  useResource,
  type Resource,
} from "../resource";
import css from "./photo-post.module.css";
type Photo = { url: string; blob: Blob };
export function PhotoPostScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Photo to post">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
function Workspace({ wid }: { wid: string }) {
  const page = useResource<Options>("/v1/workspaces/" + wid + "/photo-posts");
  const { data } = page;
  const ready = !!data?.sources.length && !!data.ctas.length;
  return (
    <main className="page">
      <PageHead title="Photo to post">
        Finished a job? Add one photo, or one from before and one from after.
        You get a post for each channel, ready for approval.
      </PageHead>
      <Messages {...page} retry={() => void page.load()} />
      {!data && !page.error && <Loading />}
      {data && !ready && (
        <Empty title="Confirm your service first" icon={Camera}>
          <p>
            Posts only name services you have confirmed and lead to a page of
            your own website. Scan the website in Brand Hub, then approve the
            service and the page for requests.
          </p>
          <Link
            className="btn-link primary"
            prefetch={false}
            href={"/workspace/brand/" + wid}
          >
            Open Brand Hub
          </Link>
        </Empty>
      )}
      {data && ready && <Maker wid={wid} page={{ ...page, data }} />}
    </main>
  );
}
function Maker({
  wid,
  page,
}: {
  wid: string;
  page: Resource<Options> & { data: Options };
}) {
  const { data, busy, run, mark, fail } = page,
    router = useRouter();
  const [source, choose] = useState(data.sources[0]!.id);
  const service = data.sources.find((s) => s.id === source)!.value;
  const [trade, pick] = useState<TradeId>(() =>
    tradeOf(data.service + " " + service),
  );
  const { captions, seasons } = trades[trade],
    season = seasonOf(Number(data.today.slice(5, 7)));
  const ideas = [...captions, seasons[season]!];
  const [title, name] = useState(() => withService(ideas[0]!.title, service)),
    [words, write] = useState(() => withService(ideas[0]!.text, service)),
    [used, use] = useState(0);
  const [photos, set] = useState<{ before?: Photo; after?: Photo }>({}),
    [reading, read] = useState(false),
    [list, select] = useState<PhotoChannel[]>(["Facebook", "Google Business"]),
    [date, plan] = useState(day(data.today, 1));
  const [saved, keep] = useState<Record<string, string>>({});
  // Pictures in memory are released with the page.
  const shown = useRef(photos);
  shown.current = photos;
  useEffect(
    () => () =>
      Object.values(shown.current).forEach(
        (p) => p && URL.revokeObjectURL(p.url),
      ),
    [],
  );
  function apply(i: number, offer = service, from = ideas) {
    use(i);
    name(withService(from[i]!.title, offer).slice(0, 100));
    write(withService(from[i]!.text, offer));
  }
  async function add(side: "before" | "after", file?: File) {
    if (!file) return;
    read(true);
    fail("");
    try {
      const blob = await forPost(file);
      mark(true);
      const next = { blob, url: URL.createObjectURL(blob) };
      set((now) => ({ ...now, [side]: next }));
    } catch {
      fail("This photo could not be opened. Use a JPEG, PNG or WebP photo.");
    } finally {
      read(false);
    }
  }
  const slot = (side: "before" | "after", label: string, hint: string) => {
    const photo = photos[side];
    return (
      <div className={css.slot}>
        {photo ? (
          <>
            <img src={photo.url} alt={label} />
            <button
              type="button"
              aria-label={"Remove " + label.toLowerCase()}
              onClick={() => {
                URL.revokeObjectURL(photo.url);
                set({ ...photos, [side]: undefined });
              }}
            >
              <X size={16} aria-hidden />
            </button>
          </>
        ) : (
          <label>
            <ImagePlus aria-hidden />
            {label}
            <small>{hint}</small>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={reading || busy}
              onChange={(e) => {
                void add(side, e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
    );
  };
  // In the order in which the server plans them, one on each day.
  const chosen = photoChannels.filter((c) => list.includes(c));
  const pair = !!photos.before && !!photos.after;
  const save = (f: FormData) => {
    if (!photos.after) return fail("Add the photo of the finished job.");
    if (!chosen.length) return fail("Choose at least one channel.");
    const post: PhotoPost = {
      source,
      cta: text(f, "cta"),
      channels: chosen,
      date,
      time: text(f, "time"),
      title,
      text: words,
      alt: text(f, "alt"),
      rights: true,
    };
    const body = new FormData();
    if (photos.before) body.append("photos", photos.before.blob, "before.jpg");
    body.append("photos", photos.after.blob, "after.jpg");
    body.append("post", JSON.stringify(post));
    void run(async () => {
      const response = await fetch("/v1/workspaces/" + wid + "/photo-posts", {
        method: "POST",
        body,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw Error(result?.message ?? "The posts were not saved. Try again.");
      return result as { id: string };
    }, "Drafts saved.").then((made) => {
      if (made) router.push("/workspace/studio/" + wid + "/" + made.id);
    });
  };
  // Apart from the form, so the unsaved post stays as it is.
  const note = (idea: { title: string; text: string }, tag: string) => {
    keep((now) => ({ ...now, [idea.title]: "Saving…" }));
    void request("/v1/workspaces/" + wid + "/ideas", {
      action: "create",
      title: idea.title,
      note: idea.text,
      tags: [tag],
    }).then(
      () => keep((now) => ({ ...now, [idea.title]: "Saved in Ideas" })),
      (e: Error) => keep((now) => ({ ...now, [idea.title]: e.message })),
    );
  };
  return (
    <form
      className="cols main-aside"
      onChange={() => mark(true)}
      onSubmit={onSubmit(save)}
    >
      <div className="stack">
        <section className="card stack">
          <h2>Photos of the job</h2>
          <div className={css.photos}>
            {slot("before", "Photo before", "Optional")}
            {slot("after", "Photo after", "Or the only photo you have")}
          </div>
          {reading && <p role="status">Preparing the photo…</p>}
          <label>
            Describe the photo for people who cannot see it
            <input
              name="alt"
              required
              maxLength={300}
              placeholder="A clean driveway in front of a brick house"
            />
          </label>
        </section>
        <section className="card stack">
          <h2>What the post says</h2>
          <div className="fields">
            <label>
              Service
              <select
                value={source}
                onChange={(e) => {
                  const next = data.sources.find(
                    (s) => s.id === e.target.value,
                  )!;
                  choose(next.id);
                  apply(used, next.value);
                }}
              >
                {data.sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Your trade
              <select
                value={trade}
                onChange={(e) => {
                  const next = e.target.value as TradeId;
                  pick(next);
                  apply(0, service, [
                    ...trades[next].captions,
                    trades[next].seasons[season]!,
                  ]);
                }}
              >
                {Object.entries(trades).map(([id, t]) => (
                  <option key={id} value={id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={css.ideas} role="group" aria-label="Text ideas">
            {ideas.map((idea, i) => (
              <button
                key={trade + i}
                type="button"
                aria-pressed={used === i}
                onClick={() => {
                  mark(true);
                  apply(i);
                }}
              >
                {withService(idea.title, service)}
              </button>
            ))}
          </div>
          <label>
            Title
            <input
              required
              maxLength={100}
              value={title}
              onChange={(e) => name(e.target.value)}
            />
          </label>
          <label>
            Text
            <textarea
              required
              rows={6}
              maxLength={2000}
              value={words}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <p className="hint">
            Leave out prices, numbers and promises. The studio refuses claims it
            cannot check.
          </p>
        </section>
        <section className="card stack">
          <h2>Where and when</h2>
          <fieldset className={css.channels}>
            <legend>Channels</legend>
            {photoChannels.map((c) => (
              <label key={c}>
                <input
                  type="checkbox"
                  checked={list.includes(c)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...list, c]
                        : list.filter((x) => x !== c),
                    )
                  }
                />
                <ChannelIcon name={c} small />
                {c}
              </label>
            ))}
          </fieldset>
          <div className="fields">
            <label>
              First post on
              <input
                type="date"
                required
                min={data.today}
                max={day(data.today, 365)}
                value={date}
                onChange={(e) => e.target.value && plan(e.target.value)}
              />
            </label>
            <label>
              Time
              <input name="time" type="time" required defaultValue="10:00" />
            </label>
            <label>
              Page for requests
              <select name="cta">
                {data.ctas.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            <input type="checkbox" required />
            These are my own photos. No face, house number or license plate is
            visible without permission.
          </label>
          <div className="row">
            <Button type="submit" disabled={busy || reading}>
              {busy ? "Saving…" : "Make the posts"}
              {!busy && <ArrowRight aria-hidden />}
            </Button>
            <span className="meta">
              {chosen.length === 1
                ? "Uses 1 credit."
                : "Uses " + chosen.length + " credits, one for each channel."}
            </span>
          </div>
        </section>
      </div>
      <aside className="stack">
        <section className="card stack sticky" aria-label="Preview">
          <h2>Preview</h2>
          <div className={css.picture}>
            {photos.before && (
              <figure>
                <img src={photos.before.url} alt="" />
                {pair && <figcaption>Before</figcaption>}
              </figure>
            )}
            {photos.after && (
              <figure>
                <img src={photos.after.url} alt="" />
                {pair && <figcaption>After</figcaption>}
              </figure>
            )}
            {!photos.before && !photos.after && (
              <p>
                <Camera aria-hidden />
                Your photo appears here
              </p>
            )}
          </div>
          <p className={css.words}>{words}</p>
          <ul className="divided">
            {chosen.map((c, i) => (
              <li key={c} className={"row " + css.slotline}>
                <ChannelIcon name={c} small />
                <span>{c}</span>
                <small className="meta">{when(day(date, i))}</small>
              </li>
            ))}
          </ul>
        </section>
        <section className="card stack" aria-label="Ideas for the season">
          <h2>
            <Lightbulb aria-hidden />
            Good topics in {seasonNames[season]}
          </h2>
          <ul className="divided">
            {[seasons[season]!, seasons[(season + 1) % 4]!].map((idea, i) => (
              <li key={idea.title} className="stack tight">
                <b>{idea.title}</b>
                <p>{idea.text}</p>
                {saved[idea.title] ? (
                  <span role="status" className="meta">
                    {saved[idea.title]}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="link justify-self-start"
                    onClick={() => note(idea, seasonNames[(season + i) % 4]!)}
                  >
                    {i
                      ? "Save for " + seasonNames[(season + 1) % 4]
                      : "Save idea"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </form>
  );
}
