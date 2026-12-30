"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ChartColumn,
  CalendarClock,
  RefreshCw,
  Clock3,
  History,
} from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import type {
  ReportView,
  Digest,
  Plan,
} from "../../../../../packages/contracts/reports";
import { request } from "../../request";
import { Loading, PageHead } from "../ui";
import { useGuard } from "../shell";
const days = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const stamp = (s: string, zone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(s));
function Counts({ item }: { item: Digest }) {
  return (
    <>
      <p className="hint">
        {stamp(item.from, item.timezone)} – {stamp(item.to, item.timezone)} ·{" "}
        {item.timezone}
      </p>
      <dl className="gp-report-grid">
        {(
          [
            ["Quote requests", item.counts.quotes],
            ["Email confirmations", item.counts.confirmations],
            ["CRM updates queued", item.counts.updates],
            ["Unsubscribes", item.counts.withdrawals],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value.toLocaleString("en-GB")}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
export function ReportsScreen({ wid }: { wid: string }) {
  const path = "/v1/workspaces/" + wid + "/weekly-reports";
  const [view, set] = useState<ReportView>(),
    [draft, edit] = useState<Plan>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [info, tell] = useState("");
  const dirty =
    !!view &&
    !!draft &&
    (view.plan.weekday !== draft.weekday || view.plan.clock !== draft.clock);
  useGuard(dirty, "Discard schedule changes?");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const next = await request<ReportView>(
        path,
        undefined,
        undefined,
        signal,
      );
      if (!signal?.aborted) {
        set(next);
        edit(next.plan);
        fail("");
      }
    },
    [path],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal).catch((e) => {
      if (!c.signal.aborted) fail(e.message);
    });
    return () => c.abort();
  }, [load]);
  async function save(plan?: Plan) {
    wait(true);
    fail("");
    tell("");
    try {
      if (plan) await request(path, plan);
      await load();
      tell(
        !plan
          ? "Reports refreshed."
          : plan.active
            ? "Weekly schedule saved."
            : "Reports paused. Your history is still available.",
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="page gp-emails gp-crm">
      <PageHead
        title="Weekly reports"
        over={
          <Link className="link" href={"/workspace/automation/" + wid}>
            <ArrowLeft size={14} aria-hidden />
            Automation
          </Link>
        }
        actions={
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (!dirty || confirm("Discard schedule changes?")) void save();
            }}
          >
            <RefreshCw size={15} aria-hidden />
            Refresh
          </Button>
        }
      >
        Review quote activity and CRM handoffs in a private workspace report.
      </PageHead>
      {error && (
        <div role="alert" className="banner bad">
          {error}
        </div>
      )}
      {info && (
        <div role="status" className="banner">
          {info}
        </div>
      )}
      {!view || !draft ? (
        !error && <Loading />
      ) : (
        <div className="stack">
          <section className="card gp-mail-head row between">
            <div>
              <h2>
                <CalendarClock aria-hidden />
                Weekly snapshot{" "}
                <span>
                  {view.next
                    ? "Scheduled"
                    : view.plan.revision
                      ? "Paused"
                      : "Not scheduled"}
                </span>
              </h2>
              <p>
                {view.next
                  ? "Next report · " +
                    stamp(view.next, view.timezone) +
                    " · " +
                    view.timezone
                  : "Choose a day and time for your first report."}
              </p>
            </div>
            {view.plan.active && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  if (!dirty || confirm("Discard changes and pause reports?"))
                    void save({ ...view.plan, active: false });
                }}
              >
                Pause reports
              </Button>
            )}
          </section>
          {view.issue && (
            <p className="banner bad" role="alert">
              {view.issue}
            </p>
          )}
          <div className="cols main-aside">
            <div className="stack">
              <section className="card stack">
                <h2>
                  <ChartColumn aria-hidden />
                  Last seven days
                </h2>
                <Counts item={view.preview} />
                <small>
                  Preview through the last full minute. Counts include local
                  test activity only. They measure events, so one person may
                  appear in several totals.
                </small>
              </section>
              <section className="card stack">
                <h2>
                  <History aria-hidden />
                  Report history
                </h2>
                {view.history.length ? (
                  view.history.map((item) => (
                    <details key={item.to} className="gp-contact">
                      <summary>
                        Week ending {stamp(item.to, item.timezone)}
                      </summary>
                      <Counts item={item} />
                    </details>
                  ))
                ) : (
                  <p>
                    Your first scheduled report will appear here. The latest 12
                    reports are shown.
                  </p>
                )}
              </section>
            </div>
            <form
              className="card stack"
              onSubmit={(e) => {
                e.preventDefault();
                void save({ ...draft, active: true });
              }}
            >
              <h2>
                <Clock3 aria-hidden />
                Schedule
              </h2>
              <label>
                Day of week
                <select
                  value={draft.weekday}
                  disabled={busy}
                  onChange={(e) => {
                    tell("");
                    edit({ ...draft, weekday: Number(e.target.value) });
                  }}
                >
                  {days.map((day, i) => (
                    <option value={i} key={day}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Report time
                <input
                  type="time"
                  required
                  value={draft.clock}
                  disabled={busy}
                  onChange={(e) => {
                    tell("");
                    edit({ ...draft, clock: e.target.value });
                  }}
                />
              </label>
              <small>Workspace time · {view.timezone}</small>
              <Button
                type="submit"
                disabled={busy || (!dirty && view.plan.active)}
              >
                {view.plan.active
                  ? "Save schedule"
                  : view.plan.revision
                    ? "Resume reports"
                    : "Enable weekly reports"}
              </Button>
              <p className="hint">
                Only the workspace owner can view these reports. No emails are
                sent.
              </p>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
