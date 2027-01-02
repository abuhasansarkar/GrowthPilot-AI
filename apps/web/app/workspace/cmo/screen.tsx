"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Sparkles } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  approvals,
  usd,
  type Advice,
  type Briefing,
  type Desk,
  type Narrative,
} from "../../../../../packages/contracts/strategy";
import { day } from "../../../../../packages/contracts/planner";
import { request } from "../../request";
import { minutes } from "../../../../../packages/contracts/leads";
import { useShell, useWhen } from "../shell";
import { Empty, Loading, PageHead, Pill, readable, zone } from "../ui";
import {
  InWorkspace,
  Messages,
  onSubmit,
  text,
  useResource,
  type Resource,
} from "../resource";
import { Audiences, Goals, Tests } from "./plans";
import { Decisions } from "./decisions";
import { Budget } from "./budget";
import { Positioning } from "./positioning";
import { Quarter } from "./quarter";
import css from "./cmo.module.css";
export type Panel = Resource<Desk> & { data: Desk; wid: string };
const views = {
  desk: "This week",
  goals: "Goals",
  budget: "Budget",
  position: "Positioning",
  audiences: "Audiences",
  tests: "Tests",
  decisions: "Decisions",
  quarter: "Quarter",
};
type View = keyof typeof views;
export const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export function CmoScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="CMO desk">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
function Workspace({ wid }: { wid: string }) {
  const { guard } = useShell();
  const chosen = useSearchParams().get("view") ?? "desk";
  const view = (Object.hasOwn(views, chosen) ? chosen : "desk") as View;
  const desk = useResource<Desk>("/v1/workspaces/" + wid + "/strategy");
  const { data } = desk;
  const panel = data && { ...desk, data, wid };
  return (
    <main className="page stack">
      <PageHead title="CMO desk">
        What the records say, what to do next and whether it worked. You decide
        every step.
      </PageHead>
      <nav aria-label="CMO desk" className={"row " + css.tabs}>
        {(Object.keys(views) as View[]).map((key) => (
          <Link
            key={key}
            className="btn-link"
            aria-current={key === view ? "page" : undefined}
            href={
              "/workspace/cmo/" + wid + (key === "desk" ? "" : "?view=" + key)
            }
            onNavigate={(e) => {
              if (guard.current && !confirm(guard.current)) e.preventDefault();
              else desk.clear();
            }}
          >
            {views[key]}
          </Link>
        ))}
      </nav>
      <Messages {...desk} retry={() => void desk.load()} />
      {!panel ? (
        !desk.error && <Loading />
      ) : view === "desk" ? (
        <Week {...panel} />
      ) : view === "goals" ? (
        <Goals {...panel} />
      ) : view === "budget" ? (
        <Budget {...panel} />
      ) : view === "position" ? (
        <Positioning {...panel} />
      ) : view === "quarter" ? (
        <Quarter {...panel} />
      ) : view === "audiences" ? (
        <Audiences {...panel} />
      ) : view === "tests" ? (
        <Tests {...panel} />
      ) : (
        <Decisions {...panel} />
      )}
    </main>
  );
}
function Lines({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3>{title}</h3>
      <ul>
        {items.map((line) => (
          <li key={line}>{readable(line)}</li>
        ))}
      </ul>
    </div>
  );
}
function Brief({ b }: { b: Briefing }) {
  return (
    <div className={css.columns}>
      <Lines title="Handle first" items={b.risks} />
      <Lines title="Going well" items={b.good} />
      <Lines title="Coming up" items={b.next} />
    </div>
  );
}
function Week(panel: Panel) {
  const { data, busy, wid } = panel;
  const [story, tell] = useState<Narrative>();
  const money = (n: number | null) => (n === null ? "—" : usd(n));
  const phases = [
    [30, "Next 30 days"],
    [60, "By day 60"],
    [90, "By day 90"],
  ] as const;
  return (
    <>
      <section className={css.brief} aria-labelledby="brief-title">
        <small>
          {readable(data.today)}
          {data.demo && " · Local demo data"}
        </small>
        <h2 id="brief-title">{data.briefing.headline}</h2>
        <Brief b={data.briefing} />
      </section>
      <section className={css.scores} aria-label="Results this month">
        {data.scorecards.map((c) => (
          <div key={c.market} className="card stack">
            <h2>
              {c.market === "B2B" ? "Business sales" : "Consumer sales"} ·{" "}
              {c.market}
            </h2>
            <dl>
              {(
                [
                  ["Net sales", money(c.net)],
                  ["Target", money(c.target)],
                  ["Last month", money(c.previous)],
                  ["Marketing spend", money(c.spend)],
                  ["Contribution", money(c.contribution)],
                  ["New customers", c.customers ?? "—"],
                  [
                    "Spend per customer",
                    c.acquisition === null
                      ? "—"
                      : usd(Math.round(c.acquisition)),
                  ],
                  [
                    "Sales per customer",
                    c.value === null ? "—" : usd(Math.round(c.value)),
                  ],
                  [
                    "Sales per $1 spent",
                    c.returns === null ? "—" : usd(Math.round(c.returns * 100)),
                  ],
                  [
                    c.market === "B2B" ? "Open deals" : "Open orders",
                    c.openDeals + (c.openDeals ? " · " + usd(c.openValue) : ""),
                  ],
                ] as const
              ).map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>
      <Demand {...panel} />
      <p className="hint">
        Saved monthly figures come first. Without them the desk uses recorded
        payments and imported ad costs for the month so far. A dash means no
        record.
      </p>
      <section className="stack" aria-labelledby="advice-title">
        <div className="row between">
          <h2 id="advice-title">Recommended decisions</h2>
          {data.model && !!data.advice.length && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () =>
                tell(
                  await panel.run(
                    () =>
                      request<Narrative>(
                        "/v1/workspaces/" + wid + "/strategy/advise",
                        {},
                      ),
                    "AI explanation ready. Check it against the evidence.",
                  ),
                )
              }
            >
              <Sparkles aria-hidden /> Explain with AI
            </Button>
          )}
        </div>
        {story && (
          <div className="card stack">
            <h3>AI explanation</h3>
            <p>{story.summary}</p>
            <ol className="stack tight">
              {story.priorities.map((p) => (
                <li key={p.key}>
                  <b>{data.advice.find((a) => a.key === p.key)?.title}</b>{" "}
                  {p.reason}
                </li>
              ))}
            </ol>
            <p className="hint">
              Written by a model from the totals on this page. The evidence
              below stays the source.
            </p>
          </div>
        )}
        {!data.advice.length && (
          <Empty title="No open decision">
            <p>
              Nothing in your records needs a decision now. New evidence brings
              new recommendations.
            </p>
          </Empty>
        )}
        {phases.map(([phase, title]) => {
          const items = data.advice.filter((a) => a.phase === phase);
          return (
            !!items.length && (
              <div key={phase} className="stack">
                <h3>{title}</h3>
                <ul className={"stack " + css.advice}>
                  {items.map((a) => (
                    <Item key={a.key} a={a} panel={panel} />
                  ))}
                </ul>
              </div>
            )
          );
        })}
      </section>
      <Schedule {...panel} />
    </>
  );
}
function Demand({ data, wid }: Panel) {
  const { demand: d, position } = data;
  return (
    <section className={"card stack " + css.demand} aria-labelledby="demand">
      <div className="row between">
        <h2 id="demand">People who asked this month</h2>
        <span className="row">
          <Link className="link" href={"/workspace/leads/" + wid}>
            Quote requests
          </Link>
          <Link
            className="link"
            href={"/workspace/cmo/" + wid + "?view=budget"}
          >
            Budget by source
          </Link>
        </span>
      </div>
      <dl>
        {(
          [
            ["Asked for a quote", d.asked],
            ["Became customers", d.won],
            [
              "Value of these jobs",
              d.won && d.unpriced === d.won ? "No value yet" : usd(d.value),
            ],
            ["Waiting for an answer", d.waiting],
            [
              "Typical answer time",
              d.typicalMinutes === null ? "—" : minutes(d.typicalMinutes),
            ],
            [
              "Cost per request",
              d.perRequest === null ? "—" : usd(d.perRequest),
            ],
          ] as const
        ).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {position.statement && (
        <p>
          <b>What you stand for:</b> {position.statement}
        </p>
      )}
    </section>
  );
}
const urgency = { 3: "Urgent", 2: "Important", 1: "Improve" };
function Item({ a, panel }: { a: Advice; panel: Panel }) {
  const { data, busy, send, mark } = panel;
  const [mode, open] = useState<"" | "accepted" | "dismissed">(""),
    [returned, back] = useState(false),
    title = useId();
  // The buttons and the form replace each other, so the focus moves along.
  const choose = (next: typeof mode) => {
    mark(false);
    back(!next);
    open(next);
  };
  return (
    <li className="card stack">
      <div className="row">
        <Pill tone={a.impact === 3 ? "bad" : a.impact === 2 ? "warn" : "info"}>
          {urgency[a.impact]}
        </Pill>
        <span className="meta">
          {[
            a.area,
            a.market,
            a.confidence[0]!.toUpperCase() +
              a.confidence.slice(1) +
              " confidence",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      <h3 id={title}>{a.title}</h3>
      <p>{a.why}</p>
      <dl className={css.evidence} aria-label="Evidence">
        {a.evidence.map((e) => (
          <div key={e.label}>
            <dt>{e.label}</dt>
            <dd>{e.value}</dd>
          </div>
        ))}
      </dl>
      <p>
        <b>Next step:</b> {a.step}
        {a.approval !== "none" && (
          <span className="block hint">{approvals[a.approval]} needed.</span>
        )}
      </p>
      {!mode && (
        <div className="row">
          <Button
            autoFocus={returned}
            aria-describedby={title}
            disabled={busy}
            onClick={() => choose("accepted")}
          >
            Accept
          </Button>
          <Button
            variant="outline"
            aria-describedby={title}
            disabled={busy}
            onClick={() => choose("dismissed")}
          >
            Dismiss
          </Button>
          <Link className="btn-link" aria-describedby={title} href={a.href}>
            Open the work <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}
      {mode && (
        <form
          className="inset stack"
          aria-labelledby={title}
          onChange={() => mark(true)}
          onSubmit={onSubmit((f) => {
            const assignee = text(f, "assignee");
            void send(
              {
                action: "decide",
                key: a.key,
                state: mode,
                note: text(f, "note"),
                review: text(f, "review") || null,
                task: assignee ? { assignee, due: text(f, "due") } : null,
              },
              mode === "accepted"
                ? "Accepted. Find it under Decisions."
                : "Dismissed for this month.",
            );
          })}
        >
          {mode === "accepted" && (
            <div className="fields">
              <label>
                Who does it?
                <select
                  autoFocus
                  name="assignee"
                  defaultValue={data.team[0]?.id}
                >
                  <option value="">No task</option>
                  {data.team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Finish by
                <input
                  name="due"
                  type="date"
                  required
                  min={data.today}
                  defaultValue={day(data.today, 7)}
                />
              </label>
              <label>
                Check the result on
                <input
                  name="review"
                  type="date"
                  required
                  min={day(data.today, 1)}
                  max={day(data.today, 120)}
                  defaultValue={day(data.today, a.phase)}
                />
              </label>
            </div>
          )}
          <label>
            {mode === "accepted" ? "Note" : "Why not now?"}
            <textarea
              autoFocus={mode === "dismissed"}
              name="note"
              rows={2}
              maxLength={400}
              minLength={mode === "dismissed" ? 3 : undefined}
              required={mode === "dismissed"}
            />
          </label>
          <div className="row">
            <Button type="submit" disabled={busy}>
              {mode === "accepted" ? "Save decision" : "Dismiss for now"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => choose("")}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
function Schedule({ data, busy, send, version, mark }: Panel) {
  const { plan } = data,
    when = useWhen();
  return (
    <section className="card stack" aria-labelledby="weekly-title">
      <div className="row between">
        <h2 id="weekly-title">Weekly brief</h2>
        <Pill tone={plan.active ? "good" : "plain"}>
          {plan.active ? "On" : "Off"}
        </Pill>
      </div>
      <p>
        {plan.active && plan.next
          ? "The next brief is ready on " +
            when(plan.next) +
            ". You get a notice here."
          : "Get this summary as a notice every week. It reads your records and changes nothing."}
      </p>
      {plan.issue && (
        <p role="alert" className="banner warn">
          {plan.issue}
        </p>
      )}
      <form
        key={version}
        className="row items-end"
        onChange={() => mark(true)}
        onSubmit={onSubmit(
          (f) =>
            void send(
              {
                action: "briefing",
                revision: plan.revision,
                active: true,
                weekday: Number(text(f, "weekday")),
                clock: text(f, "clock"),
              },
              "Weekly brief saved.",
            ),
        )}
      >
        <label>
          Day
          <select name="weekday" defaultValue={plan.weekday}>
            {weekdays.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Time, {zone(data.timezone)}
          <input name="clock" type="time" required defaultValue={plan.clock} />
        </label>
        <Button type="submit" disabled={busy}>
          {plan.active ? "Save time" : "Turn on"}
        </Button>
        {plan.active && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void send(
                {
                  action: "briefing",
                  revision: plan.revision,
                  active: false,
                  weekday: plan.weekday,
                  clock: plan.clock,
                },
                "Weekly brief turned off.",
              )
            }
          >
            Turn off
          </Button>
        )}
      </form>
      {!!data.history.length && (
        <details className="more">
          <summary>Earlier briefs · {data.history.length}</summary>
          <div className="stack">
            {data.history.map((b) => (
              <article key={b.day} className="inset stack tight">
                <h3>{readable(b.day)}</h3>
                <p>{b.headline}</p>
                <ul className="stack tight">
                  {[...b.risks, ...b.good].map((line) => (
                    <li key={line}>{readable(line)}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
