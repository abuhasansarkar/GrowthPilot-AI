"use client";
import { useEffect, useState, useCallback } from "react";
import {
  ArrowLeft,
  ClipboardCheck,
  Download,
  Flag,
  Users,
  ChartColumn,
} from "lucide-react";
import Link from "next/link";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import {
  checks,
  score,
  command,
  type Action,
  type Pilot,
  type View,
} from "../../../../../packages/contracts/client-pilot";
import { Loading, PageHead } from "../ui";
import { useGuard } from "../shell";
const states = {
  preparing: "Preparation",
  running: "Running",
  paused: "Paused",
  closed: "Closed",
};
type Person = Pilot["people"][number];
const num = (s: string) => (s === "" ? null : Number(s));
export function PilotScreen({ wid }: { wid: string }) {
  const root = "/v1/workspaces/" + wid + "/client-pilot";
  const [view, set] = useState<View>(),
    [dirty, mark] = useState(false),
    [index, pick] = useState(0),
    [busy, wait] = useState(false),
    [info, tell] = useState(""),
    [error, fail] = useState("");
  useGuard(dirty, "Discard unsaved pilot changes?");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const next = await request<View>(root, undefined, undefined, signal);
      if (!signal?.aborted) {
        set(next);
        mark(false);
        fail("");
        tell("");
      }
    },
    [root],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal).catch((e) => {
      if (!c.signal.aborted) fail(e.message);
    });
    return () => c.abort();
  }, [load]);
  const p = view?.pilot;
  if (!view || !p)
    return (
      <main className="page">
        {error ? (
          <p role="alert">
            {error}{" "}
            <button
              className="link"
              onClick={() => void load().catch((e) => fail(e.message))}
            >
              Retry
            </button>
          </p>
        ) : (
          <Loading />
        )}
      </main>
    );
  const stats = score(p),
    closed = p.state === "closed",
    ready = !p.blocker.trim() && p.checks.every(Boolean),
    person = p.people[index]!;
  const update = (change: Partial<Pilot>) => {
    set({ ...view, pilot: { ...p, ...change } });
    mark(true);
    tell("");
  };
  const change = (fields: Partial<Person>) =>
    update({
      people: p.people.map((v, i) => (i === index ? { ...v, ...fields } : v)),
    });
  const input = {
    revision: view.revision,
    checks: p.checks,
    people: p.people,
    blocker: p.blocker,
  };
  const valid = command.safeParse({ ...input, action: "save" }).success;
  const save = async (action: Action) => {
    if (
      action === "close" &&
      !confirm(
        "Close this rehearsal permanently? This workspace will retain a read-only record.",
      )
    )
      return;
    wait(true);
    fail("");
    tell("");
    try {
      const next = await request<View>(root, { ...input, action });
      set(next);
      mark(false);
      tell(
        next.pilot.state === "paused"
          ? "Rehearsal paused. Other workflows are unchanged."
          : "Saved · " + states[next.pilot.state],
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  };
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              mode: "local simulation",
              state: p!.state,
              started: p!.started,
              ended: p!.ended,
              generated: new Date().toISOString(),
              stats,
              checksComplete: p!.checks.filter(Boolean).length,
              blocked: !!p!.blocker,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "pilot-summary.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <main className="page gp-emails gp-crm cp">
      <PageHead
        title="Client pilot"
        over={
          <Link className="link" href={"/workspace/automation/" + wid}>
            <ArrowLeft size={15} aria-hidden />
            Automation
          </Link>
        }
        actions={
          <Button
            variant="outline"
            disabled={busy || dirty || !view.revision}
            onClick={download}
          >
            <Download aria-hidden size={16} />
            Export summary
          </Button>
        }
      >
        Owner-only rehearsal · Use fictional results. No invitations, publishing
        or payments.
      </PageHead>
      {error && (
        <p role="alert" className="banner bad">
          {error}{" "}
          <button
            className="link"
            onClick={() => {
              if (!dirty || confirm("Discard your changes?"))
                void load().catch((e) => fail(e.message));
            }}
          >
            Reload
          </button>
        </p>
      )}
      {info && (
        <p role="status" className="banner">
          {info}
        </p>
      )}
      <div className="stack">
        <section className="card gp-mail-head row between">
          <div>
            <h2>
              <Flag aria-hidden />
              30-day rehearsal <span>{states[p.state]}</span>
            </h2>
            <p>
              {p.started
                ? stats.days +
                  " days elapsed · Started " +
                  new Date(p.started).toLocaleDateString()
                : p.checks.filter(Boolean).length +
                  " of " +
                  checks.length +
                  " checks complete"}
              {dirty ? " · Unsaved changes" : ""}
            </p>
          </div>
          {!closed && (
            <div className="row">
              <Button
                variant="outline"
                disabled={!dirty || busy || !valid}
                onClick={() => void save("save")}
              >
                Save changes
              </Button>
              {p.state === "running" ? (
                <Button
                  variant="outline"
                  disabled={busy || !valid}
                  onClick={() => void save("pause")}
                >
                  Pause pilot
                </Button>
              ) : (
                <Button
                  variant="outline"
                  disabled={busy || !ready || !valid}
                  onClick={() => void save(p.started ? "resume" : "start")}
                >
                  {p.started ? "Resume pilot" : "Start pilot"}
                </Button>
              )}
            </div>
          )}
        </section>
        {!valid && (
          <div className="banner bad" role="alert">
            Enter whole publication counts from 0 to 1,000 and times between 0
            and 10,080 minutes.
          </div>
        )}
        <div className="cols main-aside">
          <div className="stack">
            <section className="card stack">
              <h2>
                <ClipboardCheck aria-hidden />
                Before the first session
              </h2>
              <fieldset className="stack" disabled={closed || busy}>
                {checks.map((text, i) => (
                  <label key={text} className="cp-check">
                    <input
                      type="checkbox"
                      checked={p.checks[i]}
                      onChange={() =>
                        update({
                          checks: p.checks.map((x, j) => (i === j ? !x : x)),
                        })
                      }
                    />
                    {text}
                  </label>
                ))}
                <label>
                  Blocking issue
                  <textarea
                    value={p.blocker}
                    maxLength={300}
                    rows={2}
                    placeholder="Leave blank if there is no blocker"
                    onChange={(e) => update({ blocker: e.target.value })}
                  />
                </label>
              </fieldset>
              <small>
                Saving a blocker or unchecking a step pauses this rehearsal
                only. Pause other automations separately.
              </small>
            </section>
            {p.started && (
              <section className="card stack">
                <h2>
                  <Users aria-hidden />
                  Participant outcomes
                </h2>
                <div className="row">
                  {p.people.map((_, i) => (
                    <button
                      className="cp-pick"
                      key={i}
                      aria-pressed={index === i}
                      onClick={() => pick(i)}
                    >
                      P{i + 1}
                    </button>
                  ))}
                </div>
                <fieldset
                  className="stack"
                  disabled={busy || p.state !== "running"}
                >
                  <label className="cp-check">
                    <input
                      type="checkbox"
                      checked={person.active}
                      onChange={(e) => change({ active: e.target.checked })}
                    />
                    Participant {index + 1} activated
                  </label>
                  <div className="cp-fields">
                    <label>
                      First campaign (min)
                      <input
                        type="number"
                        min="0"
                        max="10080"
                        value={person.first ?? ""}
                        onChange={(e) => change({ first: num(e.target.value) })}
                      />
                    </label>
                    <label>
                      Simulated publications
                      <input
                        type="number"
                        min="0"
                        max="1000"
                        value={person.posts ?? ""}
                        onChange={(e) => change({ posts: num(e.target.value) })}
                      />
                    </label>
                  </div>
                  <small>
                    Exclude time waiting for external approvals. Leave unknown
                    numbers blank.
                  </small>
                  <h3>Weekly review time in minutes</h3>
                  <div className="cp-fields">
                    {person.reviews.map((v, i) => (
                      <label key={i}>
                        Week {i + 1}
                        <input
                          min="0"
                          max="10080"
                          type="number"
                          value={v ?? ""}
                          onChange={(e) =>
                            change({
                              reviews: person.reviews.map((n, j) =>
                                i === j ? num(e.target.value) : n,
                              ),
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <label>
                    Would they renew?
                    <select
                      value={person.renew}
                      onChange={(e) =>
                        change({ renew: e.target.value as Person["renew"] })
                      }
                    >
                      <option value="unknown">Not asked</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </select>
                  </label>
                  <label>
                    Feedback
                    <textarea
                      rows={3}
                      value={person.feedback}
                      maxLength={400}
                      placeholder="Why did they edit, stop or decline? Avoid personal details."
                      onChange={(e) => change({ feedback: e.target.value })}
                    />
                  </label>
                </fieldset>
                {p.state === "running" && (
                  <Button
                    disabled={!dirty || busy || !valid}
                    onClick={() => void save("save")}
                  >
                    Save outcomes
                  </Button>
                )}
              </section>
            )}
          </div>
          <aside className="stack">
            <section className="card stack">
              <h2>
                <ChartColumn aria-hidden />
                Demo results
              </h2>
              <dl className="gp-report-grid">
                {[
                  ["Activated", stats.active + "/5"],
                  ["Published twice", stats.repeat + "/5"],
                  ["Would renew", stats.renew + "/5"],
                  [
                    "Median review",
                    stats.median === null ? "—" : stats.median + " min",
                  ],
                ].map(([label, v]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <strong>{stats.result}</strong>
              <p>
                {stats.quick} of 5 reached an editable campaign within 15
                minutes. {stats.reviews} weekly reviews recorded.
              </p>
              <small>
                After 30 days, measure at least 3 repeat publishers, 2 renewals
                and a median review under 15 minutes. All five activated
                participants need recorded outcomes. This never approves a
                launch.
              </small>
            </section>
            <section className="card stack">
              <h2>Session tools</h2>
              {["portal", "calendar", "insights", "inbox"].map((k, i) => (
                <Link
                  key={k}
                  className="link"
                  href={"/workspace/" + k + "/" + wid}
                >
                  {["Client portal", "Calendar", "Insights", "Inbox"][i]} →
                </Link>
              ))}
              {p.started && !closed && (
                <Button
                  variant="danger"
                  disabled={busy || dirty}
                  onClick={() => void save("close")}
                >
                  Close rehearsal
                </Button>
              )}
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
