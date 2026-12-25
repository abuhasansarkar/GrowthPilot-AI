"use client";
import { useState, useEffect } from "react";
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
  sample,
} from "../../../../../packages/contracts/planner";
import "./styles.css";
export function PlanScreen({
  workspace: w,
}: {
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
    [weeks, setWeeks] = useState<Plan["weeks"]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  function select(lib: Library, c?: Campaign) {
    setCampaign(c);
    setWeeks(c?.snapshot.plan?.weeks ?? []);
    setBrief(
      c?.snapshot.brief ?? {
        command: "",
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
      },
    );
    setMessage("");
  }
  useEffect(() => {
    let active = true;
    request<Library>(root)
      .then((lib) => {
        if (active) {
          setLibrary(lib);
          select(lib, lib.campaigns[0]);
        }
      })
      .catch((e) => setMessage(e.message));
    return () => {
      active = false;
    };
    // Workspace routes remount on id changes.
  }, [root]);
  if (!library || !brief)
    return (
      <main className="planner">
        <a href="/workspace">Back to workspace</a>
        <h1>Campaign planner</h1>
        <p role="status">{message || "Loading planner..."}</p>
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
  }
  async function run(action: string, index?: number) {
    setBusy(true);
    try {
      const result = await request<{ id: string }>(root, {
        action,
        id: campaign?.id,
        revision: campaign?.revision,
        brief: ["compile", "save"].includes(action) ? b : undefined,
        weeks: action === "edit" ? weeks : undefined,
        index,
      });
      const next = await request<Library>(root);
      setLibrary(next);
      select(
        next,
        next.campaigns.find((c) => c.id === result.id),
      );
      setMessage("Saved locally. No publishing scheduled.");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function interpret(live = false) {
    setBusy(true);
    try {
      const fields = live
        ? (
            await request<{ fields: Partial<Brief> }>(root + "/interpret", {
              command: b.command,
            })
          ).fields
        : parseCommand(b.command);
      update({
        ...fields,
        start: fields.start || b.start,
        time: fields.time || b.time,
        goal: fields.goal || b.goal,
        cta: fields.cta || b.cta,
      });
      setMessage(
        "Review extracted fields, dates and constraints before compiling.",
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function field(key: keyof Brief, label: string, type = "text") {
    return (
      <label key={key}>
        {label}
        <input
          type={type}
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
  return (
    <main className="planner">
      <a href="/workspace">Back to workspace</a> &middot;{" "}
      <a href={"/workspace/brand/" + w.id}>Brand Hub</a>
      <p className="tag">{w.name} / Draft only</p>
      <h1>Campaign planner</h1>
      <div className="tools">
        <select
          aria-label="Saved campaigns"
          value={campaign?.id ?? ""}
          onChange={(e) =>
            select(
              lib,
              lib.campaigns.find((c) => c.id === e.target.value),
            )
          }
        >
          <option value="">New campaign</option>
          {lib.campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.snapshot.cancelled ? "Cancelled - " : ""}
              {c.snapshot.brief.goal || "Brief"} / {c.snapshot.brief.start} /{" "}
              {c.id.slice(0, 6)}
            </option>
          ))}
        </select>
        {campaign && (
          <>
            <Button disabled={busy} onClick={() => run("duplicate")}>
              Duplicate campaign
            </Button>
            {!closed && (
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => run("undo")}
                >
                  Undo
                </Button>
                <Button
                  variant="outline"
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
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <div className="layout">
        <fieldset disabled={busy || closed} className="box">
          <h2>Campaign brief</h2>
          <label>
            Command
            <textarea
              rows={6}
              value={b.command}
              onChange={(e) => update({ command: e.target.value })}
            />
          </label>
          <div className="tools">
            <Button
              variant="outline"
              onClick={() => update({ command: sample })}
            >
              Use sample
            </Button>
            <Button onClick={() => interpret()}>Extract fields</Button>
            {lib.live && (
              <Button onClick={() => interpret(true)}>
                Send command to OpenAI (paid)
              </Button>
            )}
          </div>
          <small>
            Local extraction covers channel counts, ISO start date, time and
            CTA. Check all other instructions manually.
          </small>
          {field("goal", "Goal")}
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
          {(!lib.ctas.length || !lib.sources.length) && (
            <p>Confirm an Offer and Call to action in Brand Hub first.</p>
          )}
          <div className="pair">
            {field("start", "Start date", "date")}
            {field("time", "Local time", "time")}
          </div>
          {field("timezone", "Timezone")}
          {field("blackouts", "Blackouts (YYYY-MM-DD, comma separated)")}
          <div className="pair">
            {field("budget", "Credit budget", "number")}
            {field("frequency", "Max per week", "number")}
          </div>
          <div className="tools">
            {channels.map((c) => field(c, c, "number"))}
          </div>
          <p>
            Estimate: {channels.reduce((n, c) => n + (b[c] ?? 0), 0)} credits
            &middot; Local cost $0
          </p>
          <div className="tools">
            {!plan && (
              <Button variant="outline" onClick={() => run("save")}>
                Save brief
              </Button>
            )}
            <Button onClick={() => run("compile")}>
              {plan ? "Rebuild all weeks" : "Compile plan"}
            </Button>
          </div>
          {plan && (
            <small>
              Rebuilding replaces all edits. Undo restores the previous version.
            </small>
          )}
        </fieldset>
        <section className="box">
          <p className="tag">{closed ? "Cancelled" : "Four-week preview"}</p>
          <h2>
            {plan
              ? campaign.snapshot.brief.goal
              : "Start with an approved service"}
          </h2>
          <p>
            Tuesday and Thursday by default. One credit per deliverable. Drafts
            require review. No automatic publication, asset upload or reporting.
          </p>
          {plan && (
            <>
              <p>
                {!closed && (
                  <a
                    className="block mb-3"
                    href={"/workspace/studio/" + w.id + "/" + campaign.id}
                  >
                    Open Content Studio
                  </a>
                )}
                {plan.credits} deliverables &middot;{" "}
                {campaign.snapshot.brief.time}{" "}
                {campaign.snapshot.brief.timezone} &middot; CTA{" "}
                {campaign.snapshot.brief.cta}
              </p>
              <p>
                Source: {plan.service} / {plan.url}
              </p>
              <p>
                Before launch:{" "}
                {plan.audit.join(", ") || "Review source and CTA"}
              </p>
              {dirty && (
                <p>Preview shows the saved brief. Rebuild to apply changes.</p>
              )}
              {weeks.map((week, i) => (
                <fieldset
                  className="week"
                  key={i}
                  disabled={busy || closed || dirty}
                >
                  <h3>
                    Week {i + 1} &middot;{" "}
                    {day(campaign.snapshot.brief.start, i * 7)} to{" "}
                    {day(campaign.snapshot.brief.start, i * 7 + 6)}
                  </h3>
                  <label>
                    Week {i + 1} goal
                    <input
                      value={week.goal}
                      disabled={week.locked}
                      onChange={(e) =>
                        change(i, (v) => {
                          v.goal = e.target.value;
                        })
                      }
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={week.locked}
                      onChange={() =>
                        change(i, (v) => {
                          v.locked = !v.locked;
                        })
                      }
                    />{" "}
                    Lock goal
                  </label>
                  {week.items.map((item, j) => (
                    <div key={j} className="tools">
                      <label>
                        {item.channel} date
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
                      <label>
                        <input
                          type="checkbox"
                          checked={item.locked}
                          onChange={() =>
                            change(i, (v) => {
                              v.items[j]!.locked = !v.items[j]!.locked;
                            })
                          }
                        />{" "}
                        Lock date
                      </label>
                    </div>
                  ))}
                  <Button
                    variant="outline"
                    disabled={pending || week.locked}
                    onClick={() => run("regenerate", i)}
                  >
                    Regenerate week {i + 1}
                  </Button>
                </fieldset>
              ))}
              {!closed && (
                <Button
                  disabled={busy || dirty || !pending}
                  onClick={() => run("edit")}
                >
                  Save edits
                </Button>
              )}
              <details>
                <summary>Run trace</summary>
                <code>{JSON.stringify(campaign.snapshot.trace)}</code>
              </details>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
