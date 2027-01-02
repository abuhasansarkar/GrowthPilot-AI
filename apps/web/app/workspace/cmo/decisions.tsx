"use client";
import { ClipboardCheck } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  metrics,
  show,
  type DecisionView,
} from "../../../../../packages/contracts/strategy";
import { useWhen } from "../shell";
import { Empty, Pill, readable } from "../ui";
import { onSubmit, text } from "../resource";
import type { Panel } from "./screen";
import css from "./cmo.module.css";
export const results = {
  worked: ["Worked", "good"],
  mixed: ["Mixed", "warn"],
  failed: ["Did not work", "bad"],
} as const;
const scale = ["specific", "factual", "useful"] as const;
export function Decisions(panel: Panel) {
  const { data } = panel,
    { gate } = data;
  return (
    <>
      <section className="card stack" aria-labelledby="quality-title">
        <h2 id="quality-title">Recommendation quality</h2>
        <p>
          {gate.passed
            ? "The quality gate is passed."
            : gate.scored +
              " of " +
              gate.needed +
              " ratings collected. AI explanations stay off until each median reaches 4."}
        </p>
        <dl className={css.evidence}>
          {scale.map((key) => (
            <div key={key}>
              <dt>{key[0]!.toUpperCase() + key.slice(1)}, median</dt>
              <dd>{gate.medians[key] ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
      {!data.decisions.length && (
        <Empty title="No decision yet" icon={ClipboardCheck}>
          <p>Accept or dismiss a recommendation under This week.</p>
        </Empty>
      )}
      <ul className={"stack " + css.advice}>
        {data.decisions.map((d) => (
          <Row key={d.id} d={d} panel={panel} />
        ))}
      </ul>
    </>
  );
}
function Row({ d, panel }: { d: DecisionView; panel: Panel }) {
  const { data, busy, send, mark, version } = panel,
    when = useWhen();
  const { advice } = d,
    { metric } = advice;
  const due = !d.review || d.review <= data.today;
  const latest = d.outcome ? d.measured : d.now;
  return (
    <li className="card stack">
      <div className="row between">
        <h3>{advice.title}</h3>
        {d.outcome ? (
          <Pill tone={results[d.outcome][1]}>{results[d.outcome][0]}</Pill>
        ) : (
          <Pill tone={d.state === "accepted" ? "info" : "plain"}>
            {d.state === "accepted" ? "In progress" : "Dismissed"}
          </Pill>
        )}
      </div>
      <p className="meta">
        Decided {when(d.at)}
        {d.review && " · Check on " + readable(d.review)}
      </p>
      {d.note && <p>{d.note}</p>}
      <dl className={css.evidence} aria-label="Evidence at the time">
        {advice.evidence.map((e) => (
          <div key={e.label}>
            <dt>{e.label}</dt>
            <dd>{e.value}</dd>
          </div>
        ))}
      </dl>
      {metric && d.baseline && d.state === "accepted" && (
        <p>
          <b>{metrics[metric].label}:</b> {show(metric, d.baseline.value)} in
          the {d.baseline.days} days before, {show(metric, latest)} since the
          decision{d.outcome ? "" : " so far"}. Other things can change this
          number too.
        </p>
      )}
      {d.state === "accepted" && !d.outcome && due && (
        <form
          key={"o" + version}
          className="inset stack"
          onChange={() => mark(true)}
          onSubmit={onSubmit(
            (f) =>
              void send(
                {
                  action: "outcome",
                  id: d.id,
                  revision: d.revision,
                  outcome: text(f, "outcome"),
                  note: text(f, "note"),
                },
                "Result recorded.",
              ),
          )}
        >
          <div className="fields">
            <label>
              Did it work?
              <select name="outcome">
                {(Object.keys(results) as (keyof typeof results)[]).map((k) => (
                  <option key={k} value={k}>
                    {results[k][0]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              What did you learn?
              <input name="note" maxLength={200} required />
            </label>
          </div>
          <div>
            <Button type="submit" disabled={busy}>
              Record result
            </Button>
          </div>
        </form>
      )}
      <details className="more">
        <summary>
          {d.score
            ? "Your rating: " + scale.map((k) => d.score![k]).join(", ")
            : "Rate this recommendation"}
        </summary>
        <form
          key={"s" + version}
          className="stack"
          onChange={() => mark(true)}
          onSubmit={onSubmit(
            (f) =>
              void send(
                {
                  action: "score",
                  id: d.id,
                  revision: d.revision,
                  score: Object.fromEntries(
                    scale.map((k) => [k, Number(text(f, k))]),
                  ),
                },
                "Rating saved.",
              ),
          )}
        >
          <div className="fields">
            {scale.map((k) => (
              <label key={k}>
                {k[0]!.toUpperCase() + k.slice(1)}
                <select name={k} defaultValue={d.score?.[k] ?? 3}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                      {n === 1 ? " · Poor" : n === 5 ? " · Excellent" : ""}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div>
            <Button type="submit" variant="outline" disabled={busy}>
              Save rating
            </Button>
          </div>
        </form>
      </details>
    </li>
  );
}
