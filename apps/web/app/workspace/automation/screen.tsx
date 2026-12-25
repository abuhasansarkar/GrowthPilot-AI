"use client";
import { useCallback, useEffect, useState } from "react";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import type {
  AutomationCommand,
  AutomationData,
} from "../../../../../packages/contracts/agency";
import "../plan/styles.css";
import "../reviews/styles.css";
const days = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const say = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ");
export function AutomationScreen({ wid }: { wid: string }) {
  const root = "/v1/workspaces/" + wid + "/automation";
  const [data, setData] = useState<AutomationData>(),
    [checked, check] = useState<string[]>([]),
    [name, rename] = useState(""),
    [revoking, revoke] = useState(""),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const refresh = useCallback(async () => {
    setData(await request<AutomationData>(root));
  }, [root]);
  useEffect(() => {
    const run = () => refresh().catch((e) => notify(e.message));
    void run();
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, 10000);
    return () => clearInterval(timer);
  }, [refresh]);
  async function act(body: AutomationCommand, done: string) {
    wait(true);
    notify("");
    inform("");
    try {
      await request(root, body);
      check([]);
      revoke("");
      inform(done);
      if (body.action === "batch") rename("");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      await refresh().catch((e) => notify(e.message));
      wait(false);
    }
  }
  const picked = (data?.candidates ?? []).filter((c) => checked.includes(c.id));
  // Pause keeps the schedule. Revoking needs a second press.
  const controls = (
    kind: "batch" | "rule",
    row: { id: string; state: string; revision: number },
  ) => {
    const label = kind === "batch" ? "Batch" : "Rule";
    const set = (state: "active" | "paused" | "revoked") =>
      act(
        {
          action: kind === "batch" ? "batch_state" : "rule_state",
          id: row.id,
          revision: row.revision,
          state,
        },
        label +
          { active: " resumed.", paused: " paused.", revoked: " revoked." }[
            state
          ],
      );
    if (row.state === "revoked") return null;
    return (
      <div className="tools">
        <Button
          variant="outline"
          onClick={() => set(row.state === "active" ? "paused" : "active")}
        >
          {row.state === "active" ? "Pause " : "Resume "}
          {kind}
        </Button>
        {kind === "rule" && row.state === "active" && (
          <Button
            variant="outline"
            onClick={() =>
              act(
                { action: "rule_run", id: row.id, revision: row.revision },
                "Drafts will be created shortly.",
              )
            }
          >
            Create drafts now
          </Button>
        )}
        {revoking === row.id ? (
          <Button onClick={() => set("revoked")}>
            Confirm revoking {kind}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => revoke(row.id)}>
            Revoke {kind}
          </Button>
        )}
      </div>
    );
  };
  return (
    <main className="planner reviews">
      <a href="/workspace">Workspace</a> /{" "}
      <a href={"/workspace/calendar/" + wid}>Calendar</a>
      <p className="tag">
        {data?.name ?? (message ? "Unavailable" : "Loading")}
      </p>
      <h1>Automation</h1>
      <p>
        Rules only create drafts. Every new version needs a reviewer&apos;s
        approval before it can be delivered.
      </p>
      {message && (
        <p role="alert" className="notice">
          {message}
        </p>
      )}
      {info && <p role="status">{info}</p>}
      {data && (
        <fieldset disabled={busy}>
          <section className="box">
            <h2>Client reviewer</h2>
            <label>
              Editors send items to
              <select
                value={data.defaultReviewer ?? ""}
                onChange={(e) =>
                  act(
                    { action: "reviewer", reviewer: e.target.value || null },
                    "Default reviewer saved.",
                  )
                }
              >
                <option value="">Workspace owner</option>
                {data.reviewers
                  .filter((r) => r.role === "reviewer")
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.email}
                    </option>
                  ))}
              </select>
            </label>
          </section>
          <section className="box">
            <h2>Authorize a batch</h2>
            <p>
              You authorize these exact versions for their planned times. Each
              one is scheduled after its reviewer approves it. A changed version
              needs a new batch.
            </p>
            {!data.candidates.length && (
              <p>
                No items are available. Submit a Facebook item for review, or
                create a WordPress draft first.
              </p>
            )}
            {data.candidates.map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  checked={checked.includes(c.id)}
                  onChange={(e) =>
                    check(
                      e.target.checked
                        ? [...checked, c.id]
                        : checked.filter((x) => x !== c.id),
                    )
                  }
                />{" "}
                {c.channel} {c.planned.replace("T", " ")} {c.timezone} /{" "}
                {c.title} / {c.destination} / {say(c.state)}
              </label>
            ))}
            {!!data.candidates.length && (
              <>
                <label>
                  Batch name
                  <input
                    maxLength={80}
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                  />
                </label>
                <Button
                  disabled={
                    !name.trim() || !picked.length || picked.length > 30
                  }
                  onClick={() =>
                    act(
                      {
                        action: "batch",
                        name,
                        items: picked.map(({ id, hash }) => ({ id, hash })),
                      },
                      "Batch authorized.",
                    )
                  }
                >
                  Authorize {picked.length} selected
                </Button>
              </>
            )}
          </section>
          {data.batches.map((b) => (
            <section className="box" key={b.id} aria-label={"Batch " + b.name}>
              <h2>{b.name}</h2>
              <p>
                <strong>{say(b.state)}</strong>
                {b.state === "paused" &&
                  ". Scheduled items stay held until you resume."}
              </p>
              {b.items.map((i) => (
                <p key={i.id}>
                  {i.channel} {i.planned.replace("T", " ")} / {i.title}
                  <br />
                  {i.status ? say(i.status) : say(i.state)}
                  {i.reason && " / " + i.reason}
                </p>
              ))}
              {controls("batch", b)}
            </section>
          ))}
          <section className="box">
            <h2>Weekly draft rule</h2>
            {data.campaigns.length ? (
              <form
                method="post"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void act(
                    {
                      action: "rule",
                      campaign: String(f.get("campaign")),
                      reviewer: String(f.get("reviewer")),
                      weekday: Number(f.get("weekday")),
                      time: String(f.get("time")).slice(0, 5),
                      cap: Number(f.get("cap")),
                    },
                    "Rule created.",
                  );
                }}
              >
                <label>
                  Campaign
                  <select name="campaign">
                    {data.campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Draft reviewer
                  <select name="reviewer">
                    {data.reviewers.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.email}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="tools">
                  <label>
                    Day
                    <select name="weekday" defaultValue="1">
                      {days.map((d, i) => (
                        <option key={d} value={i}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Time ({data.timezone})
                    <input
                      type="time"
                      name="time"
                      defaultValue="09:00"
                      required
                    />
                  </label>
                  <label>
                    Monthly draft cap
                    <input
                      type="number"
                      name="cap"
                      min={1}
                      max={100}
                      defaultValue={8}
                      required
                    />
                  </label>
                </div>
                <p>
                  Each run drafts the next seven days of the plan. After the
                  last week it continues with the same brief.
                </p>
                <Button>Create rule</Button>
              </form>
            ) : (
              <p>Compile a campaign plan first.</p>
            )}
          </section>
          {data.rules.map((r) => (
            <section
              className="box"
              key={r.id}
              aria-label={"Rule " + r.campaign}
            >
              <h2>{r.campaign}</h2>
              <p>
                <strong>{say(r.state)}</strong> / {days[r.weekday]} {r.time}{" "}
                {r.timezone} / Reviewer {r.reviewer}
                <br />
                {r.used} of {r.cap} drafts this month
                {r.state === "active" &&
                  " / Next " + r.next.slice(0, 16).replace("T", " ") + " UTC"}
              </p>
              {r.reason && <p role="alert">{r.reason}</p>}
              {r.state === "revoked" && <p>Existing drafts were kept.</p>}
              {r.runs.map((x) => (
                <p key={x.at}>
                  {x.at.slice(0, 16).replace("T", " ")} UTC / {x.created} drafts
                  {x.reason && " / " + x.reason}
                </p>
              ))}
              {controls("rule", r)}
            </section>
          ))}
        </fieldset>
      )}
    </main>
  );
}
