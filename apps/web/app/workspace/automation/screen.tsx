"use client";
import { channelName } from "../../../../../packages/contracts/website";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Workflow,
  Flag,
  MessageSquareText,
  ChartColumn,
  Webhook,
  Mail,
  CalendarClock,
} from "lucide-react";
import { Conditions, Decision, RuleEditor, readConditions } from "./conditions";
import { Waiting } from "./waiting";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import type {
  AutomationCommand,
  AutomationData,
  RulePreview,
} from "../../../../../packages/contracts/agency";
import {
  ChannelIcon,
  Loading,
  PageHead,
  Pill,
  place,
  readable,
  when,
  zone,
} from "../ui";
const days = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export function AutomationScreen({ wid }: { wid: string }) {
  const root = "/v1/workspaces/" + wid + "/automation";
  const [preview, show] = useState<RulePreview>();
  async function simulate(
    body: Extract<AutomationCommand, { action: "rule_preview" }>,
  ) {
    wait(true);
    notify("");
    inform("");
    show(undefined);
    try {
      show(await request<RulePreview>(root, body));
    } catch (error) {
      notify((error as Error).message);
    } finally {
      wait(false);
    }
  }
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
      <div className="row">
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
                "Run requested. Check Past runs for the outcome.",
              )
            }
          >
            Create drafts now
          </Button>
        )}
        {revoking === row.id ? (
          <Button variant="danger" onClick={() => set("revoked")}>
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
    <main className="page">
      <PageHead
        title="Automation"
        actions={
          data && (
            <>
              <Link
                className="btn-link"
                prefetch={false}
                href={"/workspace/automation/" + wid + "/builder"}
              >
                <Workflow aria-hidden size={17} />
                Workflow builder
              </Link>
              {data.features?.crm && (
                <Link
                  className="btn-link"
                  prefetch={false}
                  href={"/workspace/automation/" + wid + "/crm"}
                >
                  <Webhook aria-hidden size={17} />
                  CRM webhook
                </Link>
              )}
              {data.features?.reports && (
                <Link
                  className="btn-link"
                  prefetch={false}
                  href={"/workspace/automation/" + wid + "/reports"}
                >
                  <ChartColumn aria-hidden size={17} />
                  Weekly reports
                </Link>
              )}
              {data.features?.followups && (
                <Link
                  className="btn-link"
                  prefetch={false}
                  href={"/workspace/automation/" + wid + "/emails"}
                >
                  <Mail aria-hidden size={17} />
                  Email follow-up
                </Link>
              )}
              {data.features?.inbox && (
                <Link
                  className="btn-link"
                  prefetch={false}
                  href={"/workspace/inbox/" + wid}
                >
                  <MessageSquareText size={17} aria-hidden />
                  Open inbox
                </Link>
              )}
              {data.features?.pilot && (
                <Link
                  className="btn-link"
                  prefetch={false}
                  href={"/workspace/automation/" + wid + "/pilot"}
                >
                  <Flag size={17} aria-hidden />
                  Client pilot
                </Link>
              )}
            </>
          )
        }
      >
        Rules only create drafts. Every new version needs a reviewer&apos;s
        approval before it can be delivered.
      </PageHead>
      {message && (
        <p role="alert" className="banner bad pinned">
          {message}
        </p>
      )}
      {info && (
        <p role="status" className="banner pinned">
          {info}
        </p>
      )}
      {!data ? (
        !message && <Loading />
      ) : (
        <fieldset disabled={busy} className="gp-workflows">
          <div className="cols main-aside">
            <div className="stack gap-[18px]!">
              <section className="card stack">
                <h2>Authorize a batch</h2>
                <p>
                  You authorize these exact versions for their planned times.
                  Each one is scheduled after its reviewer approves it. A
                  changed version needs a new batch.
                </p>
                {!data.candidates.length && (
                  <p>
                    No items are available. Submit an item for a connected
                    channel, or create a website draft first.
                  </p>
                )}
                {!!data.candidates.length && (
                  <>
                    <div className="stack tight">
                      {data.candidates.map((c) => (
                        <label key={c.id} className="inset">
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
                          />
                          <ChannelIcon name={c.channel} small />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold">
                              {c.title}
                            </span>
                            <small className="meta">
                              {when(c.planned)} {zone(c.timezone)}, goes to{" "}
                              {c.destination}
                            </small>
                          </span>
                          <Pill state={c.state} />
                        </label>
                      ))}
                    </div>
                    <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
                      <label>
                        Batch name
                        <input
                          maxLength={80}
                          value={name}
                          placeholder="First week"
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
                              items: picked.map(({ id, hash }) => ({
                                id,
                                hash,
                              })),
                            },
                            "Batch authorized.",
                          )
                        }
                      >
                        Authorize {picked.length} selected
                      </Button>
                    </div>
                  </>
                )}
              </section>
              {data.batches.map((b) => (
                <section
                  className="card stack"
                  key={b.id}
                  aria-label={"Batch " + b.name}
                >
                  <div className="row between">
                    <h2>{b.name}</h2>
                    <Pill state={b.state} />
                  </div>
                  {b.state === "paused" && (
                    <p>Scheduled items stay held until you resume.</p>
                  )}
                  <div className="divided">
                    {b.items.map((i) => (
                      <div key={i.id} className="flex items-start gap-3">
                        <ChannelIcon name={i.channel} />
                        <div className="min-w-0 flex-1">
                          <h3>{i.title}</h3>
                          <small className="meta">{when(i.planned)}</small>
                          {i.reason && <p>{i.reason}</p>}
                        </div>
                        <Pill state={i.status ?? i.state} />
                      </div>
                    ))}
                  </div>
                  {controls("batch", b)}
                </section>
              ))}
              {data.rules.map((r) => (
                <section
                  className="card stack"
                  key={r.id}
                  aria-label={"Rule " + r.campaign}
                >
                  <div className="row between">
                    <h2>{readable(r.campaign)}</h2>
                    <Pill state={r.state === "revoked" ? undefined : r.state}>
                      {r.state === "revoked" ? "Revoked" : undefined}
                    </Pill>
                  </div>
                  <p>
                    Every {days[r.weekday]} at {r.time}, {zone(r.timezone)}.
                    Drafts go to {r.reviewer}.
                  </p>
                  <p>
                    <strong>
                      {r.used} of {r.cap}
                    </strong>{" "}
                    drafts this month.
                    {r.state === "active" &&
                      " Next run " + when(r.next, r.timezone) + "."}
                  </p>
                  {r.reason && (
                    <p role="alert" className="banner warn">
                      {r.reason}
                    </p>
                  )}
                  {r.state === "revoked" && <p>Existing drafts were kept.</p>}
                  {!!r.runs.length && (
                    <details className="more">
                      <summary>Past runs ({r.runs.length})</summary>
                      <div className="divided">
                        {r.runs.map((x) => (
                          <p key={x.at}>
                            <strong>{when(x.at, r.timezone)}</strong>{" "}
                            {x.created} drafts. {x.reason}
                          </p>
                        ))}
                      </div>
                    </details>
                  )}
                  {r.state !== "revoked" && (
                    <RuleEditor
                      key={r.id + ":" + r.revision}
                      root={root}
                      rule={r}
                      save={act}
                    />
                  )}
                  {r.runs[0]?.reason?.startsWith("Skipped.") && (
                    <p className="banner warn">Last run · {r.runs[0].reason}</p>
                  )}
                  {controls("rule", r)}
                </section>
              ))}
              <section className="card stack gp-rule-new" id="new-rule">
                <h2>
                  <CalendarClock size={19} aria-hidden />
                  Weekly draft rule
                </h2>
                {data.campaigns.length ? (
                  <form
                    method="post"
                    className="gp-rule-form"
                    onChange={() => show(undefined)}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      const fields = {
                        conditions: readConditions(f),
                        campaign: String(f.get("campaign")),
                        reviewer: String(f.get("reviewer")),
                        weekday: Number(f.get("weekday")),
                        time: String(f.get("time")).slice(0, 5),
                        cap: Number(f.get("cap")),
                      };
                      show(undefined);
                      const button = (e.nativeEvent as SubmitEvent).submitter;
                      if (button?.getAttribute("value") === "create")
                        void act(
                          { action: "rule", ...fields },
                          "Rule created.",
                        );
                      else void simulate({ action: "rule_preview", ...fields });
                    }}
                  >
                    <div className="stack">
                      <label>
                        Campaign
                        <select name="campaign" required>
                          {data.campaigns.map((c) => (
                            <option key={c.id} value={c.id}>
                              {readable(c.label)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Draft reviewer
                        <select name="reviewer" required>
                          {data.reviewers.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.email}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="grid grid-cols-2 gap-3">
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
                          Time ({place(data.timezone)})
                          <input
                            type="time"
                            name="time"
                            defaultValue="09:00"
                            required
                          />
                        </label>
                      </div>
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
                      <p className="hint">
                        Each run drafts the next seven days of the plan. After
                        the last week it continues with the same brief.
                      </p>
                    </div>
                    <Conditions />
                    <div className="stack gp-rule-result">
                      <b>Review before activating</b>
                      <p className="hint">
                        Preview with current workspace data. Conditions are
                        checked again at run time.
                      </p>
                      <div className="row">
                        <Button variant="outline" type="submit" value="preview">
                          Preview rule
                        </Button>
                        <Button type="submit" value="create">
                          Create rule
                        </Button>
                      </div>
                      <div aria-live="polite">
                        {preview && (
                          <section
                            className="gp-rule-preview stack tight"
                            aria-label="Rule preview"
                          >
                            <strong>
                              First run · {when(preview.next, preview.timezone)}
                            </strong>
                            <p>{place(preview.timezone)} · Current plan only</p>
                            <Decision result={preview.check} />
                            <b>
                              {preview.drafts.length}{" "}
                              {preview.drafts.length === 1 ? "draft" : "drafts"}{" "}
                              for review
                            </b>
                            {preview.drafts.map((d, i) => (
                              <div className="row" key={i}>
                                <ChannelIcon name={d.channel} />
                                {channelName(d.channel)} · {when(d.date)}
                              </div>
                            ))}
                            <p>
                              Already in review history · {preview.reviewed}
                              <br />
                              Over the monthly cap · {preview.limited}
                            </p>
                            {preview.continues && (
                              <p>
                                This window extends beyond the plan. New
                                campaign items are excluded from this estimate.
                              </p>
                            )}
                            <small>
                              Nothing saved or sent. The actual run checks
                              access, approved sources and available credits
                              again.
                            </small>
                          </section>
                        )}
                      </div>
                    </div>
                  </form>
                ) : (
                  <p>Compile a campaign plan first.</p>
                )}
              </section>
            </div>
            <div className="stack gap-[18px]!">
              <section className="card stack">
                <h2>Client reviewer</h2>
                <label>
                  Editors send items to
                  <select
                    value={data.defaultReviewer ?? ""}
                    onChange={(e) =>
                      act(
                        {
                          action: "reviewer",
                          reviewer: e.target.value || null,
                        },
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
              <Waiting
                key={JSON.stringify(data.waiting)}
                data={data}
                save={(rules) =>
                  void act({ action: "waiting", rules }, "Saved.")
                }
              />
            </div>
          </div>
        </fieldset>
      )}
    </main>
  );
}
