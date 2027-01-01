"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  Check,
  CircleCheck,
  CirclePause,
  Hourglass,
  Pause,
  PencilLine,
  Play,
} from "lucide-react";
import { sayBusiness, type Business } from "../business";
import { en } from "../en";
import type { Install } from "../install";
import { Start } from "../start";
import { channels } from "../../../../packages/contracts/planner";
import { ChannelIcon } from "../workspace/ui";
import type { World } from "./world";
import css from "./landing.module.css";
const t = en.home;
type Scene = RefObject<World | null>;
const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key]));
export function Story({
  site,
  title,
  intro,
  business,
  change,
}: {
  site: Install;
  title: string;
  intro: string;
  business: Business;
  change: (next: Business) => void;
}) {
  const root = useRef<HTMLElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    tag = useRef<HTMLSpanElement>(null),
    world = useRef<World | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const picture = canvas.current!,
      steps = [...root.current!.querySelectorAll("[data-step]")];
    let gone = false,
      raf = 0;
    const follow = () => {
      raf = 0;
      // A phone shows the harbor above the panel, so the camera rests when the
      // panel reaches the lower edge. On a wide screen it rests in the middle.
      const narrow = innerWidth <= 860,
        middle = narrow ? innerHeight - 14 : innerHeight / 2,
        at = steps.map((s) => {
          const box = s.getBoundingClientRect();
          return narrow ? box.bottom : box.top + box.height / 2;
        });
      let p = 0;
      for (let i = 0; i < at.length - 1; i++)
        if (at[i]! <= middle)
          p = i + Math.min(1, (middle - at[i]!) / (at[i + 1]! - at[i]!));
      const spare = steps[0]!.clientHeight - innerHeight;
      world.current?.scroll(
        p,
        narrow ? Math.min(1, scrollY / Math.max(1, spare)) : 0,
      );
    };
    const scroll = () => {
      raf ||= requestAnimationFrame(follow);
    };
    const point = (e: PointerEvent) =>
      world.current?.pointer(
        (e.clientX / innerWidth) * 2 - 1,
        (e.clientY / innerHeight) * 2 - 1,
      );
    const size = new ResizeObserver(() => world.current?.resize());
    const seen = new IntersectionObserver(([entry]) =>
      world.current?.visible(entry!.isIntersecting),
    );
    const lost = () => setReady(false),
      back = () => setReady(true);
    // The still picture stays when the visitor saves data or the browser has no WebGL.
    const saves = (navigator as { connection?: { saveData?: boolean } })
      .connection?.saveData;
    const load = async () => {
      if (saves || !document.createElement("canvas").getContext("webgl2"))
        return;
      const { createWorld } = await import("./world");
      if (gone) return;
      try {
        world.current = createWorld(picture, {
          still: matchMedia("(prefers-reduced-motion: reduce)").matches,
          onReady: () => setReady(true),
          onAnchor(x, y, shown) {
            const el = tag.current;
            if (!el) return;
            el.style.opacity = shown ? "1" : "0";
            el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
          },
        });
      } catch {
        return;
      }
      follow();
      size.observe(picture);
      seen.observe(picture);
      addEventListener("scroll", scroll, { passive: true });
      addEventListener("pointermove", point, { passive: true });
      // Some phones take the graphics memory back while the page is open.
      picture.addEventListener("webglcontextlost", lost);
      picture.addEventListener("webglcontextrestored", back);
    };
    void load();
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      size.disconnect();
      seen.disconnect();
      removeEventListener("scroll", scroll);
      removeEventListener("pointermove", point);
      picture.removeEventListener("webglcontextlost", lost);
      picture.removeEventListener("webglcontextrestored", back);
      world.current?.dispose();
      world.current = null;
    };
  }, []);
  return (
    <section className={css.story} ref={root} aria-label="GrowthPilot">
      <div className={css.stage} data-ready={ready || undefined}>
        <picture>
          <source media="(max-aspect-ratio: 1/1)" srcSet="/harbor-tall.webp" />
          <img src="/harbor-wide.webp" alt={t.scene} fetchPriority="high" />
        </picture>
        <canvas ref={canvas} aria-hidden />
        <span className={css.tag} ref={tag} aria-hidden>
          {t.sample.held}
        </span>
      </div>
      <div className={css.track}>
        <div className={css.first} data-step>
          <div className={css.copy}>
            <h1>{title}</h1>
            <p className={css.lead}>{intro}</p>
            <div className={css.actions}>
              <Start site={site} className={css.go!} />
              <a className={css.quiet} href="#how">
                {t.plan.title}
              </a>
            </div>
            <div className={css.note}>
              <p>{t.trial}</p>
              <ul className={css.logos} aria-label={t.logos}>
                {channels.map((name) => (
                  <li key={name}>
                    <ChannelIcon name={name} />
                    <span className="sr-only">{name}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <Sample world={world} site={site} />
        </div>
        <div id="how" className={css.steps}>
          <Step number={1} {...t.plan}>
            <Plan site={site} business={business} change={change} />
          </Step>
          <Step number={2} {...t.approve}>
            <Approve world={world} />
          </Step>
          <Step number={3} {...t.schedule}>
            <Schedule world={world} />
          </Step>
          <Step number={4} {...t.measure}>
            <Measure />
          </Step>
        </div>
      </div>
    </section>
  );
}
function Step({
  number,
  title,
  text,
  children,
}: {
  number: number;
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className={css.step}>
      <article className={css.panel} data-step>
        <span className={css.count}>
          Step {number} of 4
          <i
            aria-hidden
            style={{ "--done": number / 4 } as React.CSSProperties}
          />
        </span>
        <h2>{title}</h2>
        <p>{text}</p>
        {children}
      </article>
    </div>
  );
}
function Status({
  good,
  children,
}: {
  good: boolean;
  children: React.ReactNode;
}) {
  const Icon = good ? CircleCheck : Hourglass;
  return (
    <span className={css.status} data-good={good || undefined}>
      <Icon size={14} aria-hidden /> {children}
    </span>
  );
}
function Sample({ world, site }: { world: Scene; site: Install }) {
  const s = t.sample;
  const [at, setAt] = useState(0),
    [edits, setEdits] = useState(0),
    [sent, setSent] = useState(false),
    [note, setNote] = useState("");
  const main = useRef<HTMLButtonElement>(null),
    used = useRef(false);
  // The button that was pressed is gone, so the focus goes to the one in its place.
  useEffect(() => {
    if (used.current) main.current?.focus({ preventScroll: true });
    used.current = true;
  }, [sent]);
  const post = s.posts[at]!,
    last = at === s.posts.length - 1,
    version = post.version + edits;
  function approve() {
    setSent(true);
    setNote(last ? s.done : fill(s.left, { when: post.when }));
    world.current?.signal("first", "cleared");
    world.current?.launch(at);
  }
  function change() {
    setEdits(edits + 1);
    setNote(fill(s.redo, { old: version, new: version + 1 }));
    world.current?.refold(at);
  }
  function next() {
    setSent(false);
    setNote("");
    setEdits(0);
    setAt(last ? 0 : at + 1);
    world.current?.signal("first", "held");
    if (last) world.current?.reset();
  }
  return (
    <section className={css.pass} aria-label={s.title}>
      <div className={css.ticket}>
        <div className={css.post}>
          <div className={css.passhead}>
            <ChannelIcon name={post.channel} small />
            <b>{post.channel}</b>
            <span>{post.when}</span>
          </div>
          <p key={version + post.channel} className={css.words}>
            {edits % 2 ? post.revised : post.text}
          </p>
          <div className={css.passfoot}>
            <Status good={sent}>{sent ? s.approved : s.waiting}</Status>
            <span>
              {s.version} {version}
            </span>
          </div>
        </div>
        <div className={css.stub}>
          {sent ? (
            <>
              <span className={css.stamp} aria-hidden>
                {s.approved}
              </span>
              <button
                type="button"
                className={css.change}
                onClick={next}
                ref={main}
              >
                {last ? s.again : s.next}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={css.yes}
                onClick={approve}
                ref={main}
              >
                <Check size={17} aria-hidden /> {s.approve}
              </button>
              <button type="button" className={css.change} onClick={change}>
                {s.change}
              </button>
            </>
          )}
        </div>
      </div>
      <p className={css.result} role="status">
        {note || s.hint}
      </p>
      {sent && last && (
        <p className={css.turn}>
          {s.turn} <Start site={site} className={css.go!} />
        </p>
      )}
    </section>
  );
}
// The plan follows every letter that the visitor types.
function Plan({
  site,
  business,
  change,
}: {
  site: Install;
  business: Business;
  change: (next: Business) => void;
}) {
  const p = t.plan,
    shown = business.service.trim()
      ? business
      : { ...p.example, ...(business.city.trim() && { city: business.city }) };
  return (
    <>
      <div className={css.try}>
        {(["service", "city"] as const).map((field) => (
          <label key={field}>
            {p[field]}
            <input
              value={business[field]}
              maxLength={field === "service" ? 60 : 40}
              autoComplete={field === "city" ? "address-level2" : "off"}
              placeholder={p.example[field]}
              onChange={(e) => change({ ...business, [field]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <table className={css.weeks}>
        <caption className="sr-only">{p.result}</caption>
        <tbody>
          {p.weeks.flatMap((week, i) =>
            week.map(([channel, name], j) => (
              <tr key={i + "-" + j}>
                {j === 0 && (
                  <th scope="rowgroup" rowSpan={2}>
                    {p.week} {i + 1}
                  </th>
                )}
                <td>
                  <ChannelIcon name={channel!} small />
                  <span className="sr-only">{channel}: </span>
                  {sayBusiness(name!, shown)}
                </td>
                <td>{p.days[j]}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>
      <p className={css.hint}>{p.note}</p>
      <Start site={site} className={css.solid!} />
    </>
  );
}
function Approve({ world }: { world: Scene }) {
  const a = t.approve;
  const [text, setText] = useState(a.post),
    [approved, setApproved] = useState({ text: a.post, version: 3 });
  const good = text === approved.text,
    version = good ? approved.version : approved.version + 1;
  useEffect(() => {
    world.current?.signal("approve", good ? "cleared" : "held");
  }, [good, world]);
  return (
    <div className={css.demo}>
      <label htmlFor="try-edit">
        <PencilLine size={15} aria-hidden /> {a.label}
      </label>
      <textarea
        id="try-edit"
        rows={3}
        maxLength={400}
        value={text}
        onChange={(e) => setText(e.target.value)}
        data-good={good || undefined}
      />
      <p role="status" className={css.verdict} data-good={good || undefined}>
        {good ? (
          <CircleCheck size={17} aria-hidden />
        ) : (
          <Hourglass size={17} aria-hidden />
        )}
        {fill(good ? a.approved : a.lost, { v: version })}
      </p>
      <button
        type="button"
        className={css.yes}
        disabled={good || !text.trim()}
        onClick={() => setApproved({ text, version })}
      >
        <Check size={17} aria-hidden />
        {fill(a.button, { v: version })}
      </button>
    </div>
  );
}
function Schedule({ world }: { world: Scene }) {
  const s = t.schedule;
  const [paused, setPaused] = useState(false);
  return (
    <div className={css.demo}>
      <div className={css.bar}>
        <b>{s.next}</b>
        <button
          type="button"
          className={css.change}
          onClick={() => {
            setPaused(!paused);
            world.current?.hold(!paused);
          }}
        >
          {paused ? (
            <Play size={15} aria-hidden />
          ) : (
            <Pause size={15} aria-hidden />
          )}
          {paused ? s.resume : s.pause}
        </button>
      </div>
      <ul className={css.queue}>
        {s.items.map(([channel, name, when]) => (
          <li key={name}>
            <ChannelIcon name={channel!} small />
            <b>
              <span className="sr-only">{channel}: </span>
              {name}
            </b>
            <span>{when}</span>
            <span className={css.status} data-good={!paused || undefined}>
              {paused ? (
                <CirclePause size={14} aria-hidden />
              ) : (
                <CircleCheck size={14} aria-hidden />
              )}{" "}
              {paused ? s.paused : s.ready}
            </span>
          </li>
        ))}
      </ul>
      <p role="status" className={css.hint}>
        {paused ? s.stopped : s.running}
      </p>
    </div>
  );
}
function Measure() {
  const m = t.measure,
    most = Math.max(...m.rows.map((r) => r[3] as number));
  return (
    <div className={css.demo}>
      <div className={css.bar}>
        <b>{m.caption}</b>
        <span className={css.hint}>{m.note}</span>
      </div>
      <table className={css.bars}>
        <thead>
          <tr>
            {m.columns.map((name) => (
              <th scope="col" key={name}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {m.rows.map(([channel, name, visits, quotes]) => (
            <tr key={name}>
              <th scope="row">
                <ChannelIcon name={channel as string} small />
                <span className="sr-only">{channel}: </span>
                {name}
              </th>
              <td>{visits}</td>
              <td>
                <span>
                  <i
                    aria-hidden
                    style={{ width: `${((quotes as number) / most) * 82}%` }}
                  />
                  {quotes}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
