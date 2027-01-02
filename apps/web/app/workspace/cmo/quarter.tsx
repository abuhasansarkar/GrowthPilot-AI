"use client";
import { useState } from "react";
import { CalendarRange, Printer } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import { sourceLabel } from "../../../../../packages/contracts/customer-sources";
import {
  moveQuarter,
  quarterName,
  type QuarterView,
} from "../../../../../packages/contracts/quarter";
import {
  metrics,
  show,
  usd,
  verdicts,
} from "../../../../../packages/contracts/strategy";
import { useShell } from "../shell";
import { Empty, Loading, monthName, Pill, readable } from "../ui";
import { Messages, onSubmit, text, useResource } from "../resource";
import { results } from "./decisions";
import { states } from "./plans";
import type { Panel } from "./screen";
import { Stepper } from "./stepper";
const dash = (n: number | null) => (n === null ? "—" : usd(n));
const answers = [
  ["keep", "What worked and stays?"],
  ["stop", "What will you stop?"],
  ["start", "What will you start next?"],
] as const;
export function Quarter({ wid, load }: Panel) {
  const { guard } = useShell();
  const [chosen, choose] = useState("");
  const base = "/v1/workspaces/" + wid + "/strategy/review";
  const view = useResource<QuarterView>(
    base + (chosen ? "?quarter=" + chosen : ""),
  );
  const { data } = view;
  const shown = chosen || data?.quarter;
  const ready = data && data.quarter === shown;
  const go = (by: number) => () => {
    if (guard.current && !confirm(guard.current)) return;
    view.clear();
    choose(moveQuarter(shown!, by));
  };
  return (
    <>
      {shown && data && (
        <Stepper
          label="Quarter"
          name={quarterName(shown)}
          note={ready && data.current ? "So far" : undefined}
          back={data.first && shown > data.first ? go(-1) : undefined}
          next={ready && !data.current ? go(1) : undefined}
        />
      )}
      <Messages {...view} retry={() => void view.load()} />
      {!ready ? (
        !view.error && <Loading />
      ) : !data.first ? (
        <Empty title="Nothing to look back at yet" icon={CalendarRange}>
          <p>
            This page fills itself from sales, quote requests, posts, goals and
            decisions.
          </p>
        </Empty>
      ) : (
        <Page
          key={data.quarter + ":" + data.revision + ":" + view.version}
          data={data}
          view={view}
          save={async (body) => {
            if (await view.send(body, "Review saved.", base)) void load();
          }}
        />
      )}
    </>
  );
}
function Page({
  data,
  view,
  save,
}: {
  data: QuarterView;
  view: ReturnType<typeof useResource<QuarterView>>;
  save: (body: object) => Promise<void>;
}) {
  const { total: t, before: b, decisions: d, months } = data;
  const { current } = useShell();
  const last = quarterName(moveQuarter(data.quarter, -1));
  const name = quarterName(data.quarter);
  const rows = [
    ["Net sales", "net", dash],
    ["Marketing spend", "spend", dash],
    ["New customers", "customers", (n: number | null) => n ?? "—"],
    ["Asked for a quote", "asked", String],
    ["Requests won", "won", String],
    ["Posts published", "published", String],
  ] as const;
  const each = (v: { spend: number | null; customers: number | null }) =>
    v.spend !== null && v.customers
      ? usd(Math.round(v.spend / v.customers))
      : "—";
  const returns = (v: { spend: number | null; net: number | null }) =>
    v.spend && v.net !== null ? usd(Math.round((v.net / v.spend) * 100)) : "—";
  return (
    <>
      <section className="card stack" aria-labelledby="quarter-title">
        <div className="row between">
          <h2 id="quarter-title">
            {current?.name} · {name}
            {data.current && ", so far"}
          </h2>
          <Button
            className="print:hidden"
            variant="outline"
            size="sm"
            onClick={() => print()}
          >
            <Printer aria-hidden /> Print or save as PDF
          </Button>
        </div>
        <div
          className="scroll"
          tabIndex={0}
          role="region"
          aria-label="Numbers of the quarter"
        >
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Result</th>
                {months.map((m) => (
                  <th key={m.month} scope="col">
                    {monthName(m.month).split(" ")[0]}
                  </th>
                ))}
                <th scope="col">{name}</th>
                <th scope="col">{last}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, key, write]) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  {months.map((m) => (
                    <td key={m.month}>{write(m[key] as number)}</td>
                  ))}
                  <td>
                    <b>{write(t[key] as number)}</b>
                  </td>
                  <td>{write(b[key] as number)}</td>
                </tr>
              ))}
              {(
                [
                  ["Spend per new customer", each],
                  ["Sales per $1 spent", returns],
                ] as const
              ).map(([label, write]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {months.map((m) => (
                    <td key={m.month}>{write(m)}</td>
                  ))}
                  <td>
                    <b>{write(t)}</b>
                  </td>
                  <td>{write(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">
          Read from your records each time, so a later correction also shows
          here. Saved monthly figures come first, then the budget page, then
          imported ad costs. A dash means no record.
          {data.current && " " + last + " holds the whole quarter."}
        </p>
      </section>
      {!!data.questions.length && (
        <section className="card stack" aria-labelledby="questions-title">
          <h2 id="questions-title">Talk about this first</h2>
          <ul className="stack tight">
            {data.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </section>
      )}
      <div className="cols halves">
        <section className="card stack" aria-labelledby="ways-title">
          <h2 id="ways-title">How people found you</h2>
          {!data.sources.length ? (
            <p>Nobody asked in this quarter.</p>
          ) : (
            <div
              className="scroll"
              tabIndex={0}
              role="region"
              aria-label="Requests by source"
            >
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col">Asked</th>
                    <th scope="col">Won</th>
                    <th scope="col">Job value</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sources.map((s) => (
                    <tr key={s.source ?? "none"}>
                      <th scope="row">{sourceLabel(s.source)}</th>
                      <td>{s.asked}</td>
                      <td>{s.won}</td>
                      <td>{usd(s.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card stack" aria-labelledby="aims-title">
          <h2 id="aims-title">Goals</h2>
          {!data.goals.length && (
            <p>
              {data.current
                ? "No goal is open."
                : "No goal ended in this quarter."}
            </p>
          )}
          <ul className="divided">
            {data.goals.map((g) => (
              <li key={g.id} className="row between">
                <span>
                  <b>
                    {metrics[g.metric].label} · {g.market}
                  </b>
                  <span className="block hint">
                    {show(g.metric, g.value)} of {show(g.metric, g.target)} by{" "}
                    {readable(g.end)}
                    {g.closed && " · closed"}
                  </span>
                </span>
                <Pill tone={states[g.state][1]}>{states[g.state][0]}</Pill>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className="card stack" aria-labelledby="learned-title">
        <h2 id="learned-title">What you decided and learned</h2>
        <p>
          {d.accepted} accepted, {d.dismissed} dismissed
          {d.open ? ", " + d.open + " still without a result" : ""}.
        </p>
        {(!!d.results.length || !!data.tests.length) && (
          <ul className="divided">
            {d.results.map((r, i) => (
              <li key={i} className="row between">
                <span>
                  <b>{r.title}</b>
                  {r.note && <span className="block hint">{r.note}</span>}
                </span>
                <Pill tone={results[r.outcome][1]}>
                  {results[r.outcome][0]}
                </Pill>
              </li>
            ))}
            {data.tests.map((x, i) => (
              <li key={"t" + i}>
                <b>Test: {x.name}</b>
                <span className="block hint">
                  {verdicts[x.verdict]} {x.note}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <form
        className="card stack"
        onChange={() => view.mark(true)}
        onSubmit={onSubmit((f) => {
          const content = Object.fromEntries(
            answers.map(([key]) => [key, text(f, key)]),
          );
          if (!Object.values(content).some(Boolean))
            return view.fail("Answer at least one question.");
          void save({
            quarter: data.quarter,
            revision: data.revision,
            content,
          });
        })}
      >
        <h2>Your answers</h2>
        {answers.map(([key, label]) => (
          <label key={key}>
            {label}
            <textarea
              name={key}
              rows={3}
              maxLength={600}
              defaultValue={data.content?.[key]}
            />
          </label>
        ))}
        <div className="print:hidden">
          <Button type="submit" disabled={view.busy}>
            Save review
          </Button>
        </div>
      </form>
    </>
  );
}
