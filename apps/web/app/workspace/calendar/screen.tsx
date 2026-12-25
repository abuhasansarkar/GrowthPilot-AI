"use client";
import { useCallback, useEffect, useState } from "react";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import {
  attention,
  instants,
  movable,
  nextSlot,
  pending,
  statuses,
  wall,
  type CalendarData,
  type Command,
  type Publication,
  type Ready,
} from "../../../../../packages/contracts/calendar";
import { day } from "../../../../../packages/contracts/planner";
import "../plan/styles.css";
import "./styles.css";
type View = "month" | "week" | "list";
type Fold = "earlier" | "later" | "";
const channels = ["WordPress", "Facebook"];
const labels: Record<string, string> = {
  waiting_approval: "Waiting for approval",
  waiting_dependency: "Waiting for article",
  scheduled: "Scheduled",
  sending: "Sending",
  confirmed: "Confirmed",
  resolved: "Closed by owner",
  failed: "Failed",
  uncertain: "Uncertain",
  blocked: "Blocked",
  cancelled: "Cancelled",
};
const weekday = (date: string) => (new Date(date).getUTCDay() + 6) % 7;
const utc = (iso: string) => iso.slice(0, 16).replace("T", " ") + " UTC";
function range(view: View, date: string) {
  if (view === "week") {
    const from = day(date, -weekday(date));
    return { from, to: day(from, 6) };
  }
  const first = date.slice(0, 8) + "01";
  const next = day(first, 32).slice(0, 8) + "01";
  const last = day(next, -1);
  return {
    from: day(first, -weekday(first)),
    to: day(last, 6 - weekday(last)),
  };
}
function When({
  value,
  timezone,
  fold,
  change,
  pick,
}: {
  value: string;
  timezone: string;
  fold: Fold;
  change: (v: string) => void;
  pick: (v: Fold) => void;
}) {
  const found = value ? instants(value, timezone) : [];
  return (
    <>
      <label>
        Date and time ({timezone})
        <input
          type="datetime-local"
          value={value}
          onChange={(e) => {
            pick("");
            change(e.target.value.slice(0, 16));
          }}
        />
      </label>
      {value && !found.length && (
        <p role="alert">
          This time does not exist in {timezone}. Clocks move forward here.
        </p>
      )}
      {found.length > 1 && (
        <label>
          This time happens twice
          <select value={fold} onChange={(e) => pick(e.target.value as Fold)}>
            <option value="">Choose one</option>
            <option value="earlier">
              Earlier, {utc(new Date(found[0]!).toISOString())}
            </option>
            <option value="later">
              Later, {utc(new Date(found[1]!).toISOString())}
            </option>
          </select>
        </label>
      )}
      {found.length === 1 && (
        <p>
          Local {value.replace("T", " ")} is{" "}
          {utc(new Date(found[0]!).toISOString())}
        </p>
      )}
    </>
  );
}
export function CalendarScreen({ wid }: { wid: string }) {
  const root = "/v1/workspaces/" + wid + "/calendar",
    store = "calendar:" + wid;
  const [data, setData] = useState<CalendarData>(),
    [brands, setBrands] = useState<{ id: string; name: string }[]>([]),
    [view, show] = useState<View>("month"),
    [date, go] = useState(() => new Date().toISOString().slice(0, 10)),
    [channel, filterChannel] = useState(""),
    [status, filterStatus] = useState(""),
    [loaded, load] = useState(false),
    [selected, select] = useState(""),
    [checked, check] = useState<string[]>([]),
    [confirming, confirm] = useState(false),
    [value, setValue] = useState(""),
    [fold, pick] = useState<Fold>(""),
    [draft, choose] = useState(""),
    [over, hover] = useState(""),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const { from, to } = range(view, date);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(store) ?? "{}");
      if (["month", "week", "list"].includes(saved.view)) show(saved.view);
      else if (window.innerWidth < 820) show("list");
      if (channels.includes(saved.channel)) filterChannel(saved.channel);
      if (statuses.includes(saved.status)) filterStatus(saved.status);
    } catch {
      /* Ignore an unreadable preference. */
    }
    load(true);
    request<{ id: string; name: string }[]>("/v1/workspaces")
      .then(setBrands)
      .catch(() => {});
  }, [store]);
  useEffect(() => {
    if (loaded)
      localStorage.setItem(store, JSON.stringify({ view, channel, status }));
  }, [loaded, store, view, channel, status]);
  const refresh = useCallback(async () => {
    setData(await request<CalendarData>(root + "?from=" + from + "&to=" + to));
  }, [root, from, to]);
  useEffect(() => {
    let active = true;
    const run = () =>
      request<CalendarData>(root + "?from=" + from + "&to=" + to)
        .then((d) => {
          if (active) setData(d);
        })
        .catch((e) => {
          if (active) notify(e.message);
        });
    void run();
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [root, from, to]);
  async function act(body: Command, done: string) {
    wait(true);
    notify("");
    inform("");
    try {
      await request(root, body);
      inform(done);
      check([]);
      confirm(false);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      await refresh().catch((e) => notify(e.message));
      wait(false);
    }
  }
  const owner = data?.role === "owner";
  const matches = (data?.items ?? []).filter(
    (p) =>
      (!channel || p.channel === channel) && (!status || p.status === status),
  );
  const inRange = matches.filter(
    (p) => p.local.slice(0, 10) >= from && p.local.slice(0, 10) <= to,
  );
  const urgent = (data?.items ?? []).filter((p) =>
    attention.includes(p.status),
  );
  const current = data?.items.find((p) => p.id === selected);
  // Keep the form on the saved time after any move.
  const saved = current?.local;
  useEffect(() => {
    if (saved) {
      setValue(saved);
      pick("");
    }
  }, [selected, saved]);
  const ready = data?.ready ?? [];
  const chosen = ready.find((r) => r.id === draft) ?? ready[0];
  const timezone = data?.timezone ?? "UTC";
  const today = wall(Date.now(), timezone).slice(0, 10);
  const taken = (data?.items ?? [])
    .filter((p) => pending.includes(p.status))
    .map((p) => p.local);
  function open(p: Publication) {
    select(p.id);
    setValue(p.local);
    pick("");
  }
  function move(p: Publication, local: string, choice: Fold = "") {
    void act(
      {
        action: "move",
        items: [{ id: p.id, revision: p.revision }],
        local,
        ...(choice ? { fold: choice } : {}),
      },
      "Moved to " + local.replace("T", " ") + ".",
    );
  }
  function schedule(items: Ready[], local?: string, choice: Fold = "") {
    void act(
      {
        action: "schedule",
        items: items.map((r) => ({ id: r.id, revision: r.version })),
        ...(local ? { local } : {}),
        ...(choice ? { fold: choice } : {}),
      },
      items.length > 1 ? items.length + " items scheduled." : "Scheduled.",
    );
  }
  const step = (n: number) =>
    go(
      view === "week"
        ? day(date, 7 * n)
        : day(date.slice(0, 8) + "15", 30 * n).slice(0, 8) + "01",
    );
  const chip = (p: Publication) => (
    <button
      key={p.id}
      className={
        "chip" +
        (attention.includes(p.status)
          ? " alert"
          : pending.includes(p.status)
            ? ""
            : " done")
      }
      aria-pressed={selected === p.id}
      draggable={owner && movable.includes(p.status)}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", p.id)}
      onClick={() => open(p)}
    >
      <strong>
        {p.local.slice(11)} {p.channel}
      </strong>
      <br />
      {labels[p.status]}
      <br />
      {p.title}
    </button>
  );
  const days: string[] = [];
  for (let d = from; d <= to; d = day(d, 1)) days.push(d);
  const cancellable = inRange.filter(
    (p) =>
      pending.includes(p.status) || ["failed", "blocked"].includes(p.status),
  );
  const picked = cancellable.filter((p) => checked.includes(p.id));
  return (
    <main className="planner calendar">
      <a href="/workspace">Workspace</a> /{" "}
      <a href={"/workspace/reviews/" + wid}>Approval queue</a>
      <p className="tag">
        {data?.name ?? (message ? "Unavailable" : "Loading")}
      </p>
      <h1>Calendar</h1>
      {message && (
        <p role="alert" className="notice">
          {message}
        </p>
      )}
      {info && <p role="status">{info}</p>}
      {data?.paused && (
        <p className="week">
          <strong>All deliveries are paused.</strong> {data.pauseReason}
        </p>
      )}
      {!!data?.overdue && (
        <p role="alert" className="week">
          {data.overdue} overdue. Check that the worker is running.
        </p>
      )}
      <fieldset disabled={busy}>
        <section className="box">
          <div className="tools">
            {(["month", "week", "list"] as const).map((v) => (
              <Button
                key={v}
                variant={view === v ? "default" : "outline"}
                aria-pressed={view === v}
                onClick={() => show(v)}
              >
                {v[0]!.toUpperCase() + v.slice(1)}
              </Button>
            ))}
            <Button variant="outline" onClick={() => step(-1)}>
              Previous
            </Button>
            <Button variant="outline" onClick={() => go(today)}>
              Today
            </Button>
            <Button variant="outline" onClick={() => step(1)}>
              Next
            </Button>
            {owner && (
              <Button
                variant="outline"
                onClick={() =>
                  act(
                    { action: data?.paused ? "resume" : "pause" },
                    data?.paused ? "Deliveries resumed." : "Deliveries paused.",
                  )
                }
              >
                {data?.paused ? "Resume deliveries" : "Pause all"}
              </Button>
            )}
          </div>
          <div className="tools">
            <label>
              Go to date
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && go(e.target.value)}
              />
            </label>
            <label>
              Brand
              <select
                value={wid}
                onChange={(e) =>
                  location.assign("/workspace/calendar/" + e.target.value)
                }
              >
                {!brands.some((b) => b.id === wid) && (
                  <option value={wid}>{data?.name ?? "Current brand"}</option>
                )}
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Channel
              <select
                value={channel}
                onChange={(e) => filterChannel(e.target.value)}
              >
                <option value="">All channels</option>
                {channels.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select
                value={status}
                onChange={(e) => filterStatus(e.target.value)}
              >
                <option value="">All statuses</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {labels[s]}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="outline"
              onClick={() => {
                filterChannel("");
                filterStatus("");
              }}
            >
              Reset filters
            </Button>
          </div>
          <h2>
            {view === "week"
              ? from + " to " + to
              : new Date(date).toLocaleDateString("en-US", {
                  month: "long",
                  year: "numeric",
                  timeZone: "UTC",
                })}
          </h2>
          {view !== "list" ? (
            <div className="grid-days">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <strong key={d} className="weekday">
                  {d}
                </strong>
              ))}
              {days.map((d) => (
                <div
                  key={d}
                  data-date={d}
                  className={
                    "day" +
                    (view === "month" && d.slice(0, 7) !== date.slice(0, 7)
                      ? " outside"
                      : "") +
                    (d === today ? " today" : "") +
                    (d === over ? " over" : "")
                  }
                  onDragOver={(e) => {
                    if (!owner) return;
                    e.preventDefault();
                    hover(d);
                  }}
                  onDragLeave={() => hover("")}
                  onDrop={(e) => {
                    e.preventDefault();
                    hover("");
                    const p = data?.items.find(
                      (x) => x.id === e.dataTransfer.getData("text/plain"),
                    );
                    if (owner && p && p.local.slice(0, 10) !== d)
                      move(p, d + p.local.slice(10));
                  }}
                >
                  <time dateTime={d} aria-label={d}>
                    {Number(d.slice(8))}
                    {d === today ? " today" : ""}
                  </time>
                  {inRange.filter((p) => p.local.slice(0, 10) === d).map(chip)}
                </div>
              ))}
            </div>
          ) : (
            <>
              {owner && cancellable.length > 0 && (
                <div className="tools">
                  <Button
                    variant="outline"
                    onClick={() =>
                      check(
                        picked.length === cancellable.length
                          ? []
                          : cancellable.map((p) => p.id),
                      )
                    }
                  >
                    {picked.length === cancellable.length
                      ? "Clear selection"
                      : "Select all"}
                  </Button>
                  <span role="status">{picked.length} selected</span>
                  {confirming && picked.length ? (
                    <>
                      <Button
                        onClick={() =>
                          act(
                            {
                              action: "cancel",
                              items: picked.map((p) => ({
                                id: p.id,
                                revision: p.revision,
                              })),
                            },
                            picked.length +
                              " cancelled. Schedule them again below.",
                          )
                        }
                      >
                        Confirm cancelling {picked.length}
                      </Button>
                      <Button variant="outline" onClick={() => confirm(false)}>
                        Keep scheduled
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={!picked.length}
                      onClick={() => confirm(true)}
                    >
                      Cancel selected
                    </Button>
                  )}
                </div>
              )}
              {inRange.map((p) => (
                <div className="row" key={p.id}>
                  {owner && cancellable.includes(p) && (
                    <input
                      type="checkbox"
                      aria-label={"Select " + p.channel + " " + p.local}
                      checked={checked.includes(p.id)}
                      onChange={(e) =>
                        check(
                          e.target.checked
                            ? [...checked, p.id]
                            : checked.filter((id) => id !== p.id),
                        )
                      }
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <small>
                      {p.local.slice(0, 10)} {p.timezone} / {utc(p.due)}
                    </small>
                    {chip(p)}
                  </div>
                </div>
              ))}
            </>
          )}
          {data && !inRange.length && <p>Nothing scheduled in this range.</p>}
        </section>
        <div className="layout">
          <div>
            {urgent.length > 0 && (
              <section className="box">
                <h2>Needs attention</h2>
                {urgent.map((p) => (
                  <div key={p.id}>{chip(p)}</div>
                ))}
              </section>
            )}
            {owner && (
              <section className="box">
                <h2>Ready to schedule</h2>
                {!chosen && (
                  <p>
                    Approve a Facebook post, or create a simulated WordPress
                    draft, in the Approval queue. Instagram, LinkedIn, Google
                    Business, Threads and Pinterest scheduling is unavailable.
                  </p>
                )}
                {chosen && (
                  <>
                    <label>
                      Approved item
                      <select
                        value={chosen.id}
                        onChange={(e) => {
                          choose(e.target.value);
                          setValue("");
                        }}
                      >
                        {ready.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.channel} / {r.planned.replace("T", " ")} /{" "}
                            {r.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p>{chosen.destination}</p>
                    <div className="tools">
                      <Button onClick={() => schedule([chosen])}>
                        Use planned time
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          select("");
                          setValue(
                            nextSlot(
                              taken,
                              chosen.planned.slice(11),
                              chosen.timezone,
                            ),
                          );
                          pick("");
                        }}
                      >
                        Find next free slot
                      </Button>
                      {ready.length > 1 && (
                        <Button
                          variant="outline"
                          onClick={() => schedule(ready.slice(0, 30))}
                        >
                          Schedule all {Math.min(ready.length, 30)} as planned
                        </Button>
                      )}
                    </div>
                    {!current && (
                      <>
                        <When
                          value={value}
                          timezone={chosen.timezone}
                          fold={fold}
                          change={setValue}
                          pick={pick}
                        />
                        <Button
                          disabled={!value}
                          onClick={() => schedule([chosen], value, fold)}
                        >
                          Schedule at this time
                        </Button>
                      </>
                    )}
                    {current && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          select("");
                          setValue("");
                        }}
                      >
                        Choose another time
                      </Button>
                    )}
                  </>
                )}
              </section>
            )}
          </div>
          {current && (
            <section className="box" aria-label="Delivery details">
              <p className="tag">
                {current.channel} / {labels[current.status]}
              </p>
              <h2>{current.title}</h2>
              <p>
                {current.destination}
                {current.simulated ? " / Simulation" : ""}
              </p>
              <p>
                Local time {current.local.replace("T", " ")} {current.timezone}
                <br />
                {utc(current.due)}
              </p>
              {current.article && <p>Links to: {current.article}</p>}
              {current.reason && <p role="status">{current.reason}</p>}
              {current.receipt && (
                <p>
                  {current.receipt.simulated
                    ? "Simulated receipt "
                    : "Receipt "}
                  {current.receipt.remoteId}
                </p>
              )}
              {current.status === "uncertain" && (
                <a href={"/workspace/reviews/" + wid}>
                  Settle this in the Approval queue
                </a>
              )}
              {current.status === "waiting_approval" && current.mine && (
                <Button
                  onClick={() =>
                    act(
                      {
                        action: "confirm_time",
                        items: [{ id: current.id, revision: current.revision }],
                      },
                      "Time confirmed.",
                    )
                  }
                >
                  Confirm this time
                </Button>
              )}
              {owner && movable.includes(current.status) && (
                <>
                  <h3>Reschedule</h3>
                  <div className="tools">
                    <Button
                      variant="outline"
                      onClick={() =>
                        move(
                          current,
                          day(current.local.slice(0, 10), -1) +
                            current.local.slice(10),
                        )
                      }
                    >
                      One day earlier
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() =>
                        move(
                          current,
                          day(current.local.slice(0, 10), 1) +
                            current.local.slice(10),
                        )
                      }
                    >
                      One day later
                    </Button>
                  </div>
                  <When
                    value={value}
                    timezone={current.timezone}
                    fold={fold}
                    change={setValue}
                    pick={pick}
                  />
                  <div className="tools">
                    <Button
                      disabled={!value}
                      onClick={() => move(current, value, fold)}
                    >
                      Save new time
                    </Button>
                    {current.status !== "cancelled" && (
                      <Button
                        variant="outline"
                        onClick={() =>
                          act(
                            {
                              action: "cancel",
                              items: [
                                { id: current.id, revision: current.revision },
                              ],
                            },
                            "Cancelled. You can schedule it again.",
                          )
                        }
                      >
                        Cancel delivery
                      </Button>
                    )}
                  </div>
                </>
              )}
              <details>
                <summary>History</summary>
                {current.history.map((h, i) => (
                  <p key={i}>
                    {utc(h.at)} / {h.action.replaceAll("_", " ")} {h.text}
                  </p>
                ))}
              </details>
            </section>
          )}
        </div>
      </fieldset>
    </main>
  );
}
