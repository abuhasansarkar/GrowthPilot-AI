"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import { plans } from "../../../../packages/contracts/billing";
import { jobPays } from "../business";
import { en } from "../en";
import { texts, type Install } from "../install";
import { Start } from "../start";
import css from "./landing.module.css";
import { More } from "./sections";
const t = en.home;
const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key]));
function Ticks({ items }: { items: readonly string[] }) {
  return (
    <ul className={css.ticks}>
      {items.map((name) => (
        <li key={name}>
          <Check size={17} strokeWidth={2.6} aria-hidden />
          {name}
        </li>
      ))}
    </ul>
  );
}
// The loading list of the harbor: everything that is on board of every plan.
export function Included({ site }: { site: Install }) {
  const i = t.included;
  return (
    <section>
      <div className={css.text}>
        <h2>{i.title}</h2>
        <p>{i.text}</p>
      </div>
      <div className={css.sheet}>
        {i.groups.map(([name, items]) => (
          <div key={name as string}>
            <h3>{name}</h3>
            <Ticks
              items={(items as readonly string[]).filter(
                (x) => site.letters || x !== "Emails to past customers",
              )}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
export function Prices({ site }: { site: Install }) {
  const { plansText, pricing } = texts(site);
  return (
    <section className={css.plans} id="pricing">
      <div className={css.text}>
        <h2>{t.plans}</h2>
        <p>{plansText}</p>
      </div>
      <div className={css.prices}>
        {(["solo", "agency"] as const).map((name) => (
          <div key={name} data-best={name === "solo" || undefined}>
            <h3>{name}</h3>
            <p className={css.price}>
              ${plans[name].price / 100} <small>{t.per}</small>
            </p>
            <p>{pricing.fits[name]}</p>
            <p className={css.credits}>
              {fill(t.credits, {
                credits: plans[name].credits,
                posts: plans[name].credits - 1,
              })}
            </p>
            <Start
              site={site}
              className={name === "solo" ? css.go! : css.solid!}
            />
          </div>
        ))}
        <Worth />
      </div>
      <div className={css.free}>
        <h3>{t.free.title}</h3>
        <Ticks items={t.free.items} />
        <More href="/pricing">{t.compare}</More>
      </div>
    </section>
  );
}
function Worth() {
  const w = t.worth;
  const [job, setJob] = useState(250);
  return (
    <div className={css.worth}>
      <h3>{w.title}</h3>
      <label htmlFor="job-value">
        {w.label}
        <output htmlFor="job-value">${job.toLocaleString("en-US")}</output>
        <input
          id="job-value"
          type="range"
          min={50}
          max={2000}
          step={50}
          value={job}
          aria-valuetext={"$" + job}
          onChange={(e) => setJob(Number(e.target.value))}
        />
      </label>
      <p className={css.answer} aria-live="polite">
        <b>{w.one}</b> {fill(w.months, { months: jobPays(job) })}
      </p>
      <p className={css.tiny}>{w.note}</p>
    </div>
  );
}
