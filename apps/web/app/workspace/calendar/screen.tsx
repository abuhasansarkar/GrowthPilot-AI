"use client";
import { channelName } from "../../../../../packages/contracts/website";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Rows3,
  Pause,
  Play,
  X,
} from "lucide-react";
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
import { channels, day } from "../../../../../packages/contracts/planner";
import {
  ChannelIcon,
  Empty,
  Loading,
  PageHead,
  Pill,
  place,
  zone,
  stateName,
  when,
  clock,
} from "../ui";
type View = "month" | "week" | "list";
type Fold = "earlier" | "later" | "";
const views = [
  ["month", "Month", CalendarDays],
  ["week", "Week", Columns3],
  ["list", "List", Rows3],
] as const;
const weekday = (date: string) => (new Date(date).getUTCDay() + 6) % 7;
const utc = (iso: string) => when(iso, "UTC") + " UTC";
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
        Date and time ({zone(timezone)})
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
        <p role="alert" className="banner bad">
          This time does not exist in {zone(timezone)}. Clocks move forward
          here.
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
        <p className="hint">
          Local {when(value)} is {utc(new Date(found[0]!).toISOString())}
        </p>
      )}
    </>
  );
}
function BatchSchedule({
  ready,
  schedule,
}: {
  ready: Ready[];
  schedule: (items: Ready[]) => void;
}) {
  const [selected, update] = useState<string[] | null>(null);
  const picked = ready.filter((r) => selected?.includes(r.id));
  const live = picked.filter((r) => !r.simulated).length;
  const preview = useRef<HTMLElement>(null);
  const open = selected !== null;
  useEffect(() => {
    if (open) preview.current?.focus();
  }, [open]);
  return (
    <>
      <Button
        variant="outline"
        aria-expanded={open}
        onClick={() =>
          update(open ? null : ready.slice(0, 30).map((r) => r.id))
        }
      >
        {open ? "Close selection" : "Review schedule (" + ready.length + ")"}
      </Button>
      {open && (
        <section
          tabIndex={-1}
          ref={preview}
          aria-label="Review posts before scheduling"
          className="stack basis-full min-w-0 rounded-xl border p-4 bg-white"
        >
          <div className="row between">
            <h3>Review planned posts</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                update(picked.length ? [] : ready.slice(0, 30).map((r) => r.id))
              }
            >
              {picked.length
                ? "Clear selection"
                : "Select first " + Math.min(30, ready.length)}
            </Button>
          </div>
          <p className="hint">
            Choose up to 30 posts. Times use each campaign’s time zone. If a
            post needs a published link, it waits for that article.
          </p>
          <div
            className={
              ready.length > 3
                ? "max-h-[32rem] overflow-auto overscroll-contain divided"
                : "divided"
            }
          >
            {ready.map((r) => (
              <label
                key={r.id}
                className="flex! items-start! gap-3 py-3 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(r.id)}
                  disabled={picked.length >= 30 && !selected.includes(r.id)}
                  onChange={(e) =>
                    update(
                      e.target.checked
                        ? [...selected, r.id]
                        : selected.filter((id) => id !== r.id),
                    )
                  }
                />
                <span className="grid min-w-0 gap-1 [overflow-wrap:anywhere]">
                  <span className="row">
                    <ChannelIcon name={r.channel} />
                    {channelName(r.channel)}
                    <Pill tone={r.simulated ? "plain" : "warn"}>
                      {r.simulated ? "Simulation" : "External"}
                    </Pill>
                  </span>
                  <strong>{r.title}</strong>
                  <span className="text-sm font-normal">{r.destination}</span>
                  <span className="text-sm font-normal">
                    {when(r.planned)} · {zone(r.timezone)}
                  </span>
                  {r.article && (
                    <span className="hint">Wait for · {r.article}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
          <div className="row between">
            <p aria-live="polite" className="text-sm">
              {picked.length} selected · {live} external ·{" "}
              {picked.length - live} simulated
            </p>
            <Button
              disabled={!picked.length}
              onClick={() => {
                schedule(picked);
                update(null);
              }}
            >
              Confirm schedule ({picked.length})
            </Button>
          </div>
        </section>
      )}
    </>
  );
}
function ReadyPanel({
  wid,
  ready,
  demo,
  taken,
  schedule,
}: {
  wid: string;
  ready: Ready[];
  demo: boolean;
  taken: string[];
  schedule: (items: Ready[], local?: string, fold?: Fold) => void;
}) {
  const [draft, choose] = useState(""),
    [custom, setCustom] = useState(false),
    [value, setValue] = useState(""),
    [fold, pick] = useState<Fold>("");
  const chosen = ready.find((r) => r.id === draft) ?? ready[0];
  if (!chosen)
    return (
      <p className="hint mb-4">
        Nothing is ready to schedule. Approve a post for a connected channel in{" "}
        <Link className="link" href={"/workspace/reviews/" + wid}>
          Approvals
        </Link>{" "}
        first. A website article also needs its draft.
        {demo &&
          " Demo posts for Instagram, LinkedIn, Google Business, Threads and Pinterest cannot be scheduled."}
      </p>
    );
  return (
    <section className="card stack mb-4">
      <div className="row between">
        <h2>
          Ready to schedule
          <Pill tone="good">{ready.length} approved</Pill>
        </h2>
        {ready.length > 1 && (
          <BatchSchedule
            key={ready.map((r) => r.id + ":" + r.version).join(",")}
            ready={ready}
            schedule={schedule}
          />
        )}
      </div>
      <div className="grid items-end gap-3 lg:grid-cols-[1fr_auto]">
        <label>
          Approved item
          <select
            className="min-w-0 w-full pr-10! text-ellipsis"
            value={chosen.id}
            onChange={(e) => {
              choose(e.target.value);
              setCustom(false);
            }}
          >
            {ready.map((r) => (
              <option key={r.id} value={r.id}>
                {channelName(r.channel)}, {when(r.planned)}: {r.title}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <Button
            variant={ready.length > 1 ? "outline" : "default"}
            onClick={() => schedule([chosen])}
          >
            Use planned time
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setValue(
                nextSlot(
                  taken.map((t) => wall(Date.parse(t), chosen.timezone)),
                  chosen.planned.slice(11),
                  chosen.timezone,
                  Date.now(),
                  chosen.days,
                ),
              );
              pick("");
              setCustom(true);
            }}
          >
            Find next free slot
          </Button>
          <Button
            variant="ghost"
            aria-expanded={custom}
            onClick={() => {
              setValue(chosen.planned);
              pick("");
              setCustom(!custom);
            }}
          >
            Choose another time
          </Button>
        </div>
      </div>
      <div className="row">
        <Pill tone={chosen.simulated ? "plain" : "warn"}>
          {chosen.simulated ? "Simulation" : "External"}
        </Pill>
        <span className="hint [overflow-wrap:anywhere]">
          <strong className="block">{chosen.title}</strong>Goes to{" "}
          {chosen.destination} · {when(chosen.planned)} ·{" "}
          {zone(chosen.timezone)}
        </span>
      </div>
      {custom && (
        <div className="inset stack max-w-md">
          <When
            value={value}
            timezone={chosen.timezone}
            fold={fold}
            change={setValue}
            pick={pick}
          />
          <Button
            className="justify-self-start"
            disabled={!value}
            onClick={() => schedule([chosen], value, fold)}
          >
            Schedule at this time
          </Button>
        </div>
      )}
    </section>
  );
}
export function CalendarScreen({
  wid,
  start = {},
}: {
  wid: string;
  start?: { view?: string; status?: string; date?: string; item?: string };
}) {
  const root = "/v1/workspaces/" + wid + "/calendar",
    store = "calendar:" + wid;
  const [data, setData] = useState<CalendarData>(),
    [view, show] = useState<View>("month"),
    [selectedDate, go] = useState(start.date),
    [channel, filterChannel] = useState(""),
    [status, filterStatus] = useState(""),
    [loaded, load] = useState(false),
    [selected, select] = useState(start.item ?? ""),
    [checked, check] = useState<string[]>([]),
    [confirming, confirm] = useState(false),
    [value, setValue] = useState(""),
    [fold, pick] = useState<Fold>(""),
    [over, hover] = useState(""),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const timezone = data?.timezone ?? "UTC";
  const today = wall(Date.now(), timezone).slice(0, 10);
  const date = selectedDate ?? today;
  const { from, to } = range(view, date);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(store) ?? "{}");
      if (["month", "week", "list"].includes(saved.view)) show(saved.view);
      else if (window.innerWidth < 820) show("list");
      // A link that names a post or a status wins over the saved filters.
      if (start.view === "list") show("list");
      if (start.status) filterStatus(start.status);
      else if (!start.item) {
        if (channels.includes(saved.channel)) filterChannel(saved.channel);
        if (statuses.includes(saved.status)) filterStatus(saved.status);
      }
    } catch {
      /* Ignore an unreadable preference. */
    }
    load(true);
    // The route remounts this screen when its address changes.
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
  const ready = [...(data?.ready ?? [])].sort(
    (a, b) => a.planned.localeCompare(b.planned) || a.id.localeCompare(b.id),
  );
  const taken = (data?.items ?? [])
    .filter((p) => pending.includes(p.status))
    .map((p) => p.due);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus(), [selected]);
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
      "Moved to " + when(local) + ".",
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
      data-chip={p.id}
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
      <span>
        <ChannelIcon name={p.channel} small />
        <span>{clock(p.local)}</span> <span>{channelName(p.channel)}</span>
      </span>
      <em>{p.title}</em>
      <small>{stateName(p.status)}</small>
    </button>
  );
  function close() {
    const id = selected;
    select("");
    document.querySelector<HTMLElement>('[data-chip="' + id + '"]')?.focus();
  }
  const days: string[] = [];
  for (let d = from; d <= to; d = day(d, 1)) days.push(d);
  const cancellable = inRange.filter(
    (p) =>
      pending.includes(p.status) || ["failed", "blocked"].includes(p.status),
  );
  const picked = cancellable.filter((p) => checked.includes(p.id));
  return (
    <main className="page">
      <PageHead
        title="Calendar"
        actions={
          owner && (
            <Button
              variant={data.paused ? "default" : "outline"}
              disabled={busy}
              onClick={() =>
                act(
                  { action: data.paused ? "resume" : "pause" },
                  data.paused ? "Deliveries resumed." : "Deliveries paused.",
                )
              }
            >
              {data.paused ? <Play aria-hidden /> : <Pause aria-hidden />}
              {data.paused ? "Resume deliveries" : "Pause all"}
            </Button>
          )
        }
      >
        {data
          ? "Posts use campaign time. Today follows " +
            place(timezone) +
            ". " +
            (owner
              ? "Drag a post to move it, or open it to change the time."
              : data.role === "reviewer"
                ? "Only posts assigned to you appear here."
                : "Open a post to see its delivery status.")
          : ""}
      </PageHead>
      {message && (
        <p role="alert" className="banner bad pinned">
          {message}
        </p>
      )}
      {info && (
        <p role="status" className="banner">
          {info}
        </p>
      )}
      {data?.paused && (
        <p className="banner warn">
          <strong>All deliveries are paused.</strong> {data.pauseReason}
        </p>
      )}
      {!!data?.overdue && (
        <p role="alert" className="banner warn">
          {data.overdue} overdue. Check that the worker is running.
        </p>
      )}
      {!data ? (
        !message && <Loading rows={2} />
      ) : (
        <fieldset disabled={busy}>
          {owner && (
            <ReadyPanel
              wid={wid}
              ready={ready}
              demo={data.demo}
              taken={taken}
              schedule={schedule}
            />
          )}
          {urgent.length > 0 && (
            <section className="card stack tight mb-4">
              <h2>
                Needs attention
                <Pill tone="warn">{urgent.length}</Pill>
              </h2>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                {urgent.map((p) => (
                  <div key={p.id}>
                    {chip(p)}
                    <small className="meta mt-1">
                      {when(p.local.slice(0, 10))}
                    </small>
                  </div>
                ))}
              </div>
            </section>
          )}
          <section className="card stack">
            <div className="row between">
              <div className="row">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Previous"
                  onClick={() => step(-1)}
                >
                  <ChevronLeft />
                </Button>
                <Button variant="outline" onClick={() => go(undefined)}>
                  Today
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Next"
                  onClick={() => step(1)}
                >
                  <ChevronRight />
                </Button>
                <h2 className="ml-2 text-lg!">
                  {view === "week"
                    ? when(from) + " to " + when(to)
                    : new Date(date).toLocaleDateString("en-US", {
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                      })}
                </h2>
              </div>
              <div className="segments">
                {views.map(([key, name, Icon]) => (
                  <button
                    key={key}
                    aria-pressed={view === key}
                    onClick={() => show(key)}
                  >
                    <Icon aria-hidden />
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="fields">
              <label>
                Go to date
                <input
                  type="date"
                  value={date}
                  onChange={(e) => e.target.value && go(e.target.value)}
                />
              </label>
              <label>
                Channel
                <select
                  value={channel}
                  onChange={(e) => filterChannel(e.target.value)}
                >
                  <option value="">All channels</option>
                  {channels.map((c) => (
                    <option key={c} value={c}>
                      {channelName(c)}
                    </option>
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
                      {stateName(s)}
                    </option>
                  ))}
                </select>
              </label>
              {(channel || status) && (
                <Button
                  variant="ghost"
                  className="justify-self-start"
                  onClick={() => {
                    filterChannel("");
                    filterStatus("");
                  }}
                >
                  Reset filters
                </Button>
              )}
            </div>
            {view !== "list" ? (
              <div
                className={"grid-days" + (view === "week" ? " week-view" : "")}
              >
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <div key={d} className="weekday">
                    {d}
                  </div>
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
                      (inRange.some((p) => p.local.startsWith(d))
                        ? ""
                        : " free") +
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
                      const p = data.items.find(
                        (x) => x.id === e.dataTransfer.getData("text/plain"),
                      );
                      if (owner && p && p.local.slice(0, 10) !== d)
                        move(p, d + p.local.slice(10));
                    }}
                  >
                    <time dateTime={d}>
                      {Number(d.slice(8))}
                      {d === today ? " today" : ""}
                    </time>
                    {inRange
                      .filter((p) => p.local.slice(0, 10) === d)
                      .map(chip)}
                  </div>
                ))}
              </div>
            ) : (
              <>
                {owner && cancellable.length > 0 && (
                  <div className="row">
                    <Button
                      variant="outline"
                      size="sm"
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
                    {confirming && picked.length ? (
                      <>
                        <Button
                          variant="danger"
                          size="sm"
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
                                " cancelled. You can schedule them again.",
                            )
                          }
                        >
                          Confirm cancelling {picked.length}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => confirm(false)}
                        >
                          Keep scheduled
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!picked.length}
                        onClick={() => confirm(true)}
                      >
                        Cancel selected
                      </Button>
                    )}
                    <span role="status" className="meta">
                      {picked.length} selected
                    </span>
                  </div>
                )}
                <div className="stack">
                  {inRange.map((p, i) => {
                    const d = p.local.slice(0, 10);
                    return (
                      <div key={p.id}>
                        {inRange[i - 1]?.local.slice(0, 10) !== d && (
                          <h3 className="mb-1">
                            {when(d)}
                            {d === today ? ", today" : ""}
                          </h3>
                        )}
                        <div className="flex items-center gap-3">
                          {owner && cancellable.includes(p) && (
                            <input
                              type="checkbox"
                              aria-label={
                                "Select " +
                                channelName(p.channel) +
                                " " +
                                p.local
                              }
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
                          <div className="min-w-0 flex-1">{chip(p)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {!inRange.length &&
              (view === "list" ? (
                <Empty icon={CalendarDays} title="Nothing in this month">
                  <p>
                    {matches.length || channel || status
                      ? "Try another month or reset the filters."
                      : "Approved posts show up here once they are scheduled."}
                  </p>
                </Empty>
              ) : (
                <p className="hint">
                  Nothing is scheduled in this {view}. Approved posts show up
                  here once they are scheduled.
                </p>
              ))}
          </section>
          {current && (
            <section
              ref={panel}
              tabIndex={-1}
              className="drawer stack"
              aria-label="Delivery details"
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
              }}
            >
              <div className="row between">
                <span className="flex items-center gap-2.5 text-sm font-semibold">
                  <ChannelIcon name={current.channel} />
                  {channelName(current.channel)}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close details"
                  onClick={close}
                >
                  <X />
                </Button>
              </div>
              <h2>{current.title}</h2>
              <div className="row">
                <Pill state={current.status} />
                {current.simulated && <Pill>Simulation</Pill>}
              </div>
              {current.reason && (
                <p role="status" className="banner warn mb-0!">
                  {current.reason}
                </p>
              )}
              <dl className="facts">
                <div>
                  <dt>Goes to</dt>
                  <dd>{current.destination}</dd>
                </div>
                <div>
                  <dt>{zone(current.timezone)}</dt>
                  <dd>{when(current.local)}</dd>
                </div>
                <div>
                  <dt>Exact time</dt>
                  <dd>{utc(current.due)}</dd>
                </div>
                {current.article && (
                  <div>
                    <dt>Links to</dt>
                    <dd>{current.article}</dd>
                  </div>
                )}
                <div>
                  <dt>Delivery attempts</dt>
                  <dd>{current.attempts ?? 0}</dd>
                </div>
                {current.nextAttempt && (
                  <div>
                    <dt>Next retry</dt>
                    <dd>{utc(current.nextAttempt)}</dd>
                  </div>
                )}
                {current.articlePost && (
                  <div>
                    <dt>Website article</dt>
                    <dd>
                      {current.simulated ? (
                        "Simulated #" + current.articlePost.id
                      ) : (
                        <a
                          className="link"
                          href={current.articlePost.link}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open article
                        </a>
                      )}
                    </dd>
                  </div>
                )}
                {current.receipt && (
                  <div>
                    <dt>
                      {current.receipt.simulated
                        ? "Simulated receipt"
                        : "Receipt"}
                    </dt>
                    <dd>{current.receipt.remoteId}</dd>
                  </div>
                )}
              </dl>
              {[
                "uncertain",
                "blocked",
                "failed",
                "confirmed",
                "waiting_dependency",
              ].includes(current.status) && (
                <Link
                  className="btn-link"
                  href={"/workspace/reviews/" + wid + "?item=" + current.review}
                >
                  {current.status === "uncertain"
                    ? "Settle this in the Approval queue"
                    : "Open this approval"}
                </Link>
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
                <div className="inset stack">
                  <div className="row">
                    <Button
                      variant="outline"
                      size="sm"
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
                      size="sm"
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
                  <div className="row">
                    <Button
                      disabled={!value}
                      onClick={() => move(current, value, fold)}
                    >
                      Save new time
                    </Button>
                    {current.status !== "cancelled" && (
                      <Button
                        variant="danger"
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
                </div>
              )}
              <details className="more">
                <summary>History</summary>
                <div className="divided">
                  {current.history.map((h, i) => (
                    <p key={i}>
                      <strong>{stateName(h.action)}</strong> {utc(h.at)}{" "}
                      {h.text}
                    </p>
                  ))}
                </div>
              </details>
            </section>
          )}
        </fieldset>
      )}
    </main>
  );
}
