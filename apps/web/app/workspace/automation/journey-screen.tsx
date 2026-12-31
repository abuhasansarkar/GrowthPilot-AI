"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowDown,
  Plus,
  Copy,
  GitBranch,
  Hourglass,
  UserRoundCheck,
  ShieldCheck,
  Play,
  Flag,
  RefreshCw,
} from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  design,
  recipes,
  triggers,
  isBusiness,
  preset,
  type Overview,
  type Preview,
  type Design,
  type Flow,
  type Trigger,
} from "../../../../../packages/contracts/journeys";
import { readNumber } from "../../../../../packages/contracts/outcomes";
import { request } from "../../request";
import { Loading, PageHead } from "../ui";
import { useGuard } from "../shell";
import css from "./journeys.module.css";
const warning = "Discard unsaved workflow changes?";
const titles = ["Trigger", "Condition", "Wait", "Assignment", "Approval"];
const icons = [Flag, GitBranch, Hourglass, UserRoundCheck, ShieldCheck];
const stateNames = {
  waiting: "Scheduled",
  review: "Needs approval",
  assigned: "Assigned",
  done: "Completed",
  cancelled: "Cancelled",
};
export function JourneyScreen({ wid }: { wid: string }) {
  const path = "/v1/workspaces/" + wid + "/journeys",
    home = "/workspace/automation/" + wid;
  const [data, set] = useState<Overview>(),
    [error, fail] = useState(""),
    [status, tell] = useState(""),
    [busy, wait] = useState(false),
    [dirty, mark] = useState(false);
  const [id, pick] = useState(""),
    [version, stamp] = useState(0),
    [draft, write] = useState<Design>(),
    [step, select] = useState(0),
    [branches, setBranches] = useState<{ amount: string; task: string }[]>([]),
    [amount, cash] = useState("0"),
    [days, delay] = useState("0"),
    [preview, show] = useState<Preview>(),
    [filter, limit] = useState("all");
  const result = useRef<HTMLDivElement>(null);
  useGuard(dirty, warning);
  function populate(d: Design, f?: Flow) {
    write(d);
    cash(String(d.minimum / 100));
    setBranches(
      (d.branches ?? []).map((b) => ({
        amount: String(b.atLeast / 100),
        task: b.task,
      })),
    );
    delay(String(d.days));
    pick(f?.id ?? crypto.randomUUID());
    stamp(f?.revision ?? 0);
    select(0);
    show(undefined);
    tell("");
    fail("");
    mark(false);
    limit("all");
  }
  useEffect(() => {
    const ctrl = new AbortController();
    request<Overview>(path, undefined, undefined, ctrl.signal)
      .then((v) => {
        if (ctrl.signal.aborted) return;
        set(v);
        populate(
          v.flows[0]?.design ??
            preset("lead", v.team.find((t) => t.owner)?.id ?? ""),
          v.flows[0],
        );
      })
      .catch((e: Error) => {
        if (!ctrl.signal.aborted) fail(e.message);
      });
    return () => ctrl.abort();
  }, [path]);
  const owner = data?.team.find((t) => t.owner)?.id ?? "";
  const flow = data?.flows.find((f) => f.id === id),
    runs = data?.runs.filter((r) => r.flow === id) ?? [];
  const locked = !!flow?.active || !!runs.length;
  const leave = () => !busy && (!dirty || confirm(warning));
  function change(change: Partial<Design>) {
    if (!draft || locked || busy) return;
    write({ ...draft, ...change });
    show(undefined);
    tell("");
    fail("");
    mark(true);
  }
  function editBranches(next: typeof branches) {
    if (locked || busy) return;
    setBranches(next);
    change({});
  }
  const check =
    draft &&
    design.safeParse({
      ...draft,
      minimum: readNumber(amount, true),
      branches: branches.length
        ? branches.map((b) => ({
            atLeast: readNumber(b.amount, true),
            task: b.task,
          }))
        : undefined,
      days: readNumber(days, false),
    });
  const name = (seat: string) =>
    data?.team.find((t) => t.id === seat)?.label ?? "Unavailable teammate";
  const date = (ms: number | string) =>
    new Date(ms).toLocaleString("en-GB", {
      timeZone: data?.timezone,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  async function send(
    action: string,
    target?: { id: string; revision: number },
  ) {
    if (busy) return;
    fail("");
    tell("");
    wait(true);
    try {
      if (action === "preview" || action === "save") {
        if (!check?.success)
          throw Error(
            branches.length
              ? "Check each step. Enter branch amounts in increasing order above the minimum and use different instructions for each."
              : "Check the workflow name, minimum amount, days, assignee and task instructions.",
          );
        if (action === "preview") {
          show(
            await request<Preview>(path, { action, id, design: check.data }),
          );
          requestAnimationFrame(() => result.current?.focus());
          return;
        }
      }
      const v = await request<Overview>(
        path,
        action === "refresh"
          ? undefined
          : action === "retry"
            ? { action }
            : action === "save"
              ? { action, id, revision: version, design: check?.data }
              : {
                  action,
                  id: target?.id ?? id,
                  revision: target?.revision ?? version,
                },
      );
      set(v);
      show(undefined);
      const f = v.flows.find((item) => item.id === id);
      if (f && !target && action !== "retry") {
        populate(f.design, f);
      }
      tell(
        action === "save"
          ? "Draft saved"
          : action === "enable"
            ? "Workflow enabled. Checking eligible records."
            : action === "pause"
              ? "Workflow paused"
              : action === "retry"
                ? "Check queued"
                : action === "refresh"
                  ? "Activity refreshed"
                  : "Task updated",
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (!flow?.active || busy || dirty) return;
    const ctrl = new AbortController();
    const timer = setInterval(() => {
      if (!document.hidden)
        request<Overview>(path, undefined, undefined, ctrl.signal)
          .then((v) => {
            if (!ctrl.signal.aborted) set(v);
          })
          .catch(() => {
            if (!ctrl.signal.aborted)
              fail("Unable to refresh. Check your connection and reload.");
          });
    }, 4500);
    return () => {
      ctrl.abort();
      clearInterval(timer);
    };
  }, [flow?.active, busy, dirty, path, id]);
  const header = (
    <PageHead
      title="Workflow builder"
      over={
        <Link
          className="link inline-flex items-center gap-1"
          href={home}
          onNavigate={(e) => {
            if (!leave()) e.preventDefault();
          }}
        >
          <ArrowLeft size={15} aria-hidden />
          Automation
        </Link>
      }
      actions={
        <Link
          className="btn-link"
          href={"/workspace/insights/" + wid + "/sales"}
          onNavigate={(e) => {
            if (!leave()) e.preventDefault();
          }}
        >
          Sales CRM
        </Link>
      }
    >
      Internal tasks only. No customer messages are sent.
    </PageHead>
  );
  if (!data || !draft)
    return (
      <main className="page">
        {header}
        {error ? <p role="alert">{error}</p> : <Loading />}
      </main>
    );
  const business = isBusiness(draft.trigger),
    recipe = recipes[draft.trigger];
  const summary = [
    recipe.event,
    (Number(amount) > 0 ? "At least $" + amount : "Any value") +
      " · " +
      (business
        ? "Open accounts"
        : draft.audience === "repeat"
          ? "Repeat buyers"
          : draft.audience === "first" || draft.trigger === "welcome"
            ? "First purchase"
            : "All buyers") +
      (branches.length ? " · " + (branches.length + 1) + " task paths" : ""),
    days === "0" ? "On the event day" : days + " days later",
    name(draft.assignee),
    draft.approval ? "Owner review" : "Assign directly",
  ];
  const active = !!flow?.active;
  const canSave = !locked && (!flow || dirty);
  const reviewCount = runs.filter((r) => r.state === "review").length;
  return (
    <main className={"page " + css.root}>
      {header}
      <div className={css.bar}>
        <select
          aria-label="Saved workflows"
          disabled={busy}
          value={flow ? id : ""}
          onChange={(e) => {
            const f = data.flows.find((v) => v.id === e.target.value);
            if (f && leave()) populate(f.design, f);
          }}
        >
          {!flow && <option value="">New workflow</option>}
          {data.flows.map((f) => (
            <option key={f.id} value={f.id}>
              {f.design.name} · {f.active ? "Active" : "Inactive"}
            </option>
          ))}
        </select>
        <div className="row">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (leave()) populate(preset("lead", owner));
            }}
          >
            <Plus aria-hidden />
            New workflow
          </Button>
          {flow && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (leave()) {
                  populate({
                    ...flow.design,
                    name: flow.design.name.slice(0, 65) + " copy",
                  });
                  mark(true);
                }
              }}
            >
              <Copy aria-hidden />
              Duplicate
            </Button>
          )}
        </div>
      </div>
      <section className={css.panel} aria-label="Workflow editor">
        <div className={css.top}>
          <div>
            <small>
              {active ? "ACTIVE" : flow ? "INACTIVE" : "NEW DRAFT"} ·{" "}
              {business ? "B2B" : "B2C"}
            </small>
            <h2>{draft.name || "Untitled workflow"}</h2>
          </div>
          <div className="row">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void send("preview")}
            >
              <Play aria-hidden />
              Dry run
            </Button>
            {canSave ? (
              <Button disabled={busy} onClick={() => void send("save")}>
                Save draft
              </Button>
            ) : (
              <Button
                disabled={busy}
                onClick={() => {
                  if (
                    active ||
                    confirm(
                      "Enable internal tasks for matching existing and future records?",
                    )
                  )
                    void send(active ? "pause" : "enable");
                }}
              >
                {active ? "Pause workflow" : "Enable workflow"}
              </Button>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="banner bad">
            {error}
          </p>
        )}
        {status && (
          <p role="status" className="banner">
            {status}
          </p>
        )}
        <div className={css.editor}>
          <div className={css.canvas} role="group" aria-label="Workflow steps">
            {titles.map((title, i) => {
              const Icon = icons[i]!;
              return (
                <div key={title} className={css.node}>
                  {i !== 0 && <ArrowDown size={17} aria-hidden />}
                  <button
                    type="button"
                    aria-pressed={step === i}
                    onClick={() => {
                      select(i);
                      if (matchMedia("(max-width:950px)").matches)
                        document
                          .getElementById("step-settings")
                          ?.scrollIntoView({ block: "start" });
                    }}
                  >
                    <span>
                      <Icon aria-hidden size={19} />
                    </span>
                    <span>
                      <span className="sr-only">Edit </span>
                      <b>{title}</b>
                      <small>{summary[i]}</small>
                    </span>
                    <em aria-hidden>0{i + 1}</em>
                  </button>
                  {i === 1 && (
                    <div className={css.branch}>
                      <span>Yes · Continue</span>
                      <span>No · Stop</span>
                    </div>
                  )}
                </div>
              );
            })}
            <ArrowDown size={17} aria-hidden />
            <strong>Team inbox</strong>
          </div>
          <div id="step-settings" className={css.side}>
            <small>STEP {step + 1} OF 5</small>
            <h3>{titles[step]}</h3>
            {locked && (
              <p className="hint">
                Duplicate to change an active or enrolled workflow. Pausing
                holds unfinished tasks.
              </p>
            )}
            <fieldset className="stack" disabled={busy || locked}>
              <legend className="sr-only">Step settings</legend>
              {step === 0 ? (
                <>
                  <label>
                    Workflow name
                    <input
                      maxLength={72}
                      value={draft.name}
                      onChange={(e) => change({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    Start from a template
                    <select
                      value={draft.trigger}
                      onChange={(e) => {
                        const d = preset(e.target.value as Trigger, owner);
                        change({ ...d, branches: undefined });
                        setBranches([]);
                        cash("0");
                        delay(String(d.days));
                      }}
                    >
                      {triggers.map((t) => (
                        <option key={t} value={t}>
                          {isBusiness(t) ? "B2B" : "B2C"} · {recipes[t].title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="hint">
                    Switching templates resets all steps. Matches existing and
                    future CRM records.
                  </p>
                  <p>
                    {business
                      ? "Checks the current opportunity stage."
                      : "Uses the first payment date of the most recent paid order with a positive balance. Returned and cancelled orders cannot start a task. Past paid orders still count toward purchase history."}
                  </p>
                </>
              ) : step === 1 ? (
                <>
                  <label>
                    Minimum{" "}
                    {business ? "opportunity value" : "net order amount"} (USD)
                    <input
                      inputMode="decimal"
                      value={amount}
                      onChange={(e) => {
                        cash(e.target.value);
                        change({});
                      }}
                    />
                  </label>
                  {!business && draft.trigger !== "welcome" && (
                    <label>
                      Purchase history
                      <select
                        value={draft.audience}
                        onChange={(e) =>
                          change({
                            audience: e.target.value as Design["audience"],
                          })
                        }
                      >
                        <option value="any">All buyers</option>
                        <option value="first">First purchase</option>
                        <option value="repeat">Repeat buyers</option>
                      </select>
                    </label>
                  )}
                  <p className="hint">
                    Zero accepts any amount. Do not contact and removed profiles
                    always stop here.
                  </p>
                  <div className="stack">
                    <h4>Task branches</h4>
                    <p className="hint">
                      The highest matching amount selects one task. All paths
                      use the same wait, assignee and approval settings.
                    </p>
                    <div className={css.route}>
                      <small>Default task</small>
                      <p>{draft.task}</p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => select(3)}
                      >
                        Edit default task
                      </Button>
                    </div>
                    {branches.map((b, i) => (
                      <div className={css.route} key={i}>
                        <div className={css.bar}>
                          <small>Branch {i + 1}</small>
                          <Button
                            type="button"
                            variant="outline"
                            aria-label={"Remove branch " + (i + 1)}
                            onClick={() =>
                              editBranches(branches.filter((_, j) => j !== i))
                            }
                          >
                            Remove
                          </Button>
                        </div>
                        <label>
                          Branch {i + 1} minimum (USD)
                          <input
                            inputMode="decimal"
                            value={b.amount}
                            onChange={(e) =>
                              editBranches(
                                branches.map((v, j) =>
                                  i === j
                                    ? { ...v, amount: e.target.value }
                                    : v,
                                ),
                              )
                            }
                          />
                        </label>
                        <label>
                          Branch {i + 1} instructions
                          <textarea
                            rows={3}
                            maxLength={380}
                            value={b.task}
                            onChange={(e) =>
                              editBranches(
                                branches.map((v, j) =>
                                  i === j ? { ...v, task: e.target.value } : v,
                                ),
                              )
                            }
                          />
                        </label>
                      </div>
                    ))}
                    {branches.length < 3 && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          editBranches([...branches, { amount: "", task: "" }])
                        }
                      >
                        <Plus aria-hidden />
                        Add branch
                      </Button>
                    )}
                    {branches.length > 0 && (
                      <p className="hint">
                        Use increasing amounts above the minimum. Keep
                        instructions distinct and leave customer details out.
                      </p>
                    )}
                  </div>
                </>
              ) : step === 2 ? (
                <>
                  <label>
                    Wait in days
                    <input
                      inputMode="numeric"
                      value={days}
                      onChange={(e) => {
                        delay(e.target.value);
                        change({});
                      }}
                    />
                  </label>
                  <p>
                    0–365 calendar days from the event. Due at 09:00 in{" "}
                    {data.timezone}.
                  </p>
                  {!business && (
                    <p className="hint">
                      Retention reviews open between 09:00 and 18:00, at most
                      once every seven days per customer across workflows.
                    </p>
                  )}
                </>
              ) : step === 3 ? (
                <>
                  <label>
                    Assign task to
                    <select
                      value={draft.assignee}
                      onChange={(e) => change({ assignee: e.target.value })}
                    >
                      {!data.team.some((m) => m.id === draft.assignee) && (
                        <option value={draft.assignee}>
                          Unavailable teammate
                        </option>
                      )}
                      {data.team.map((m) => (
                        <option value={m.id} key={m.id}>
                          {m.label} · {m.owner ? "Owner" : "Editor"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {branches.length
                      ? "Default task instructions"
                      : "Task instructions"}
                    <textarea
                      rows={5}
                      maxLength={380}
                      value={draft.task}
                      onChange={(e) => change({ task: e.target.value })}
                    />
                  </label>
                  <p className="hint">
                    Visible to the assignee. Leave customer details out of
                    instructions.
                  </p>
                </>
              ) : (
                <>
                  <label>
                    Approval policy
                    <select
                      value={draft.approval ? "review" : "direct"}
                      disabled={!business}
                      onChange={(e) =>
                        change({ approval: e.target.value === "review" })
                      }
                    >
                      <option value="review">Owner approval required</option>
                      {business && (
                        <option value="direct">Assign directly</option>
                      )}
                    </select>
                  </label>
                  <p>
                    Retention always requires owner review. Approval creates an
                    internal task only. It never grants marketing consent.
                  </p>
                </>
              )}
            </fieldset>
            <div className={css.bar}>
              {step > 0 && (
                <Button variant="outline" onClick={() => select(step - 1)}>
                  Back
                </Button>
              )}
              {step < 4 ? (
                <Button onClick={() => select(step + 1)}>Next step</Button>
              ) : (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void send("preview")}
                >
                  Preview matches
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>
      <div ref={result} tabIndex={-1} className={css.results}>
        {preview && (
          <section className="card stack">
            <h2>Dry run</h2>
            <p>
              {preview.eligible} eligible · {preview.waiting} scheduled ·{" "}
              {preview.excluded} excluded
            </p>
            {!preview.rows.length && (
              <p>
                No matching CRM events. Check the stage or paid order history in
                Sales CRM.
              </p>
            )}
            {preview.rows.map((row) => (
              <div key={row.sale} className={css.bar}>
                <b>
                  {row.name} · {row.ref}
                </b>
                {!row.reason && branches.length > 0 && (
                  <span className={css.choice}>
                    {row.branch ? "Branch " + row.branch : "Default"} ·{" "}
                    {row.task}
                  </span>
                )}
                <span>
                  {row.reason ||
                    (row.due > Date.now() ? date(row.due) : "Ready now")}
                </span>
              </div>
            ))}
            <p className="hint">Preview only. No tasks created.</p>
          </section>
        )}
      </div>
      {flow && (
        <section className="card stack">
          <div className={css.bar}>
            <h2>Activity · {runs.length}</h2>
            <div className="row">
              <Button
                variant="outline"
                disabled={busy || dirty}
                onClick={() => void send("refresh")}
              >
                <RefreshCw aria-hidden />
                Refresh
              </Button>
              {active && (
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => void send("retry")}
                >
                  Run checks now
                </Button>
              )}
            </div>
          </div>
          <p>
            {reviewCount} awaiting approval · {data.timezone}
            {active && data.next
              ? " · Next workspace check " + date(data.next)
              : ""}
          </p>
          <select
            aria-label="Filter activity"
            value={filter}
            onChange={(e) => limit(e.target.value)}
          >
            <option value="all">All tasks</option>
            {Object.entries(stateNames).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
          {!runs.length && (
            <p className="hint">
              {active
                ? "No tasks yet. Check matching records with a dry run."
                : "Enable this workflow to create tasks."}
            </p>
          )}
          {runs
            .filter((r) => filter === "all" || filter === r.state)
            .map((r) => (
              <article key={r.id} className={css.activity}>
                <div className={css.bar}>
                  <h3>
                    {r.customer} · {r.ref}
                  </h3>
                  <b>{stateNames[r.state]}</b>
                </div>
                <p>{r.task}</p>
                <p className="hint">
                  {r.note} · {date(r.due)} · {name(r.assignee)}
                </p>
                <div className="row">
                  {active && r.state === "review" && (
                    <Button
                      disabled={busy}
                      onClick={() => void send("approve", r)}
                    >
                      Approve task
                    </Button>
                  )}
                  {active && r.state === "assigned" && r.assignee === owner && (
                    <Button
                      disabled={busy}
                      onClick={() => void send("complete", r)}
                    >
                      Mark complete
                    </Button>
                  )}
                  {["review", "assigned", "waiting"].includes(r.state) && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        if (confirm("Cancel this task permanently?"))
                          void send("cancel", r);
                      }}
                    >
                      Cancel task
                    </Button>
                  )}
                </div>
              </article>
            ))}
        </section>
      )}
    </main>
  );
}
