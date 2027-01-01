"use client";
import { useEffect, useRef, useState } from "react";
import {
  Ban,
  CircleCheck,
  FileCheck2,
  FolderLock,
  MessageSquareText,
  PencilLine,
  Send,
  ShieldCheck,
} from "lucide-react";
import { platformIds, platforms } from "../../../../packages/contracts/website";
import { en } from "../en";
import type { Install } from "../install";
import { Start } from "../start";
import { ChannelIcon } from "../workspace/ui";
import css from "./landing.module.css";
const t = en.home;
// True from the moment a part of the element is on the screen.
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) => entry!.isIntersecting && setSeen(true),
      { threshold: 0.25 },
    );
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return [ref, seen || undefined] as const;
}
// Four loose pieces slide into one record while the page scrolls.
export function Recorded() {
  const r = t.record,
    icons = [PencilLine, MessageSquareText, Send, CircleCheck];
  return (
    <section className={css.record}>
      <div className={css.text}>
        <h2>{r.title}</h2>
        <p>{r.text}</p>
      </div>
      <div className={css.gather}>
        {r.scraps.map(([kind, text]) => (
          <div key={kind} className={css.scrap} aria-hidden>
            <span>{kind}</span>
            {text}
          </div>
        ))}
        <div className={css.history}>
          <div className={css.passhead}>
            <ChannelIcon name="Facebook" small />
            <b>{r.post}</b>
          </div>
          <ol>
            {r.history.map(([name, text], i) => {
              const Icon = icons[i]!;
              return (
                <li key={name}>
                  <Icon size={16} aria-hidden />
                  <b>{name}</b>
                  <span>{text}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
// Like the board in an airport. The status comes from the server and is never a promise.
export function Board({
  rows,
}: {
  rows: { name: string; label: string; status: string }[];
}) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const b = t.board,
    gets = b.gets as Record<string, string>;
  return (
    <div className={css.board} ref={ref} data-seen={seen}>
      <div className={css.boardhead} aria-hidden>
        {b.columns.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      {rows.map(({ name, label, status }, i) => (
        <div
          className={"channel " + css.flight}
          key={name}
          style={{ "--row": i } as React.CSSProperties}
        >
          <span className={css.flap}>
            <ChannelIcon name={name} />
            {label}
          </span>
          <span className={css.flap}>{gets[name]}</span>
          <span
            className={css.flap}
            data-on={status === "publishes" || undefined}
          >
            {status}
          </span>
        </div>
      ))}
      <p className={css.runs}>
        {b.websites}
        {platformIds.map((id) => (
          <span key={id}>
            <ChannelIcon name={platforms[id].name} />
            {platforms[id].name}
          </span>
        ))}
      </p>
    </div>
  );
}
export function Screens({ site }: { site: Install }) {
  const s = t.screens;
  const [who, setWho] = useState(0),
    [at, setAt] = useState(0);
  const list = s.for[who]!.tabs;
  const frame = useRef<HTMLDivElement>(null),
    tabs = useRef<HTMLDivElement>(null);
  const move = (to: number) => {
    const n = (to + list.length) % list.length;
    setAt(n);
    (tabs.current!.children[n] as HTMLElement).focus();
  };
  return (
    <section className={css.screens} id="inside">
      <div className={css.text}>
        <h2>{s.title}</h2>
        <p>{s.text}</p>
      </div>
      <div className={css.who} role="group" aria-label={s.choose}>
        <span aria-hidden>{s.choose}</span>
        {s.for.map(({ name }, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={i === who}
            onClick={() => {
              setWho(i);
              setAt(0);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        className={css.tabs}
        role="tablist"
        aria-label={s.title}
        ref={tabs}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") move(at + 1);
          if (e.key === "ArrowLeft") move(at - 1);
        }}
      >
        {list.map(([id, name], i) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={"tab-" + id}
            aria-controls={"screen-" + id}
            aria-selected={i === at}
            tabIndex={i === at ? 0 : -1}
            onClick={() => setAt(i)}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        className={css.space}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect(),
            el = frame.current!;
          el.style.setProperty(
            "--x",
            String((e.clientX - box.left) / box.width - 0.5),
          );
          el.style.setProperty(
            "--y",
            String((e.clientY - box.top) / box.height - 0.5),
          );
        }}
        onPointerLeave={() => {
          frame.current!.style.setProperty("--x", "0");
          frame.current!.style.setProperty("--y", "0");
        }}
      >
        <div className={css.frame} ref={frame}>
          {list.map(([id, name, about], i) => {
            // The screens behind the chosen one stay visible as a fan.
            const depth = (i - at + list.length) % list.length;
            return (
              <figure
                key={id}
                id={"screen-" + id}
                role="tabpanel"
                aria-labelledby={"tab-" + id}
                aria-hidden={depth > 0 || undefined}
                style={{ "--depth": depth } as React.CSSProperties}
                data-front={depth === 0 || undefined}
              >
                <picture>
                  <source
                    media="(max-width: 700px)"
                    srcSet={`/screens/${id}-phone.webp`}
                  />
                  <img
                    src={`/screens/${id}.webp`}
                    alt={name + ". " + about}
                    loading="lazy"
                    width={1440}
                    height={900}
                  />
                </picture>
              </figure>
            );
          })}
        </div>
      </div>
      <div className={css.about}>
        <p>{list[at]![2]}</p>
        <Start site={site} className={css.solid!} />
      </div>
    </section>
  );
}
export function Rules() {
  const r = t.rules,
    icons = [Ban, FileCheck2, ShieldCheck, FolderLock];
  return (
    <section className={css.rules}>
      <div className={css.inner}>
        <div className={css.text}>
          <h2>{r.title}</h2>
          <p>{r.text}</p>
        </div>
        <ul>
          {r.items.map(([name, text], i) => {
            const Icon = icons[i]!;
            return (
              <li key={name}>
                <Icon size={26} strokeWidth={1.8} aria-hidden />
                <h3>{name}</h3>
                <p>{text}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
// The last plane follows the scroll along its line.
export function Last({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className={css.last}>
      <svg
        viewBox="0 0 1200 420"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden
      >
        <path
          className={css.route}
          d="M-40 392C260 404 560 396 650 300S770 24 905 92s20 226-88 160S930 40 1250 20"
        />
        <g className={css.plane}>
          <path d="M34 0-30-26-16 0z" fill="#fffdf6" />
          <path d="M34 0-16 0-22 15z" fill="#e5603c" />
          <path d="M34 0-22 15-34 30z" fill="#e6ece4" />
        </g>
      </svg>
      <div className={css.inner}>
        <h2>{title}</h2>
        <p>{t.lastText}</p>
        {children}
      </div>
    </section>
  );
}
export function More({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a className={css.more} href={href}>
      {children}
    </a>
  );
}
