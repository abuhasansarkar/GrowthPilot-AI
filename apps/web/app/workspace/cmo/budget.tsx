"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "../../../../../packages/ui/components/button";
import {
  lineKeys,
  lines,
  monthsAhead,
  type BudgetView,
  type Line,
} from "../../../../../packages/contracts/budget";
import { shift } from "../../../../../packages/contracts/customer-sources";
import { readNumber } from "../../../../../packages/contracts/outcomes";
import { usd } from "../../../../../packages/contracts/strategy";
import { useShell } from "../shell";
import { Loading, monthName } from "../ui";
import { Messages, onSubmit, text, useResource } from "../resource";
import type { Panel } from "./screen";
import { Stepper } from "./stepper";
import css from "./cmo.module.css";
const dash = (n: number | null) => (n === null ? "—" : usd(n));
const typed = (n: number | null) =>
  n === null ? "" : n % 100 ? (n / 100).toFixed(2) : String(n / 100);
export function Budget({ wid, load }: Panel) {
  const { guard } = useShell();
  const [month, choose] = useState("");
  const base = "/v1/workspaces/" + wid + "/strategy/budget";
  const view = useResource<BudgetView>(base + (month ? "?month=" + month : ""));
  const { data } = view;
  const shown = month || data?.month;
  const ready = data && data.month === shown;
  const go = (by: number) => () => {
    if (guard.current && !confirm(guard.current)) return;
    view.clear();
    choose(shift(shown!, by));
  };
  return (
    <>
      {shown && data && (
        <Stepper
          label="Month"
          name={monthName(shown)}
          note={
            shown === data.today
              ? "So far"
              : shown > data.today
                ? "Planned ahead"
                : undefined
          }
          back={shown > "2020-01" ? go(-1) : undefined}
          next={shown < shift(data.today, monthsAhead) ? go(1) : undefined}
        />
      )}
      <Messages {...view} retry={() => void view.load()} />
      {!ready
        ? !view.error && <Loading />
        : data && (
            <Month
              key={data.month + ":" + data.revision + ":" + view.version}
              data={data}
              view={view}
              wid={wid}
              save={async (body) => {
                // The plan also changes the advice on the first view.
                if (await view.send(body, "Budget saved.", base)) void load();
              }}
            />
          )}
    </>
  );
}
function Month({
  data,
  view,
  wid,
  save,
}: {
  data: BudgetView;
  view: ReturnType<typeof useResource<BudgetView>>;
  wid: string;
  save: (body: object) => Promise<void>;
}) {
  const { busy, mark, fail } = view,
    { total: t, before, figures } = data;
  // Copies last month's plan into the empty form.
  const [start, copy] = useState<BudgetView["before"]>(null);
  const planned = (key: Line) =>
    start
      ? start[key]
      : (data.lines.find((l) => l.key === key)?.planned ?? null);
  const over =
    t.planned !== null && t.spent !== null && t.spent > t.planned
      ? t.spent - t.planned
      : 0;
  const differs = [
    figures.budget !== null &&
      t.planned !== null &&
      figures.budget !== t.planned &&
      "a budget of " + usd(figures.budget),
    figures.spend !== null &&
      t.spent !== null &&
      figures.spend !== t.spent &&
      "a spend of " + usd(figures.spend),
  ].filter(Boolean);
  const submit = (f: FormData) => {
    const read = (name: string) => readNumber(text(f, name), true);
    const rows = lineKeys.map((key) => ({
      key,
      planned: read("planned-" + key),
      // An imported cost takes the place of a typed one.
      spent: f.has("spent-" + key) ? read("spent-" + key) : null,
    }));
    const wrong = rows.find(
      (r) => Number.isNaN(r.planned) || Number.isNaN(r.spent),
    );
    if (wrong)
      return fail(
        "Enter amounts like 120 or 120.50 for " + lines[wrong.key].name + ".",
      );
    if (rows.every((r) => r.planned === null && r.spent === null))
      return fail("Enter at least one amount.");
    void save({
      month: data.month,
      revision: data.revision,
      content: {
        lines: Object.fromEntries(
          rows.map(({ key, ...amounts }) => [key, amounts]),
        ),
        note: text(f, "note"),
      },
    });
  };
  return (
    <>
      <section className="card stack" aria-labelledby="budget-total">
        <h2 id="budget-total">The month in one line</h2>
        <dl className={css.totals}>
          {(
            [
              ["Planned", dash(t.planned), ""],
              [
                "Spent",
                dash(t.spent),
                over
                  ? usd(over) + " over the plan"
                  : t.planned !== null && t.spent !== null
                    ? usd(t.planned - t.spent) + " left"
                    : "",
              ],
              ["Asked for a quote", String(t.asked), ""],
              [
                "Became customers",
                String(t.won),
                t.unpriced ? t.unpriced + " without a value" : "",
              ],
              ["Cost per request", dash(t.perRequest), ""],
              ["Cost per customer", dash(t.perJob), ""],
            ] as const
          ).map(([name, value, note]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                {value}
                {note && <small>{note}</small>}
              </dd>
            </div>
          ))}
        </dl>
        {!!over && (
          <p className="banner warn">
            Costs passed the plan. Stop new spending or plan a higher amount.
          </p>
        )}
        {!!differs.length && (
          <p className="hint">
            Your saved monthly figures hold {differs.join(" and ")}. Agency fees
            or a missing line can explain it. The two are never added together.{" "}
            <Link
              className="link"
              href={"/workspace/insights/" + wid + "/performance"}
            >
              Open monthly figures
            </Link>
          </p>
        )}
      </section>
      <form
        key={start ? "copied" : "saved"}
        className="card stack"
        onChange={() => mark(true)}
        onSubmit={onSubmit(submit)}
      >
        <div className="row between">
          <h2>Where the money goes and what comes back</h2>
          {!data.revision && before && !start && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                copy(before);
                mark(true);
              }}
            >
              Start from last month’s plan
            </Button>
          )}
        </div>
        <p>
          Amounts in USD. Leave a field empty when you do not know it, and enter
          0 when it was nothing.
        </p>
        <ul className={css.lines}>
          {data.lines.map((l) => {
            const { name, hint, source } = lines[l.key];
            return (
              <li key={l.key}>
                <div>
                  <h3>{name}</h3>
                  {hint && <p className="hint">{hint}</p>}
                </div>
                <label>
                  Planned
                  <input
                    name={"planned-" + l.key}
                    aria-label={"Planned for " + name}
                    inputMode="decimal"
                    maxLength={13}
                    defaultValue={typed(planned(l.key))}
                  />
                </label>
                {l.imported ? (
                  <div>
                    <span className="meta">Spent</span>
                    <p>
                      <b>{dash(l.spent)}</b>
                    </p>
                    <Link
                      className="link"
                      href={"/workspace/insights/" + wid + "/economics"}
                    >
                      From ad costs
                    </Link>
                  </div>
                ) : (
                  <label>
                    Spent
                    <input
                      name={"spent-" + l.key}
                      aria-label={"Spent on " + name}
                      inputMode="decimal"
                      maxLength={13}
                      defaultValue={typed(l.spent)}
                    />
                  </label>
                )}
                <div className="stack tight">
                  {source ? (
                    <p>
                      <b>
                        {l.asked} asked, {l.won} won
                      </b>
                      {l.perRequest !== null &&
                        " · " + usd(l.perRequest) + " per request"}
                      {l.perJob !== null &&
                        " · " + usd(l.perJob) + " per customer"}
                      {!!l.value && " · jobs worth " + usd(l.value)}
                    </p>
                  ) : (
                    <p className="hint">Serves every source</p>
                  )}
                  {l.advice && <p className="hint">{l.advice}</p>}
                </div>
              </li>
            );
          })}
        </ul>
        {!!data.elsewhere.asked && (
          <p className="hint">
            {data.elsewhere.asked} more{" "}
            {data.elsewhere.asked === 1 ? "person" : "people"} came another way
            or did not say how.
          </p>
        )}
        <label>
          Note
          <textarea
            name="note"
            rows={2}
            maxLength={400}
            defaultValue={data.note}
          />
        </label>
        <p className="hint">
          Results count the people who asked in this month and say how they
          found you. Some of them buy later, so look at a month again after a
          few weeks.
        </p>
        <div>
          <Button type="submit" disabled={busy}>
            Save budget
          </Button>
        </div>
      </form>
    </>
  );
}
