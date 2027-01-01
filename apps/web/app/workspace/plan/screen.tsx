"use client";
import { channelName } from "../../../../../packages/contracts/website";
import { useState, useEffect, type ComponentProps } from "react";
import Link from "next/link";
import { ArrowRight, Copy, RefreshCw, Sparkles, Undo2 } from "lucide-react";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import {
  type Library,
  type Brief,
  type Campaign,
  type Plan,
  parseCommand,
  channels,
  day,
  defaultDays,
  weekdays,
  sample,
} from "../../../../../packages/contracts/planner";
import type { Idea } from "../../../../../packages/contracts/tools";
import { Assistant } from "../assistant";
import { useGuard } from "../shell";
import { ChannelIcon, Empty, Loading, PageHead, Pill, when, zone } from "../ui";
const max = (c: string) => (c === "WordPress" ? 4 : 12);
const print = (b?: Brief) => JSON.stringify(b, Object.keys(b ?? {}).sort());
const question = "Your changes here are not saved. Continue without them?";
export function PlanScreen({
  workspace: w,
  command,
  ideaId,
}: {
  command?: string;
  ideaId?: string;
  workspace: {
    id: string;
    name: string;
    timezone: string;
    locale: string;
    role: string;
  };
}) {
  const root = "/v1/workspaces/" + w.id + "/campaigns";
  const [library, setLibrary] = useState<Library>(),
    [campaign, setCampaign] = useState<Campaign>(),
    [brief, setBrief] = useState<Brief>(),
    // What the form showed before anybody typed.
    [start, setStart] = useState<Brief>(),
    [weeks, setWeeks] = useState<Plan["weeks"]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [idea, setIdea] = useState<Idea>();
  const saved = campaign?.snapshot;
  const unsaved =
    print(brief) !== print(start) ||
    (!!saved &&
      !saved.cancelled &&
      JSON.stringify(weeks) !== JSON.stringify(saved.plan?.weeks ?? []));
  useGuard(!busy && unsaved, question);
  const drop = () => !unsaved || confirm(question);
  function select(lib: Library, c?: Campaign, text = "") {
    setCampaign(c);
    setWeeks(c?.snapshot.plan?.weeks ?? []);
    const next = c?.snapshot.brief ?? {
      command: text,
      goal: "",
      audience: lib.audience,
      source: lib.sources[0]?.id ?? "",
      start: "",
      time: "10:00",
      timezone: w.timezone,
      cta: lib.ctas[0] ?? "",
      budget: 5,
      frequency: 2,
      blackouts: "",
      WordPress: 1,
      Facebook: 2,
      Instagram: 2,
      LinkedIn: 0,
      "Google Business": 0,
      Threads: 0,
      Pinterest: 0,
    };
    setBrief(next);
    setStart(next);
    setMessage("");
    setError("");
  }
  // The command bar and the Ideas board open a new brief with their text.
  async function begin(lib: Library) {
    let text = command ?? "";
    if (ideaId) {
      const source = (
        await request<Idea[]>("/v1/workspaces/" + w.id + "/ideas")
      ).find((i) => i.id === ideaId);
      setIdea(source);
      text = source
        ? "Plan four weeks about: " +
          source.title +
          (source.note ? "\n" + source.note : "")
        : "";
    }
    select(lib, undefined, text);
    setMessage(
      text
        ? "Your text is in a new brief. Extract the fields, or fill them in yourself."
        : "This idea was deleted. Start a new brief here.",
    );
  }
  useEffect(() => {
    let active = true;
    request<Library>(root)
      .then((lib) => {
        if (active) {
          setLibrary(lib);
          if (command || ideaId) return begin(lib);
          const wanted = new URLSearchParams(location.search).get("campaign");
          select(
            lib,
            lib.campaigns.find((c) => c.id === wanted) ?? lib.campaigns[0],
          );
        }
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
    // Workspace routes remount on id changes.
  }, [root]);
  if (!library || !brief)
    return (
      <main className="page">
        <PageHead title="Campaign planner" />
        {error ? (
          <p role="alert" className="banner bad">
            {error}
          </p>
        ) : (
          <Loading />
        )}
      </main>
    );
  const b = brief,
    lib = library,
    plan = campaign?.snapshot.plan,
    closed = campaign?.snapshot.cancelled;
  const dirty =
    JSON.stringify(b, Object.keys(b).sort()) !==
    JSON.stringify(campaign?.snapshot.brief, Object.keys(b).sort());
  function update(data: Partial<Brief>) {
    setBrief({ ...b, ...data });
    setMessage("");
    setError("");
  }
  async function run(action: string, index?: number) {
    // These replace the form and do not send what was typed into it.
    if (["duplicate", "undo", "cancel"].includes(action) && !drop()) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await request<{ id: string }>(root, {
        action,
        id: campaign?.id,
        revision: campaign?.revision,
        brief: ["compile", "save"].includes(action) ? b : undefined,
        weeks: action === "edit" ? weeks : undefined,
        index,
      });
      if (idea?.stage === "new" && action === "compile") {
        // The plan is saved either way, so a changed idea only keeps its stage.
        await request("/v1/workspaces/" + w.id + "/ideas", {
          action: "move",
          id: idea.id,
          revision: idea.revision,
          stage: "planned",
        }).catch(() => undefined);
        setIdea(undefined);
      }
      const next = await request<Library>(root);
      setLibrary(next);
      select(
        next,
        next.campaigns.find((c) => c.id === result.id),
      );
      setMessage("Saved. Nothing is scheduled yet.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function interpret(live = false) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const fields = live
        ? (
            await request<{ fields: Partial<Brief> }>(root + "/interpret", {
              command: b.command,
            })
          ).fields
        : parseCommand(b.command);
      // A command without channels keeps the counts that are already there.
      const named = channels.some((c) => fields[c]);
      update({
        ...fields,
        ...(named
          ? {}
          : Object.fromEntries(channels.map((c) => [c, b[c] ?? 0]))),
        start: fields.start || b.start,
        time: fields.time || b.time,
        goal: fields.goal || b.goal,
        cta: fields.cta || b.cta,
      });
      setMessage(
        "Review extracted fields, dates and constraints before compiling.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function field(
    key: Exclude<keyof Brief, "days">,
    label: string,
    type = "text",
    props: ComponentProps<"input"> = {},
  ) {
    return (
      <label key={key}>
        {label}
        <input
          type={type}
          {...props}
          value={b[key] ?? 0}
          onChange={(e) =>
            update({
              [key]:
                type === "number" ? Number(e.target.value) : e.target.value,
            })
          }
        />
      </label>
    );
  }
  function change(i: number, apply: (w: Plan["weeks"][number]) => void) {
    const next = structuredClone(weeks);
    apply(next[i]!);
    setWeeks(next);
  }
  const pending = JSON.stringify(weeks) !== JSON.stringify(plan?.weeks ?? []);
  const days = b.days ?? defaultDays;
  const total = channels.reduce((n, c) => n + (b[c] ?? 0), 0);
  return (
    <main className="page">
      <PageHead
        title="Campaign planner"
        actions={
          plan &&
          !closed && (
            <Link
              className="btn-link primary"
              href={"/workspace/studio/" + w.id + "/" + campaign.id}
            >
              Open Content Studio
              <ArrowRight size={16} aria-hidden />
            </Link>
          )
        }
      >
        Turn one sentence into four weeks of dated drafts. Nothing is published
        from here.
      </PageHead>
      <div className="row mb-4">
        <select
          className="w-auto! max-w-full flex-1 basis-64 sm:max-w-md"
          aria-label="Saved campaigns"
          value={campaign?.id ?? ""}
          onChange={(e) => {
            const next = lib.campaigns.find((c) => c.id === e.target.value);
            if (drop()) select(lib, next);
          }}
        >
          <option value="">New campaign</option>
          {lib.campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.snapshot.cancelled ? "Cancelled: " : ""}
              {c.snapshot.brief.goal || "Untitled brief"}
              {c.snapshot.brief.start
                ? ", from " + when(c.snapshot.brief.start)
                : ""}
            </option>
          ))}
        </select>
        {campaign && (
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => run("duplicate")}
            >
              <Copy aria-hidden />
              Duplicate campaign
            </Button>
            {!closed && (
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => run("undo")}
                >
                  <Undo2 aria-hidden />
                  Undo
                </Button>
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() => run("cancel")}
                >
                  Cancel campaign
                </Button>
              </>
            )}
          </>
        )}
      </div>
      {error && (
        <p className="banner bad pinned" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="banner pinned" role="status">
          {message}
        </p>
      )}
      <fieldset disabled={busy || closed} className="command">
        <label>
          Command
          <textarea
            rows={3}
            value={b.command}
            placeholder="Plan four weeks for driveway cleaning. Two Facebook posts and one article. Send visitors to /quote at 10 am."
            onChange={(e) => update({ command: e.target.value })}
          />
        </label>
        <div className="row mt-3">
          <Button
            className="border-[#b9efc6]! bg-[#b9efc6]! text-[#0f3a38]! hover:bg-[#d3f7dc]!"
            onClick={() => interpret()}
          >
            <Sparkles aria-hidden />
            Extract fields
          </Button>
          <Button
            variant="outline"
            className="text-[#15302f]"
            onClick={() => update({ command: sample })}
          >
            Use sample
          </Button>
          {lib.live && (
            <Button
              variant="outline"
              className="text-[#15302f]"
              onClick={() => interpret(true)}
            >
              Send command to OpenAI (paid)
            </Button>
          )}
        </div>
        <p className="hint">
          Fills in channel counts, start date (YYYY-MM-DD), posting days, time
          and call to action. Check the other fields yourself.
        </p>
      </fieldset>
      <div className="cols aside-main">
        <fieldset disabled={busy || closed} className="card stack">
          <h2>Campaign brief</h2>
          {(!lib.ctas.length || !lib.sources.length) && (
            <p className="banner warn">
              Confirm an Offer and Call to action in{" "}
              <Link className="underline" href={"/workspace/brand/" + w.id}>
                Brand Hub
              </Link>{" "}
              first.
            </p>
          )}
          {field("goal", "Goal", "text", {
            placeholder: "More quote requests",
          })}
          {field("audience", "Audience")}
          <label>
            Approved service
            <select
              value={b.source}
              onChange={(e) => update({ source: e.target.value })}
            >
              <option value="">Select approved offer</option>
              {lib.sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.value}
                </option>
              ))}
            </select>
          </label>
          <label>
            CTA path
            <select
              value={b.cta}
              onChange={(e) => update({ cta: e.target.value })}
            >
              <option value="">Select approved CTA</option>
              {lib.ctas.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {field("start", "Start date", "date")}
            {field("time", "Local time", "time")}
          </div>
          <div>
            <h3 className="mb-2">Posts per channel</h3>
            <div className="counts">
              {channels.map((c) => (
                <label key={c}>
                  <ChannelIcon name={c} small />
                  {channelName(c)}
                  <input
                    type="number"
                    min={0}
                    max={max(c)}
                    value={b[c] ?? 0}
                    onChange={(e) => update({ [c]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {field("budget", "Credit budget", "number", { min: 0, max: 9999 })}
            {field("frequency", "Max per week", "number", { min: 1, max: 7 })}
          </div>
          <fieldset>
            <legend className="mb-2 text-[13.5px] font-semibold">
              Posting days
            </legend>
            <div className="days">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <label key={d}>
                  <input
                    type="checkbox"
                    aria-label={weekdays[d]}
                    checked={days.includes(d)}
                    onChange={(e) =>
                      update({
                        days: e.target.checked
                          ? [...days, d].sort()
                          : days.filter((x) => x !== d),
                      })
                    }
                  />
                  {weekdays[d]!.slice(0, 3)}
                </label>
              ))}
            </div>
          </fieldset>
          <p className={total > b.budget ? "banner warn" : ""}>
            Writing these {total} drafts will use {total} credits, within a
            limit of {b.budget}. Building the plan uses one more.
          </p>
          <details className="more">
            <summary>More options</summary>
            <div className="stack">
              {field("timezone", "Timezone")}
              {field("blackouts", "Blackouts (YYYY-MM-DD, comma separated)")}
            </div>
          </details>
          <div className="row">
            <Button disabled={!days.length} onClick={() => run("compile")}>
              {plan ? "Rebuild all weeks" : "Compile plan"}
            </Button>
            {!plan && (
              <Button variant="outline" onClick={() => run("save")}>
                Save brief
              </Button>
            )}
          </div>
          {plan && (
            <p className="hint">
              Rebuilding replaces all edits. Undo restores the previous version.
            </p>
          )}
        </fieldset>
        <section className="stack">
          {!plan ? (
            <Empty title="Your four weeks will show up here">
              <p>
                Fill in the brief and compile the plan. Posts land on the
                posting days you choose.
              </p>
            </Empty>
          ) : (
            <>
              <div className="card stack">
                <div className="row between">
                  <h2>{campaign.snapshot.brief.goal}</h2>
                  <Pill tone={closed ? "plain" : "info"}>
                    {closed ? "Cancelled" : "Draft plan"}
                  </Pill>
                </div>
                <p>
                  {plan.credits} deliverables from {plan.service}, at{" "}
                  {campaign.snapshot.brief.time}{" "}
                  {zone(campaign.snapshot.brief.timezone)}. Visitors go to{" "}
                  {campaign.snapshot.brief.cta}.
                </p>
                <details className="more">
                  <summary>Source and checks before launch</summary>
                  <div className="stack tight">
                    <p>{plan.url}</p>
                    <p>
                      Before launch:{" "}
                      {plan.audit.join(", ") || "Review source and CTA"}
                    </p>
                    <code className="code">
                      {JSON.stringify(campaign.snapshot.trace)}
                    </code>
                  </div>
                </details>
              </div>
              {dirty && (
                <p className="banner warn mb-0!">
                  Preview shows the saved brief. Rebuild to apply changes.
                </p>
              )}
              {!busy && !dirty && !closed && !pending && (
                <Assistant
                  key={campaign.id + ":" + campaign.revision}
                  endpoint={root + "/" + campaign.id + "/assist"}
                  revision={campaign.revision}
                  paid={!!lib.marketingAI && w.role === "owner"}
                  onApply={(result) => {
                    if (result.kind === "strategy") {
                      setWeeks(
                        weeks.map((week, i) =>
                          week.locked
                            ? week
                            : { ...week, goal: result.goals[i]! },
                        ),
                      );
                      setMessage(
                        "Review the new weekly goals, then save your edits.",
                      );
                    }
                  }}
                />
              )}
              <div className="weeks">
                {weeks.map((week, i) => (
                  <fieldset
                    className="card stack"
                    key={i}
                    disabled={busy || closed || dirty}
                  >
                    <div>
                      <h3>Week {i + 1}</h3>
                      <small className="meta">
                        {when(day(campaign.snapshot.brief.start, i * 7))} to{" "}
                        {when(day(campaign.snapshot.brief.start, i * 7 + 6))}
                      </small>
                    </div>
                    <label>
                      Week {i + 1} goal
                      <textarea
                        rows={3}
                        value={week.goal}
                        disabled={week.locked}
                        onChange={(e) =>
                          change(i, (v) => {
                            v.goal = e.target.value.replaceAll("\n", " ");
                          })
                        }
                      />
                    </label>
                    {week.items.map((item, j) => (
                      <div key={j} className="week-item">
                        <ChannelIcon name={item.channel} />
                        <label>
                          {channelName(item.channel)} date
                          <input
                            type="date"
                            disabled={item.locked}
                            value={item.date}
                            onChange={(e) =>
                              change(i, (v) => {
                                v.items[j]!.date = e.target.value;
                              })
                            }
                          />
                        </label>
                        <label className="lock">
                          <input
                            type="checkbox"
                            checked={item.locked}
                            onChange={() =>
                              change(i, (v) => {
                                v.items[j]!.locked = !v.items[j]!.locked;
                              })
                            }
                          />
                          Lock date
                        </label>
                      </div>
                    ))}
                    {!week.items.length && (
                      <p className="hint">No posts in this week.</p>
                    )}
                    <div className="row between mt-auto">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={pending || week.locked}
                        onClick={() => run("regenerate", i)}
                      >
                        <RefreshCw aria-hidden />
                        Regenerate week {i + 1}
                      </Button>
                      <label>
                        <input
                          type="checkbox"
                          checked={week.locked}
                          onChange={() =>
                            change(i, (v) => {
                              v.locked = !v.locked;
                            })
                          }
                        />
                        Lock goal
                      </label>
                    </div>
                  </fieldset>
                ))}
              </div>
              {!closed && (
                <div className="savebar bottom">
                  <Button
                    disabled={busy || dirty || !pending}
                    onClick={() => run("edit")}
                  >
                    Save edits
                  </Button>
                  <span className="hint">
                    {pending
                      ? "Week edits are not saved yet."
                      : "All week edits are saved."}
                  </span>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
