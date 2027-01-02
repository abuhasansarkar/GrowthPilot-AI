"use client";
import { channelName } from "../../../../../packages/contracts/website";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Target, FlaskConical, Users } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  experimentInput,
  horizons,
  metrics,
  playbooks,
  shared,
  show,
  verdicts,
  type GoalView,
  type Metric,
} from "../../../../../packages/contracts/strategy";
import { day } from "../../../../../packages/contracts/planner";
import {
  readNumber,
  segments,
  type Segment,
} from "../../../../../packages/contracts/outcomes";
import { Empty, Pill, readable } from "../ui";
import { onSubmit, text } from "../resource";
import type { Panel } from "./screen";
import css from "./cmo.module.css";
export const states = {
  upcoming: ["Starts later", "plain"],
  no_data: ["No records yet", "plain"],
  reached: ["Reached", "good"],
  on_pace: ["On pace", "good"],
  behind: ["Behind", "warn"],
  missed: ["Missed", "bad"],
} as const;
function Progress({ g }: { g: GoalView }) {
  const share = (n: number) =>
    Math.max(0, Math.min(100, (n / g.target) * 100)) + "%";
  return (
    <div
      className={css.track}
      role="img"
      aria-label={
        show(g.metric, g.value) +
        " of " +
        show(g.metric, g.target) +
        ". Expected by today: " +
        show(g.metric, g.expected) +
        "."
      }
    >
      <i style={{ width: share(g.value ?? 0) }} />
      {g.state !== "upcoming" && <b style={{ left: share(g.expected) }} />}
    </div>
  );
}
export function Goals({ data, busy, send, mark, version, fail }: Panel) {
  const [market, pick] = useState<Segment>("B2B"),
    [metric, choose] = useState<Metric>("net_sales");
  const options = (Object.keys(metrics) as Metric[]).filter((m) =>
    (metrics[m].markets as readonly string[]).includes(market),
  );
  const { money } = metrics[metric];
  return (
    <div className={css.split}>
      <section className="stack" aria-labelledby="goals-title">
        <h2 id="goals-title">Open goals</h2>
        {!data.goals.length && (
          <Empty title="No goal yet" icon={Target}>
            <p>Pick one result, one number and an end date.</p>
          </Empty>
        )}
        {data.goals.map((g) => (
          <article key={g.id} className="card stack">
            <div className="row between">
              <h3>
                {metrics[g.metric].label} · {g.market}
              </h3>
              <Pill tone={states[g.state][1]}>{states[g.state][0]}</Pill>
            </div>
            <p>
              <b>{show(g.metric, g.value)}</b> of {show(g.metric, g.target)} by{" "}
              {readable(g.end)}
            </p>
            <Progress g={g} />
            <p className="hint">
              Day {g.elapsed} of {g.horizon}. The line marks the even pace,{" "}
              {show(g.metric, g.expected)}.{" "}
              {g.pace !== null &&
                "At today’s pace the period ends near " +
                  show(g.metric, g.pace) +
                  ". "}
              Before this goal:{" "}
              {g.baseline === null
                ? "no records"
                : show(g.metric, g.baseline) + " in " + g.horizon + " days"}
              .
            </p>
            <div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  if (confirm("Close this goal? Its history is kept."))
                    void send(
                      { action: "goal_close", id: g.id, revision: g.revision },
                      "Goal closed.",
                    );
                }}
              >
                Close goal
              </Button>
            </div>
          </article>
        ))}
      </section>
      <form
        key={version}
        className="card stack"
        onChange={() => mark(true)}
        onSubmit={onSubmit((f) => {
          const target = readNumber(text(f, "target"), money);
          if (
            typeof target !== "number" ||
            !Number.isInteger(target) ||
            target < 1
          )
            return fail(
              money
                ? "Enter a target above zero with up to two decimals."
                : "Enter a whole number above zero.",
            );
          void send(
            {
              action: "goal",
              id: crypto.randomUUID(),
              goal: {
                market,
                metric,
                target,
                starts: text(f, "starts"),
                horizon: Number(text(f, "horizon")),
              },
            },
            "Goal saved.",
          );
        })}
      >
        <h2>New goal</h2>
        <label>
          Market
          <select
            value={market}
            onChange={(e) => {
              pick(e.target.value as Segment);
              choose("net_sales");
            }}
          >
            {segments.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Result
          <select
            value={metric}
            onChange={(e) => choose(e.target.value as Metric)}
          >
            {options.map((m) => (
              <option key={m} value={m}>
                {metrics[m].label}
              </option>
            ))}
          </select>
        </label>
        {(shared as readonly string[]).includes(metric) && (
          <p className="hint">
            Nobody is asked which market they belong to, so this count covers
            both.
          </p>
        )}
        <label>
          {money ? "Target in USD" : "Target"}
          <input
            name="target"
            required
            maxLength={16}
            inputMode={money ? "decimal" : "numeric"}
          />
        </label>
        <div className="fields">
          <label>
            Starts
            <input
              name="starts"
              type="date"
              required
              min={day(data.today, -30)}
              max={day(data.today, 60)}
              defaultValue={data.today}
            />
          </label>
          <label>
            Length
            <select name="horizon" defaultValue={30}>
              {horizons.map((h) => (
                <option key={h} value={h}>
                  {h} days
                </option>
              ))}
            </select>
          </label>
        </div>
        <Button type="submit" disabled={busy}>
          Save goal
        </Button>
      </form>
    </div>
  );
}
export function Audiences({ data, busy, send, mark, version, wid }: Panel) {
  const [market, pick] = useState<Segment>("B2B"),
    [id, edit] = useState("");
  const shown = data.audiences.filter((a) => a.market === market),
    old = shown.find((a) => a.id === id);
  const paths: Record<string, string> = {
    plan: "/workspace/plan/" + wid,
    automation: "/workspace/automation/" + wid,
    brand: "/workspace/brand/" + wid,
    "insights-sales": "/workspace/insights/" + wid + "/sales",
    "insights-performance": "/workspace/insights/" + wid + "/performance",
    "cmo-reports": "/workspace/client-reports/" + wid,
  };
  const area = (
    name: "who" | "problem" | "trigger" | "objection",
    label: string,
    hint: string,
  ) => (
    <label>
      {label}
      <textarea
        name={name}
        rows={2}
        maxLength={600}
        required={name === "who" || name === "problem"}
        placeholder={hint}
        defaultValue={old?.profile[name]}
      />
    </label>
  );
  return (
    <>
      <div
        className="segments justify-self-start"
        role="group"
        aria-label="Market"
      >
        {segments.map((s) => (
          <button
            key={s}
            type="button"
            disabled={busy}
            aria-pressed={s === market}
            onClick={() => {
              pick(s);
              edit("");
              mark(false);
            }}
          >
            {s}
          </button>
        ))}
      </div>
      <div className={css.split}>
        <section className="stack" aria-labelledby="audience-title">
          <h2 id="audience-title">{market} audiences</h2>
          {!shown.length && (
            <Empty title="No profile yet" icon={Users}>
              <p>Describe a real buyer you want more of.</p>
            </Empty>
          )}
          {shown.map((a) => (
            <article key={a.id} className="card stack">
              <h3>{a.profile.name}</h3>
              <p>{a.profile.who}</p>
              <dl className="stack tight">
                {(
                  [
                    ["Problem", a.profile.problem],
                    ["What starts the search", a.profile.trigger],
                    ["What stops them", a.profile.objection],
                    ["Where they look", a.profile.channels],
                  ] as const
                )
                  .filter(([, value]) => value)
                  .map(([name, value]) => (
                    <div key={name}>
                      <dt className="meta">{name}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
              </dl>
              <div className="row">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    mark(false);
                    edit(a.id);
                  }}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Archive “" + a.profile.name + "”?"))
                      void send(
                        {
                          action: "audience_archive",
                          id: a.id,
                          revision: a.revision,
                        },
                        "Profile archived.",
                      );
                  }}
                >
                  Archive
                </Button>
              </div>
            </article>
          ))}
        </section>
        <form
          key={version + market + id}
          className="card stack"
          onChange={() => mark(true)}
          onSubmit={onSubmit((f) => {
            const fields = [
              "name",
              "who",
              "problem",
              "trigger",
              "objection",
              "channels",
            ];
            void send(
              {
                action: "audience",
                id: old?.id ?? crypto.randomUUID(),
                revision: old?.revision ?? 0,
                market,
                profile: Object.fromEntries(fields.map((k) => [k, text(f, k)])),
              },
              "Profile saved.",
            ).then((saved) => saved && edit(""));
          })}
        >
          <h2>{old ? "Edit profile" : "New profile"}</h2>
          <label>
            Name
            <input
              autoFocus={!!old}
              name="name"
              required
              maxLength={80}
              defaultValue={old?.profile.name}
            />
          </label>
          {area(
            "who",
            "Who are they?",
            market === "B2B"
              ? "Role, company size, who signs"
              : "Situation, place, habits",
          )}
          {area("problem", "What problem do they want to solve?", "")}
          {area("trigger", "What starts the search?", "")}
          {area("objection", "What stops them from buying?", "")}
          <label>
            Where do they look?
            <input
              name="channels"
              maxLength={160}
              defaultValue={old?.profile.channels}
            />
          </label>
          <p className="hint">
            Describe a group. Keep names and contact details of real people out.
          </p>
          <div className="row">
            <Button type="submit" disabled={busy}>
              Save profile
            </Button>
            {old && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  mark(false);
                  edit("");
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        </form>
      </div>
      <section className="card stack" aria-labelledby="playbook-title">
        <h2 id="playbook-title">{market} playbook</h2>
        <ol className="divided">
          {playbooks[market].map((step, i) => (
            <li key={step.stage} className="stack tight">
              <h3>
                {i + 1}. {step.stage}
              </h3>
              <p>{step.aim}</p>
              <p className="hint">
                Make: {step.make} Measure: {step.measure}.
              </p>
              <Link
                className="link inline-flex items-center gap-1"
                href={paths[step.path]!}
              >
                Open the tool <ArrowRight size={15} aria-hidden />
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
export function Tests({ data, busy, send, mark, version, fail }: Panel) {
  const rate = (n: number | null | undefined) =>
    n === null || n === undefined ? "Hidden" : (n * 100).toFixed(1) + "%";
  return (
    <div className={css.split}>
      <section className="stack" aria-labelledby="tests-title">
        <h2 id="tests-title">Content tests</h2>
        {!data.experiments.length && (
          <Empty title="No test yet" icon={FlaskConical}>
            <p>Compare two published posts that differ in one thing.</p>
          </Empty>
        )}
        {data.experiments.map((x) => {
          const over = data.today > x.design.ends;
          return (
            <article key={x.id} className="card stack">
              <div className="row between">
                <h3>{x.design.name}</h3>
                <Pill tone={x.closed ? "plain" : over ? "warn" : "info"}>
                  {x.closed ? "Closed" : over ? "Ready to decide" : "Running"}
                </Pill>
              </div>
              <p>{x.design.hypothesis}</p>
              <p className="meta">
                {readable(x.design.starts)} to {readable(x.design.ends)} · at
                least {x.design.minimum} visitors each
              </p>
              <div
                className="scroll"
                tabIndex={0}
                role="region"
                aria-label={x.design.name + " results"}
              >
                <table className="table">
                  <caption className="sr-only">{x.design.name} results</caption>
                  <thead>
                    <tr>
                      <th scope="col">Version</th>
                      <th scope="col">Visitors</th>
                      <th scope="col">Lead rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[x.a, x.b].map((arm, i) => (
                      <tr key={i}>
                        <th scope="row">
                          {i ? "B" : "A"} · {x.labels[i]}
                        </th>
                        <td>{arm.visitors}</td>
                        <td>
                          {x.rates[i] === null && (over || x.closed)
                            ? "No data"
                            : rate(x.rates[i])}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                <b>{verdicts[x.verdict]}</b>
                {x.p !== null &&
                  " p = " +
                    (x.p < 0.001 ? "below 0.001" : x.p.toFixed(3)) +
                    "."}
              </p>
              {x.closed ? (
                <p className="hint">
                  Closed on {readable(x.closed.at)}.{" "}
                  {x.closed.note && "Learned: " + x.closed.note}
                </p>
              ) : (
                <form
                  className="stack"
                  onChange={() => mark(true)}
                  onSubmit={onSubmit((f) => {
                    if (
                      !over &&
                      !confirm(
                        "The test is still running. Stopping now leaves it without a result. Continue?",
                      )
                    )
                      return;
                    void send(
                      {
                        action: "experiment_close",
                        id: x.id,
                        revision: x.revision,
                        note: text(f, "note"),
                      },
                      "Test closed.",
                    );
                  })}
                >
                  <label>
                    What did you learn?
                    <input name="note" maxLength={600} required={over} />
                  </label>
                  <div>
                    <Button
                      type="submit"
                      variant={over ? "default" : "outline"}
                      disabled={busy}
                    >
                      {over ? "Close test" : "Stop early"}
                    </Button>
                  </div>
                </form>
              )}
            </article>
          );
        })}
      </section>
      <form
        key={version}
        className="card stack"
        onChange={() => mark(true)}
        onSubmit={onSubmit((f) => {
          const design = experimentInput.safeParse({
            name: text(f, "name"),
            hypothesis: text(f, "hypothesis"),
            a: text(f, "a"),
            b: text(f, "b"),
            starts: text(f, "starts"),
            ends: text(f, "ends"),
            minimum: Number(text(f, "minimum")),
          });
          if (!design.success)
            return fail(
              design.error.issues[0]?.path.length
                ? "Check every field of the test."
                : design.error.issues[0]!.message,
            );
          void send(
            {
              action: "experiment",
              id: crypto.randomUUID(),
              design: design.data,
            },
            "Test planned.",
          );
        })}
      >
        <h2>Plan a test</h2>
        {data.links.length < 2 ? (
          <p>
            A test needs two published posts with tracked links. Publish them
            first.
          </p>
        ) : (
          <>
            <label>
              Name
              <input name="name" required maxLength={80} />
            </label>
            <label>
              What do you expect, and why?
              <textarea name="hypothesis" required rows={2} maxLength={600} />
            </label>
            {["a", "b"].map((key, i) => (
              <label key={key}>
                Version {key.toUpperCase()}
                <select name={key} defaultValue={data.links[i]!.id}>
                  {data.links.map((l) => (
                    <option key={l.id} value={l.id}>
                      {channelName(l.channel)} · {l.title}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <div className="fields">
              <label>
                First day
                <input
                  name="starts"
                  type="date"
                  required
                  min={data.today}
                  defaultValue={data.today}
                />
              </label>
              <label>
                Last day
                <input
                  name="ends"
                  type="date"
                  required
                  min={day(data.today, 6)}
                  defaultValue={day(data.today, 13)}
                />
              </label>
              <label>
                Visitors per version
                <input
                  name="minimum"
                  type="number"
                  required
                  min={30}
                  max={100000}
                  defaultValue={100}
                />
              </label>
            </div>
            <p className="hint">
              Lead rates stay hidden until the last day has passed. The test
              counts visitors who agreed to measurement and opened only one
              version. Visitors choose for themselves, so treat the result as a
              strong hint, not proof.
            </p>
            <Button type="submit" disabled={busy}>
              Save test
            </Button>
          </>
        )}
      </form>
    </div>
  );
}
