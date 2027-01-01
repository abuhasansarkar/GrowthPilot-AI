"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Upload } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  models,
  platforms,
  readCosts,
  type Cost,
  type CostPreview,
  type Economics,
  type Platform,
} from "../../../../../packages/contracts/economics";
import { wall } from "../../../../../packages/contracts/calendar";
import { day } from "../../../../../packages/contracts/planner";
import {
  segments,
  type Segment,
} from "../../../../../packages/contracts/outcomes";
import { usd } from "../../../../../packages/contracts/strategy";
import { request } from "../../request";
import { useShell } from "../shell";
import { Empty, Loading, monthName, PageHead, Pill, readable } from "../ui";
import {
  InWorkspace,
  Messages,
  onSubmit,
  text,
  useResource,
  type Resource,
} from "../resource";
import css from "./performance.module.css";
const credit = (n: number) => String(Math.round(n * 100) / 100);
export function EconomicsScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Ad costs">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
function Workspace({ wid }: { wid: string }) {
  const { current } = useShell();
  const today = wall(Date.now(), current!.timezone).slice(0, 10);
  const [days, choose] = useState(30);
  const base = "/v1/workspaces/" + wid + "/economics";
  const view = useResource<Economics>(
    base + "?from=" + day(today, 1 - days) + "&to=" + today,
  );
  const { data } = view;
  return (
    <main className={"page " + css.root}>
      <PageHead
        title="Ad costs"
        over={
          <Link
            href={"/workspace/insights/" + wid}
            className="link inline-flex items-center gap-1"
          >
            <ArrowLeft size={15} aria-hidden /> Insights
          </Link>
        }
        actions={
          <Link
            className="btn-link"
            href={"/workspace/insights/" + wid + "/ads"}
          >
            Ad previews
          </Link>
        }
      >
        Import what you spent, then compare it with leads and recorded sales.
      </PageHead>
      <div
        className="segments justify-self-start"
        role="group"
        aria-label="Period"
      >
        {[7, 30, 90].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === days}
            onClick={() => choose(n)}
          >
            {n} days
          </button>
        ))}
      </div>
      <Messages {...view} retry={() => void view.load()} />
      {!data && !view.error && <Loading />}
      {data && (
        <>
          <section className={css.summary} aria-label="Period totals">
            <dl>
              {(
                [
                  [
                    "Ad spend",
                    usd(data.total.spend),
                    data.total.unassigned
                      ? usd(data.total.unassigned) + " without a campaign"
                      : "Imported from your ad accounts",
                  ],
                  [
                    "Form leads",
                    String(data.total.leads),
                    data.total.unknown + " with an unknown source",
                  ],
                  [
                    "Spend per lead",
                    data.total.spend && data.total.leads
                      ? usd(Math.round(data.total.spend / data.total.leads))
                      : "—",
                    "Includes leads that did not come from ads",
                  ],
                  [
                    "Net sales",
                    usd(data.total.net),
                    "Payments less refunds in Sales CRM",
                  ],
                ] as const
              ).map(([name, value, note]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    <span>{value}</span>
                    <small>{note}</small>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <Campaigns data={data} />
          <Channels data={data} />
          <Months data={data} wid={wid} />
          <Import view={{ ...view, data }} base={base} today={today} />
          <Entries costs={data.costs} />
        </>
      )}
    </main>
  );
}
function Campaigns({ data }: { data: Economics }) {
  return (
    <section className="card stack" aria-labelledby="campaigns-title">
      <h2 id="campaigns-title">Campaigns</h2>
      {!data.campaigns.length ? (
        <p>
          No campaign has a cost, a lead or a sale in this period. Choose a
          campaign when you import costs and when you open a sale.
        </p>
      ) : (
        <div
          className="scroll"
          tabIndex={0}
          role="region"
          aria-label="Campaign results"
        >
          <table className="table">
            <thead>
              <tr>
                {[
                  "Campaign",
                  "Spend",
                  "Leads",
                  "New customers",
                  "Net sales",
                  "Suggestion",
                ].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className={h === "Suggestion" ? "text-left" : undefined}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.campaigns.map((c) => (
                <tr key={c.id}>
                  <th scope="row">
                    {readable(c.title)}
                    <span className="block font-normal">
                      {c.markets.join(" and ")}
                    </span>
                  </th>
                  <td>{usd(c.spend)}</td>
                  <td>{c.leads}</td>
                  <td>{c.customers}</td>
                  <td>
                    {usd(c.net)}
                    {!!c.other && (
                      <span className="block whitespace-normal">
                        {usd(c.other)} more in the other market
                      </span>
                    )}
                  </td>
                  <td className="min-w-60 text-left whitespace-normal">
                    {c.advice}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">
        Leads belong to the last tracked click in the seven days before the
        form. Sales belong to the campaign you chose in Sales CRM and count only
        in the market that the ad cost was imported for. A suggestion never
        changes a budget.
      </p>
    </section>
  );
}
function Channels({ data }: { data: Economics }) {
  return (
    <section className="card stack" aria-labelledby="channels-title">
      <h2 id="channels-title">Which channel helped?</h2>
      {!data.channels.length ? (
        <p>No lead with a known click in this period.</p>
      ) : (
        <>
          <p className="meta">
            Every column adds up to {data.total.leads - data.total.unknown}.
          </p>
          <div
            className="scroll"
            tabIndex={0}
            role="region"
            aria-label="Channel credit"
          >
            <table className="table">
              <caption className="sr-only">
                Leads credited to each channel
              </caption>
              <thead>
                <tr>
                  <th scope="col">Channel</th>
                  {Object.values(models).map((name) => (
                    <th key={name} scope="col">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.channels.map((c) => (
                  <tr key={c.name}>
                    <th scope="row">{c.name}</th>
                    <td>{credit(c.first)}</td>
                    <td>{credit(c.last)}</td>
                    <td>{credit(c.linear)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="hint">
        These are three ways to share the same leads. Use one at a time. A
        channel that ranks high in all three is a safer choice than one that
        leads a single column.
      </p>
    </section>
  );
}
function Months({ data, wid }: { data: Economics; wid: string }) {
  if (!data.months.length) return null;
  return (
    <section className="card stack" aria-labelledby="months-title">
      <h2 id="months-title">Compare with monthly spend</h2>
      <div
        className="scroll"
        tabIndex={0}
        role="region"
        aria-label="Monthly comparison"
      >
        <table className="table">
          <thead>
            <tr>
              {["Month", "Imported", "Monthly figure", "Status"].map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.months.map((m) => (
              <tr key={m.month + m.market}>
                <th scope="row">
                  {monthName(m.month)} · {m.market}
                </th>
                <td>{usd(m.imported)}</td>
                <td>{m.saved === null ? "Not entered" : usd(m.saved)}</td>
                <td>
                  <Pill tone={m.saved === m.imported ? "good" : "warn"}>
                    {m.saved === m.imported
                      ? "Match"
                      : m.saved === null
                        ? "Missing"
                        : usd(Math.abs(m.saved - m.imported)) + " apart"}
                  </Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        Agency fees and tools can explain a higher monthly figure. The two
        numbers are never added together.{" "}
        <Link
          className="link"
          href={"/workspace/insights/" + wid + "/performance"}
        >
          Open monthly figures
        </Link>
      </p>
    </section>
  );
}
function Import({
  view,
  base,
  today,
}: {
  view: Resource<Economics> & { data: Economics };
  base: string;
  today: string;
}) {
  const { data, busy, run, load, mark, version, fail } = view;
  const [preview, show] = useState<CostPreview>(),
    [problems, list] = useState<{ line: number; reason: string }[]>([]);
  async function check(rows: Cost[]) {
    const result = await run(
      () => request<CostPreview>(base + "/preview", rows),
      "Check the preview, then import it.",
    );
    if (result) {
      show(result);
      mark(true);
    }
  }
  async function file(f: FormData) {
    const input = f.get("file");
    if (!(input instanceof File) || !input.size || input.size > 1000000)
      return fail("Choose a CSV file up to 1 MB.");
    const result = readCosts(await input.text(), {
      platform: text(f, "platform") as Platform,
      market: text(f, "market") as Segment,
      campaign: text(f, "campaign") || null,
    });
    list(result.problems);
    if (!result.problems.length) await check(result.rows);
  }
  async function one(f: FormData) {
    // The same reader checks a typed row and a file.
    const quote = (s: string) => '"' + s.replaceAll('"', '""') + '"';
    const result = readCosts(
      "Day,Campaign,Cost\n" +
        [text(f, "day"), text(f, "label"), text(f, "amount")]
          .map(quote)
          .join(","),
      {
        platform: text(f, "platform") as Platform,
        market: text(f, "market") as Segment,
        campaign: text(f, "campaign") || null,
      },
    );
    list(result.problems);
    if (!result.problems.length) await check(result.rows);
  }
  const choices = (
    <>
      <label>
        Ad platform
        <select name="platform">
          {platforms.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label>
        Market
        <select name="market">
          {segments.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <label>
        Campaign here
        <select name="campaign">
          <option value="">Not assigned</option>
          {data.choices.map((c) => (
            <option key={c.id} value={c.id}>
              {readable(c.title)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
  const issues = !!problems.length && (
    <div role="alert" className="banner bad">
      <b>Nothing was imported. Correct these lines:</b>
      <ul>
        {problems.slice(0, 8).map((p) => (
          <li key={p.line + p.reason}>
            Line {p.line}: {p.reason}
          </li>
        ))}
        {problems.length > 8 && <li>And {problems.length - 8} more.</li>}
      </ul>
    </div>
  );
  if (preview)
    return (
      <section className="card stack" aria-labelledby="preview-title">
        <h2 id="preview-title">Check this import</h2>
        <p>
          {preview.added} new, {preview.changed.length} changed, {preview.same}{" "}
          already saved. Total {usd(preview.total)}.
        </p>
        {!!preview.changed.length && (
          <div className="banner warn">
            <b>The platform corrected these days. Your import replaces them:</b>
            <ul>
              {preview.changed.slice(0, 20).map((c) => (
                <li key={c.day + c.label}>
                  {readable(c.day)} · {c.label}: {usd(c.before)} to{" "}
                  {usd(c.after)}
                </li>
              ))}
              {preview.changed.length > 20 && (
                <li>And {preview.changed.length - 20} more.</li>
              )}
            </ul>
          </div>
        )}
        <div className="row">
          <Button
            disabled={busy || !(preview.added + preview.changed.length)}
            onClick={async () => {
              const { rows, expires, signature } = preview;
              const saved = await run(
                () => request(base, { rows, expires, signature }),
                "Costs imported.",
              );
              if (saved) {
                show(undefined);
                await load();
              }
            }}
          >
            Import {usd(preview.total)}
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              mark(false);
              show(undefined);
            }}
          >
            Cancel
          </Button>
        </div>
      </section>
    );
  return (
    <section className="card stack" aria-labelledby="import-title">
      <h2 id="import-title">
        <Upload aria-hidden /> Import ad costs
      </h2>
      <p>
        Export a daily report with Day, Campaign and Cost from your ad account.
        USD only, up to 300 rows. Importing the same file twice adds nothing.
      </p>
      {issues}
      <form
        key={"f" + version}
        className="stack"
        onChange={() => mark(true)}
        onSubmit={onSubmit((f) => void file(f))}
      >
        <div className="fields">
          <label>
            CSV file
            <input
              name="file"
              type="file"
              required
              accept=".csv,.tsv,text/csv"
            />
          </label>
          {choices}
        </div>
        <div>
          <Button type="submit" disabled={busy}>
            Check file
          </Button>
        </div>
      </form>
      <details className="more">
        <summary>Enter one day by hand</summary>
        <form
          key={"o" + version}
          className="stack"
          onChange={() => mark(true)}
          onSubmit={onSubmit((f) => void one(f))}
        >
          <div className="fields">
            <label>
              Day
              <input
                name="day"
                type="date"
                required
                max={today}
                defaultValue={today}
              />
            </label>
            <label>
              Name in the ad account
              <input name="label" required maxLength={160} />
            </label>
            <label>
              Cost in USD
              <input
                name="amount"
                required
                inputMode="decimal"
                maxLength={13}
              />
            </label>
            {choices}
          </div>
          <div>
            <Button type="submit" variant="outline" disabled={busy}>
              Check cost
            </Button>
          </div>
        </form>
      </details>
    </section>
  );
}
function Entries({ costs }: { costs: Cost[] }) {
  if (!costs.length)
    return (
      <Empty title="No costs in this period">
        <p>Import a report to see where the money went.</p>
      </Empty>
    );
  return (
    <details className="more card">
      <summary>Imported days · {costs.length}</summary>
      <div
        className="scroll"
        tabIndex={0}
        role="region"
        aria-label="Imported days"
      >
        <table className="table">
          <caption>To undo a day, import it again with a cost of 0.</caption>
          <thead>
            <tr>
              {["Day", "Platform", "Name", "Market", "Cost"].map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {costs.map((c) => (
              <tr key={c.ref}>
                <th scope="row">{readable(c.day)}</th>
                <td>{c.platform}</td>
                <td>{c.label}</td>
                <td>{c.market}</td>
                <td>{usd(c.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
