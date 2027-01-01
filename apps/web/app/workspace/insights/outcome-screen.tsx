"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  ChartNoAxesCombined,
  CheckCircle2,
} from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import { wall } from "../../../../../packages/contracts/calendar";
import {
  empty,
  fields,
  figures,
  funnel,
  guidance,
  moneyFields,
  readNumber,
  segments,
  stages,
  summary,
  period,
  previous,
  type Segment,
  type Report,
  type Field,
  type Figures,
} from "../../../../../packages/contracts/outcomes";
import type { Monthly } from "../../../../../packages/contracts/sales";
import type { Economics } from "../../../../../packages/contracts/economics";
import { day } from "../../../../../packages/contracts/planner";
import { request } from "../../request";
import { Loading, monthName, PageHead } from "../ui";
import { useGuard, useShell, useWhen } from "../shell";
import styles from "./performance.module.css";

const keys = Object.keys(fields) as Field[];
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
// Zero below a target is still zero, not -$0.00.
const money = (amount: number | null) =>
  amount === null ? "—" : usd.format(amount / 100 || 0);
const display = (v: Figures) =>
  Object.fromEntries(
    keys.map((k) => {
      const value = v[k];
      return [
        k,
        value === null
          ? ""
          : moneyFields.includes(k)
            ? (value / 100).toFixed(2)
            : String(value),
      ];
    }),
  ) as Record<Field, string>;
const warning = "Discard unsaved marketing figures?";
function shift(month: string, step: number) {
  const d = new Date(month + "-01T00:00Z");
  d.setUTCMonth(d.getUTCMonth() + step);
  return d.toISOString().slice(0, 7);
}
export function OutcomeScreen({ wid }: { wid: string }) {
  const { current, busy, error } = useShell();
  const [segment, pick] = useState<Segment>("B2B"),
    [chosen, choose] = useState(""),
    [dirty, mark] = useState(false),
    [saving, wait] = useState(false);
  const month =
    chosen ||
    (current?.id === wid ? wall(Date.now(), current.timezone).slice(0, 7) : "");
  const leave = () => !dirty || (!saving && confirm(warning));
  useGuard(dirty, warning);
  function move(next: string, s: Segment) {
    if (
      (s !== segment || month !== next) &&
      period.safeParse(next).success &&
      leave()
    ) {
      mark(false);
      choose(next);
      pick(s);
    }
  }
  const back = "/workspace/insights/" + wid;
  if (!busy && current?.id !== wid)
    return (
      <main className="page">
        <h1>Marketing performance</h1>
        <p role="alert">{error || "Workspace unavailable"}</p>
        <Link href="/workspace" className="link">
          Go to my workspaces
        </Link>
      </main>
    );
  return (
    <main className={"page " + styles.root}>
      <PageHead
        title="Marketing performance"
        over={
          <Link
            href={back}
            className="link inline-flex items-center gap-1"
            onNavigate={(e) => {
              if (!leave()) e.preventDefault();
            }}
          >
            <ArrowLeft size={15} aria-hidden /> Insights
          </Link>
        }
      >
        Owner view · Monthly figures entered by you, in USD.
      </PageHead>
      <div className={styles.toolbar}>
        <div className="segments" role="group" aria-label="Business model">
          {segments.map((s) => (
            <button
              type="button"
              key={s}
              disabled={saving}
              aria-pressed={s === segment}
              onClick={() => move(month, s)}
            >
              {s}
            </button>
          ))}
        </div>
        <div className={styles.date}>
          <Button
            variant="outline"
            size="icon"
            disabled={!month || saving || month === "2000-01"}
            aria-label="Previous month"
            onClick={() => move(shift(month, -1), segment)}
          >
            <ArrowLeft aria-hidden />
          </Button>
          <input
            aria-label="Report month"
            type="month"
            min="2000-01"
            max="2099-12"
            disabled={saving}
            value={month}
            onChange={(e) => move(e.target.value, segment)}
          />
          <Button
            variant="outline"
            size="icon"
            disabled={!month || saving || month === "2099-12"}
            aria-label="Next month"
            onClick={() => move(shift(month, 1), segment)}
          >
            <ArrowRight aria-hidden />
          </Button>
        </div>
      </div>
      {month ? (
        <ReportForm
          key={month + segment}
          {...{ wid, month, segment, dirty, mark, saving, wait }}
        />
      ) : (
        <Loading />
      )}
    </main>
  );
}

function ReportForm({
  wid,
  month,
  segment,
  dirty,
  mark,
  saving,
  wait,
}: {
  wid: string;
  month: string;
  segment: Segment;
  dirty: boolean;
  mark: (b: boolean) => void;
  saving: boolean;
  wait: (b: boolean) => void;
}) {
  const path = "/v1/workspaces/" + wid + "/outcomes";
  const [attempt, reload] = useState(0);
  const [ledger, reconcile] = useState<Monthly | null>(),
    [ledgerError, alertLedger] = useState(false),
    [ads, importAds] = useState<number | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    request<Monthly>(
      "/v1/workspaces/" +
        wid +
        "/sales/monthly?month=" +
        month +
        "&segment=" +
        segment,
      undefined,
      undefined,
      ctrl.signal,
    )
      .then((summary) => {
        if (ctrl.signal.aborted) return;
        reconcile(summary.activity ? summary : null);
        alertLedger(false);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) alertLedger(true);
      });
    // An optional source. The form works the same without it.
    request<Economics>(
      "/v1/workspaces/" +
        wid +
        "/economics?from=" +
        month +
        "-01&to=" +
        day(shift(month, 1) + "-01", -1),
      undefined,
      undefined,
      ctrl.signal,
    )
      .then((data) => {
        if (!ctrl.signal.aborted)
          importAds(
            data.months.find((m) => m.month === month && m.market === segment)
              ?.imported ?? null,
          );
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [wid, month, segment, attempt]);
  const [data, set] = useState<Report>(),
    [error, fail] = useState(""),
    [draft, edit] = useState(() => display(empty())),
    [saved, notify] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    request<Report>(
      path + "?month=" + month + "&segment=" + segment,
      undefined,
      undefined,
      ctrl.signal,
    )
      .then((result) => {
        if (!ctrl.signal.aborted) {
          set(result);
          edit(display(result.current?.figures ?? empty()));
        }
      })
      .catch((e: Error) => {
        if (!ctrl.signal.aborted) fail(e.message);
      });
    return () => ctrl.abort();
  }, [path, month, segment, attempt]);
  function retry() {
    if (dirty && !confirm(warning)) return;
    mark(false);
    set(undefined);
    fail("");
    notify(false);
    reload((n) => n + 1);
  }
  const when = useWhen();
  const alert = error && (
    <p role="alert" className="banner bad">
      {error}{" "}
      <button type="button" className="link" onClick={retry}>
        Reload figures
      </button>
    </p>
  );
  if (!data) return alert || <Loading />;
  const result = figures.safeParse(
    Object.fromEntries(
      keys.map((k) => [k, readNumber(draft[k], moneyFields.includes(k))]),
    ),
  );
  const issues = result.error?.issues ?? [];
  const v = result.data ?? empty(),
    previousRecord = data.previous,
    metrics = summary(v, previousRecord?.figures);
  const populated = Object.values(v).some((n) => n !== null);
  const stagesHere = stages[segment];
  const initial = display(data.current?.figures ?? empty());
  const revision = data.current?.revision ?? 0;
  const percent =
    metrics.conversion === null
      ? "—"
      : (100 * metrics.conversion).toFixed(1) + "%";
  const tiles = [
    ["Net sales", money(metrics.net), "Sales less refunds"],
    [
      "Contribution",
      money(metrics.contribution),
      "After direct costs and spend",
    ],
    [
      "Spend per new customer",
      money(metrics.acquisition),
      "Marketing spend ÷ new customers",
    ],
    [
      segment === "B2B" ? "Lead to win" : "Visit to purchase",
      percent,
      "Same entry cohort",
    ],
  ];
  function input(k: Field, label: string) {
    const cash = moneyFields.includes(k);
    const invalid = issues.find((i) => i.path[0] === k);
    return (
      <label key={k}>
        {label}
        <input
          value={draft[k]}
          inputMode={cash ? "decimal" : "numeric"}
          placeholder={cash ? "0.00" : "0"}
          maxLength={16}
          aria-invalid={!!invalid}
          aria-describedby={invalid ? "problem-" + k : undefined}
          onChange={(e) => {
            const next = { ...draft, [k]: e.target.value };
            edit(next);
            mark(keys.some((key) => next[key] !== initial[key]));
            notify(false);
          }}
        />
        {invalid && (
          <small id={"problem-" + k} className={styles.problem}>
            {invalid.code === "custom"
              ? invalid.message
              : cash
                ? "Use a positive amount or zero with up to two decimals."
                : "Use a whole number from 0 to 999,999,999."}
          </small>
        )}
      </label>
    );
  }
  async function save() {
    if (!dirty || saving || !populated || !result.success) return;
    wait(true);
    fail("");
    try {
      const response = await request<Report>(path, {
        month,
        segment,
        revision,
        figures: v,
      });
      set(response);
      edit(display(v));
      mark(false);
      notify(true);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function download() {
    const link = document.createElement("a");
    link.download = "performance-" + segment + "-" + month + ".json";
    link.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              source: "Owner-entered monthly totals",
              currency: "USD",
              moneyUnit: "cents",
              stages: stagesHere,
              record: data?.current,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <>
      <section className={styles.summary} aria-label="Performance summary">
        <div className={styles.heading}>
          <span>
            <ChartNoAxesCombined size={19} aria-hidden />{" "}
            {segment === "B2B" ? "Business sales" : "Consumer sales"}
          </span>
          <small>
            {dirty
              ? "Unsaved preview"
              : data.current
                ? "Saved · Version " + revision
                : "No saved figures"}
          </small>
        </div>
        <dl>
          {tiles.map(([label, value, detail]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <span>{value}</span>
                <small>{detail}</small>
              </dd>
            </div>
          ))}
        </dl>
        <p>
          {!result.success
            ? "Correct the highlighted fields to update the preview."
            : !populated
              ? "Start with your monthly figures below. A dash means the result is not available."
              : guidance(v, segment)}
        </p>
      </section>
      <div className={styles.comparison}>
        {[
          ["Budget remaining", money(metrics.balance)],
          [
            "Sales vs target",
            money(metrics.gap === null ? null : -metrics.gap),
          ],
          ["Sales vs " + monthName(previous(month)), money(metrics.delta)],
        ].map(([title, value]) => (
          <div key={title}>
            <span>{title}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className={styles.grid}>
          <fieldset className="card stack" disabled={saving}>
            <legend className="sr-only">Monthly totals</legend>
            <h2>Monthly totals</h2>
            {ledgerError && (
              <p role="alert">
                Sales CRM unavailable. Check recorded totals before saving.
              </p>
            )}
            {ledger && !ledgerError && (
              <div className="stack">
                <b>Sales CRM · {monthName(month)}</b>
                <p>
                  Payments {money(ledger.sales)} · Refunds{" "}
                  {money(ledger.refunds)} · First-time buyers {ledger.customers}
                </p>
                {ledger.sales === readNumber(draft.sales, true) &&
                ledger.refunds === readNumber(draft.refunds, true) &&
                ledger.customers === readNumber(draft.customers, false) ? (
                  <p>Matches recorded totals.</p>
                ) : (
                  <>
                    <p className="hint">
                      These figures differ. Replace the three fields below, then
                      review and save. Other fields stay unchanged.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        edit({
                          ...draft,
                          sales: (ledger.sales / 100).toFixed(2),
                          refunds: (ledger.refunds / 100).toFixed(2),
                          customers: String(ledger.customers),
                        });
                        mark(true);
                        notify(false);
                      }}
                    >
                      Use recorded totals
                    </Button>
                  </>
                )}
              </div>
            )}
            {ads !== null && (
              <div className="stack">
                <b>Imported ad costs · {monthName(month)}</b>
                {ads === readNumber(draft.spend, true) ? (
                  <p>{money(ads)} · Matches marketing spend.</p>
                ) : (
                  <>
                    <p className="hint">
                      {money(ads)} from your ad accounts. Add agency fees and
                      tools yourself if you count them as marketing.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        edit({ ...draft, spend: (ads / 100).toFixed(2) });
                        mark(true);
                        notify(false);
                      }}
                    >
                      Use imported spend
                    </Button>
                  </>
                )}
              </div>
            )}
            <p className="hint">
              Enter amounts in USD. Keep marketing spend separate from direct
              costs. Leave unknowns blank.
            </p>
            <div className={styles.inputs}>
              {moneyFields.map((k) => input(k, fields[k]))}
              {input("customers", fields.customers)}
            </div>
          </fieldset>
          <fieldset className="card stack" disabled={saving}>
            <legend className="sr-only">Conversion funnel</legend>
            <h2>{segment === "B2B" ? "Sales pipeline" : "Shopping funnel"}</h2>
            <p className="hint">
              {segment === "B2B"
                ? "Count distinct leads that entered this month and reached each stage, even if they closed later."
                : "Count distinct sessions started this month that reached each stage in order. Count each session once per stage."}
            </p>
            {funnel.map((key, i) => (
              <div className={styles.stage} key={key}>
                {input(key, stagesHere[i]!)}
                <progress
                  aria-label={stagesHere[i] + " share of entries"}
                  max={v.first || 1}
                  value={v.first ? (v[key] ?? 0) : 0}
                  hidden={!v.first || v[key] === null}
                />
              </div>
            ))}
          </fieldset>
        </div>
        <p className="hint">
          Record each sale in one segment only. Monthly sales and first-time
          customers reflect the reporting month. Funnel progress tracks a cohort
          and does not establish marketing attribution.
        </p>
        {alert}
        <div className={styles.toolbar}>
          <div role="status">
            {saved ? (
              <span className={styles.heading}>
                <CheckCircle2 size={16} aria-hidden /> Figures saved
              </span>
            ) : dirty ? (
              "Unsaved changes"
            ) : data.current ? (
              "Saved " + when(data.current.updated)
            ) : (
              "Enter at least one figure to save."
            )}
          </div>
          <div className="row">
            {data.current && (
              <Button
                type="button"
                variant="outline"
                disabled={dirty || saving}
                onClick={download}
              >
                <Download aria-hidden />
                Export JSON
              </Button>
            )}
            <Button
              type="submit"
              disabled={!dirty || !populated || saving || !result.success}
            >
              {saving ? "Saving…" : "Save figures"}
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}
