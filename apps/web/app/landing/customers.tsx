"use client";
import { BellRing, CircleCheck, ImageIcon, Star } from "lucide-react";
import { en } from "../en";
import type { Install } from "../install";
import { Start } from "../start";
import { ChannelIcon } from "../workspace/ui";
import css from "./landing.module.css";
const t = en.home.customers;
// What the owner sees at each station. The words come from the product.
const scenes: Record<string, () => React.ReactNode> = {
  ask: () => (
    <>
      <dl className={css.asked}>
        {t.ask.rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <span className={css.chip}>
        <ImageIcon size={14} aria-hidden /> {t.ask.photo}
      </span>
      <span className={css.chip}>
        <ChannelIcon name="Facebook" small /> {t.ask.found}
      </span>
    </>
  ),
  alert: () => (
    <>
      <div className={css.push}>
        <BellRing size={18} aria-hidden />
        <b>{t.alert.title}</b>
        <span>{t.alert.text}</span>
      </div>
      <p className={css.tiny}>{t.alert.label}</p>
      <div className={css.after}>
        {t.alert.after.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
    </>
  ),
  won: () => (
    <>
      <span className={css.status} data-good>
        <CircleCheck size={14} aria-hidden /> {t.won.state}
      </span>
      <strong className={css.sum}>{t.won.value}</strong>
      <span className={css.chip}>
        <ChannelIcon name="Facebook" small /> {t.won.from}
      </span>
    </>
  ),
  review: () => (
    <>
      <p className={css.bubble}>{t.review.text}</p>
      <span className={css.chip}>
        <Star size={14} aria-hidden /> {t.review.action}
      </span>
    </>
  ),
  return: () => (
    <div className={css.letter}>
      <b>{t.return.subject}</b>
      <p>{t.return.text}</p>
      <u>{t.return.stop}</u>
    </div>
  ),
};
// One request crosses the bay, like the paper boats in the harbor.
export function Customers({ site }: { site: Install }) {
  // A server that may not write to past customers does not offer it.
  const steps = t.steps.filter((s) => s.id !== "return" || site.letters);
  return (
    <section className={css.tide} id="customers">
      <div className={css.inner}>
        <div className={css.text}>
          <h2>{t.title}</h2>
          <p>{t.text}</p>
        </div>
        <div
          className={css.crossing}
          style={{ "--count": steps.length } as React.CSSProperties}
        >
          <svg viewBox="0 0 64 44" className={css.boat} aria-hidden>
            <path d="M33 2 20 27h26z" fill="#8ff0b6" />
            <path d="M33 2 46 27H33z" fill="#4cc985" />
            <path d="M2 20l13 20h34l13-20-16 7H18z" fill="#fffdf6" />
            <path d="M2 20l13 20 3-13zM62 20 49 40l-3-13z" fill="#a7c4b7" />
          </svg>
          <ol className={css.stations}>
            {steps.map(({ id, when, title, text }) => (
              <li key={id}>
                <b className={css.when}>{when}</b>
                <div className={css.scene}>{scenes[id]!()}</div>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
        <p className={css.tiny}>{t.note}</p>
        <div className={css.proof}>
          <p>
            <strong>{t.proof.value}</strong> {t.proof.text}{" "}
            <a href={t.proof.url} target="_blank" rel="noreferrer">
              {t.proof.source}
            </a>
          </p>
          <Start site={site} className={css.solid!} />
        </div>
      </div>
    </section>
  );
}
