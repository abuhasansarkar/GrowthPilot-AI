"use client";
import { channelName } from "../../../../../packages/contracts/website";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { opportunities } from "../../../../../packages/contracts/research";
function Keywords({ search: s }: { search: InsightsData["search"] }) {
  const picks = opportunities(s.byImpressions ?? s.queries, s.stale);
  if (!s.connection) return null;
  return (
    <details className="more" open>
      <summary>
        Keyword opportunities{s.connection.simulated ? " · Simulated" : ""}
      </summary>
      <p className="hint">
        Top 100 queries by impressions for this property and date range.
        Consider queries with 100+ impressions and either a top-ten position
        below 2% CTR or a position above 10 through 20. Intent is estimated from
        wording.
      </p>
      {s.stale ? (
        <p>Refresh Search Console before choosing a keyword.</p>
      ) : !picks.length ? (
        <p>No queries meet these thresholds.</p>
      ) : (
        <div className="divided">
          {picks.map((row) => (
            <article key={row.key} className="stack tight break-words">
              <strong>{row.key}</strong>
              <small>
                {row.intent} intent · {plain(row.impressions)} impressions ·{" "}
                {percent(row.ctr)} CTR · Position {rank(row.position)}
              </small>
              <p>{row.action}</p>
            </article>
          ))}
        </div>
      )}
    </details>
  );
}
import { Download, Link2, Lightbulb, Search, Target } from "lucide-react";
import { request } from "../../request";
import { useShell, useWhen } from "../shell";
import { ChannelIcon, Empty, Loading, PageHead, Pill, readable } from "../ui";
import { Daily } from "./chart";
import { Setup } from "./setup";
import {
  change,
  channelsTracked,
  reasons,
  type InsightsData,
  type Totals,
} from "../../../../../packages/contracts/insights";
import { wall } from "../../../../../packages/contracts/calendar";
import { day } from "../../../../../packages/contracts/planner";
const missing = "Unavailable";
const percent = (n: number | null) =>
  n === null ? missing : (n * 100).toFixed(1) + "%";
const plain = (n: number | null | undefined) =>
  n === null || n === undefined ? missing : n.toLocaleString("en-US");
const rank = (n: number | null) => (n === null ? missing : n.toFixed(1));
function trend(now: number, before: number | undefined) {
  if (before === undefined) return "No earlier data";
  const c = change(now, before);
  return (
    "Before: " +
    before.toLocaleString("en-US") +
    (c === null ? "" : " (" + (c > 0 ? "+" : "") + Math.round(c * 100) + "%)")
  );
}
function Figure({
  name,
  value,
  note,
}: {
  name: string;
  value: string;
  note?: string;
}) {
  return (
    <div>
      <dt>{name}</dt>
      <dd className={value === missing ? "none" : ""}>
        {value}
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}
function Table({
  title,
  head,
  rows,
}: {
  title: string;
  head: string[];
  rows: ReactNode[][];
}) {
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label={title}>
      <table className="table">
        <caption>{title}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, n) => (
                <td key={n}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
const rates = (rows: ({ key: string } & Totals)[]) =>
  rows.map((r) => [
    r.key,
    plain(r.clicks),
    plain(r.impressions),
    percent(r.ctr),
    rank(r.position),
  ]);
export function InsightsScreen({ wid }: { wid: string }) {
  const root = "/v1/workspaces/" + wid + "/insights";
  const [to, setTo] = useState(""),
    [from, setFrom] = useState(""),
    [campaign, pickCampaign] = useState(""),
    [channel, pickChannel] = useState(""),
    [data, setData] = useState<InsightsData>(),
    [message, notify] = useState("");
  const { current, busy } = useShell(),
    when = useWhen();
  // Days follow the workspace, like the numbers from the server.
  const timezone =
    current?.timezone ??
    (busy ? "" : Intl.DateTimeFormat().resolvedOptions().timeZone);
  const today = timezone && wall(Date.now(), timezone).slice(0, 10);
  useEffect(() => {
    if (!timezone) return;
    const last = wall(Date.now(), timezone).slice(0, 10);
    setTo(last);
    setFrom(day(last, -6));
  }, [timezone]);
  const search =
    from && to
      ? "?" +
        new URLSearchParams({
          from,
          to,
          ...(campaign ? { campaign } : {}),
          ...(channel ? { channel } : {}),
        })
      : "";
  const refresh = useCallback(async () => {
    if (search) setData(await request<InsightsData>(root + search));
  }, [root, search]);
  useEffect(() => {
    if (!search) return;
    let active = true;
    const run = () =>
      request<InsightsData>(root + search)
        .then((d) => {
          if (!active) return;
          setData(d);
          notify("");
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
  }, [root, search]);
  const s = data?.search,
    now = data?.site.current,
    before = data?.site.previous;
  const filtered = !!(campaign || channel);
  const measured =
    !!data?.site.since && data.site.since.slice(0, 10) <= data.before.to;
  const preset = (days: number) =>
    today ? { from: day(today, 1 - days), to: today } : { from: "", to: "" };
  const links = [...(data?.links ?? [])].sort(
    (a, b) => Number(!!b.published) - Number(!!a.published),
  );
  const earlier = (n: number) => (measured ? n : undefined);
  return (
    <main className="page">
      <PageHead
        title="Insights"
        actions={
          data && (
            <>
              {data.role === "owner" && (
                <Link
                  className="btn-link"
                  href={"/workspace/insights/" + wid + "/sources"}
                >
                  Where customers came from
                </Link>
              )}
              {data.role === "owner" && (
                <Link
                  className="btn-link"
                  href={"/workspace/insights/" + wid + "/performance"}
                >
                  Marketing performance
                </Link>
              )}
              {data.role === "owner" && (
                <Link
                  className="btn-link"
                  href={"/workspace/insights/" + wid + "/sales"}
                >
                  Sales CRM
                </Link>
              )}
              {data.role === "owner" && (
                <Link
                  className="btn-link"
                  href={"/workspace/insights/" + wid + "/economics"}
                >
                  Ad costs
                </Link>
              )}
              <a className="btn-link" href={root + "/export" + search} download>
                <Download size={16} aria-hidden />
                Download CSV
              </a>
            </>
          )
        }
      >
        {data
          ? "Compared with " +
            when(data.before.from) +
            " to " +
            when(data.before.to) +
            "."
          : ""}
      </PageHead>
      {message && (
        <p role="alert" className="banner bad">
          {message}
        </p>
      )}
      {!data ? (
        !message && <Loading />
      ) : (
        <div className="stack gap-[18px]!">
          <div className="grid items-end gap-3 xl:grid-cols-[auto_1fr]">
            <div className="segments justify-self-start">
              {[7, 30, 90].map((days) => {
                const p = preset(days);
                return (
                  <button
                    key={days}
                    aria-pressed={from === p.from && to === p.to}
                    onClick={() => {
                      setFrom(p.from);
                      setTo(p.to);
                    }}
                  >
                    {days} days
                  </button>
                );
              })}
            </div>
            <div className="fields">
              <label>
                From
                <input
                  type="date"
                  value={from}
                  max={to}
                  onChange={(e) => e.target.value && setFrom(e.target.value)}
                />
              </label>
              <label>
                To
                <input
                  type="date"
                  value={to}
                  min={from}
                  onChange={(e) => e.target.value && setTo(e.target.value)}
                />
              </label>
              <label>
                Campaign
                <select
                  value={campaign}
                  onChange={(e) => pickCampaign(e.target.value)}
                >
                  <option value="">All campaigns</option>
                  {data.campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {readable(c.label)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Channel
                <select
                  value={channel}
                  onChange={(e) => pickChannel(e.target.value)}
                >
                  <option value="">All channels</option>
                  {channelsTracked.map((c) => (
                    <option key={c} value={c}>
                      {channelName(c)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <section
            className="flex items-start gap-3 rounded-2xl bg-[#dfecfb] px-4 py-3.5 text-[#1b4776]"
            aria-label="Next action"
          >
            <Lightbulb size={20} className="mt-0.5 shrink-0" aria-hidden />
            <div>
              <h2 className="text-[15px]!">Next action</h2>
              <a
                className="font-medium underline underline-offset-2"
                href={data.next.href}
              >
                {data.next.text}
              </a>
            </div>
          </section>
          {s && now && before && (
            <>
              <section className="card stack" aria-label="Website leads">
                <h2>
                  <Target aria-hidden />
                  Website leads
                </h2>
                <p>
                  {data.site.lastEvent
                    ? "Website events are measured since " +
                      when(data.site.since!) +
                      ". Last event " +
                      when(data.site.lastEvent) +
                      "."
                    : "No website events yet."}
                  {!!data.site.simulated &&
                    " Includes " + data.site.simulated + " demo events."}
                </p>
                <dl className="figures">
                  <Figure
                    name="Leads"
                    value={plain(now.leads)}
                    note={trend(now.leads, earlier(before.leads))}
                  />
                  <Figure
                    name="With a tracked source"
                    value={plain(now.attributed)}
                    note={trend(now.attributed, earlier(before.attributed))}
                  />
                  <Figure
                    name="Tracked visits"
                    value={plain(now.visits)}
                    note={trend(now.visits, earlier(before.visits))}
                  />
                  <Figure
                    name="Assisted"
                    value={plain(now.assisted)}
                    note="Leads with an earlier visit from another link"
                  />
                </dl>
                <div>
                  <h3>
                    Unattributed{filtered && ", all campaigns and channels"}
                  </h3>
                  <ul className="mt-1.5 flex flex-wrap gap-2">
                    {now.unattributed.map((u) => (
                      <li key={u.reason} className="pill whitespace-normal!">
                        {reasons[u.reason]}: {u.count}
                      </li>
                    ))}
                    <li className="pill whitespace-normal!">
                      Visits without a known tracked link: {now.unknownVisits}
                    </li>
                  </ul>
                </div>
                <p className="hint">
                  A lead goes to the last tracked visit in the seven days before
                  it, only with consent. This does not prove the post caused the
                  lead.
                </p>
              </section>
              {data.daily.length > 1 && <Daily days={data.daily} />}
              <section className="card stack" aria-label="Google Search">
                <h2>
                  <Search aria-hidden />
                  Google Search
                </h2>
                <p
                  role={s.stale ? "alert" : undefined}
                  className={s.stale ? "banner warn" : ""}
                >
                  {s.stale && <strong>Stale. </strong>}
                  {readable(s.note)}
                  {s.connection?.simulated && " Simulated data."}
                </p>
                {s.range && s.range.to !== data.range.to && (
                  <p>
                    Showing {when(s.range.from)} to {when(s.range.to)}
                    {s.before &&
                      `, compared with ${when(s.before.from)} to ${when(s.before.to)}`}
                    .
                  </p>
                )}
                <dl className="figures">
                  <Figure
                    name="Clicks"
                    value={plain(s.current?.clicks)}
                    note={
                      s.current
                        ? trend(s.current.clicks, s.previous?.clicks)
                        : ""
                    }
                  />
                  <Figure
                    name="Impressions"
                    value={plain(s.current?.impressions)}
                    note={
                      s.current
                        ? trend(s.current.impressions, s.previous?.impressions)
                        : ""
                    }
                  />
                  <Figure
                    name="Click rate (CTR)"
                    value={percent(s.current?.ctr ?? null)}
                    note={
                      s.current
                        ? "Before: " + percent(s.previous?.ctr ?? null)
                        : ""
                    }
                  />
                  <Figure
                    name="Average position"
                    value={rank(s.current?.position ?? null)}
                    note={
                      s.current
                        ? "Before: " + rank(s.previous?.position ?? null)
                        : ""
                    }
                  />
                </dl>
                <div className="cols halves">
                  {!!s.pages.length && (
                    <Table
                      title="Top pages"
                      head={[
                        "Page",
                        "Clicks",
                        "Impressions",
                        "CTR",
                        "Position",
                      ]}
                      rows={rates(s.pages)}
                    />
                  )}
                  {!!s.queries.length && (
                    <Table
                      title="Top queries"
                      head={[
                        "Query",
                        "Clicks",
                        "Impressions",
                        "CTR",
                        "Position",
                      ]}
                      rows={rates(s.queries)}
                    />
                  )}
                </div>
                <Keywords search={s} />
                <p className="hint">
                  Search data covers the whole property
                  {filtered &&
                    ", so the campaign and channel filters do not apply"}
                  . Dates use Pacific time. Google leaves out some pages and
                  queries, so the tables can add up to less than the totals.
                </p>
              </section>
              <section className="card stack" aria-label="Tracked links">
                <h2>
                  <Link2 aria-hidden />
                  Tracked links
                </h2>
                {!data.links.length ? (
                  <Empty icon={Link2} title="No tracked links yet">
                    <p>
                      Items get a tracked link when they are sent for review.
                    </p>
                  </Empty>
                ) : (
                  <div className="divided">
                    {links.map((l) => (
                      <article key={l.id} className="flex items-start gap-3">
                        <ChannelIcon name={l.channel} />
                        <div className="stack tight flex-1">
                          <div className="row between items-start!">
                            <div className="min-w-0 flex-1 basis-60">
                              <h3>{l.title}</h3>
                              <small className="meta">
                                {channelName(l.channel)}, {readable(l.campaign)}
                              </small>
                            </div>
                            <Pill tone={l.published ? "good" : "plain"}>
                              {l.published
                                ? "Published " + when(l.published)
                                : "Not published"}
                            </Pill>
                          </div>
                          <p>
                            <strong>{l.visits}</strong>{" "}
                            {l.visits === 1 ? "visit" : "visits"},{" "}
                            <strong>{l.leads}</strong>{" "}
                            {l.leads === 1 ? "lead" : "leads"},{" "}
                            <strong>{l.assisted}</strong> assisted.
                            {l.week &&
                              ` First seven days${l.week.complete ? "" : " so far"}: ${l.week.visits} ${l.week.visits === 1 ? "visit" : "visits"}, ${l.week.leads} ${l.week.leads === 1 ? "lead" : "leads"}.`}
                          </p>
                          <div className="flex flex-wrap items-start gap-x-5 gap-y-2 text-sm">
                            {data.demo && data.role === "owner" && (
                              <a
                                className="link"
                                href={
                                  "/workspace/insights/" +
                                  wid +
                                  "/demo" +
                                  new URL(l.url).search
                                }
                              >
                                Open in demo website
                              </a>
                            )}
                            <details className="min-w-0">
                              <summary>Show the tracked address</summary>
                              <code className="code mt-2">{l.url}</code>
                            </details>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
              <section className="card stack" aria-label="Weekly summaries">
                <h2>Weekly summaries</h2>
                {!data.summaries.length && (
                  <p>
                    The first summary is saved three days after a full week with
                    data.
                  </p>
                )}
                {!!data.summaries.length && (
                  <div className="divided">
                    {data.summaries.map((w) => (
                      <p key={w.from}>
                        <strong className="block">
                          {when(w.from)} to {when(w.to)}
                        </strong>
                        {w.leads === null
                          ? "Website events were not measured yet."
                          : `${w.leads} leads, ${w.attributed} with a tracked source, ${w.visits} tracked visits.`}{" "}
                        Search clicks {plain(w.clicks)}, impressions{" "}
                        {plain(w.impressions)}.
                      </p>
                    ))}
                  </div>
                )}
                <details className="more">
                  <summary>Daily numbers</summary>
                  <Table
                    title="Days"
                    head={[
                      "Date",
                      "Search clicks",
                      "Search impressions",
                      "Tracked visits",
                      "Leads",
                    ]}
                    rows={data.daily.map((d) => [
                      when(d.date),
                      plain(d.clicks),
                      plain(d.impressions),
                      d.visits,
                      d.leads,
                    ])}
                  />
                </details>
              </section>
              {data.role === "owner" && <Setup wid={wid} refresh={refresh} />}
            </>
          )}
        </div>
      )}
    </main>
  );
}
