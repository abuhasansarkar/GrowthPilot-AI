"use client";
import { useCallback, useEffect, useState } from "react";
import { request } from "../../request";
import { Setup } from "./setup";
import {
  change,
  channelsTracked,
  reasons,
  type InsightsData,
  type Totals,
} from "../../../../../packages/contracts/insights";
import { day } from "../../../../../packages/contracts/planner";
import "../plan/styles.css";
import "./styles.css";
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
      <dd>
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
  rows: (string | number)[][];
}) {
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label={title}>
      <table>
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
  useEffect(() => {
    const now = new Date();
    const today = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
    setTo(today);
    setFrom(day(today, -6));
  }, []);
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
  const earlier = (n: number) => (measured ? n : undefined);
  return (
    <main className="planner insights">
      <a href="/workspace">Workspace</a> /{" "}
      <a href={"/workspace/brand/" + wid}>Brand Hub</a>
      <p className="tag">
        {data?.name ?? (message ? "Unavailable" : "Loading")}
      </p>
      <h1>Insights</h1>
      {message && (
        <p role="alert" className="notice">
          {message}
        </p>
      )}
      <section className="box">
        <div className="tools">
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
              {data?.campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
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
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        {data && (
          <>
            <p>
              Compared with {data.before.from} to {data.before.to}.
            </p>
            <a href={root + "/export" + search} download>
              Download CSV
            </a>
          </>
        )}
      </section>
      {data && s && now && before && (
        <>
          <section className="box" aria-label="Next action">
            <h2>Next action</h2>
            <p>
              <a href={data.next.href}>{data.next.text}</a>
            </p>
          </section>
          <section className="box" aria-label="Quote requests">
            <h2>Quote requests</h2>
            <p>
              {data.site.lastEvent
                ? "Website events are measured since " +
                  data.site.since?.slice(0, 10) +
                  ". Last event " +
                  new Date(data.site.lastEvent).toLocaleString() +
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
            <h3>Unattributed{filtered && ", all campaigns and channels"}</h3>
            <ul>
              {now.unattributed.map((u) => (
                <li key={u.reason}>
                  {reasons[u.reason]}: {u.count}
                </li>
              ))}
              <li>Visits without a known tracked link: {now.unknownVisits}</li>
            </ul>
            <p>
              A lead goes to the last tracked visit in the seven days before it,
              only with consent. This does not prove the post caused the lead.
            </p>
          </section>
          <section className="box" aria-label="Google Search">
            <h2>Google Search</h2>
            <p role={s.stale ? "alert" : undefined}>
              {s.stale && <strong>Stale. </strong>}
              {s.note}
              {s.connection?.simulated && " Simulated data."}
            </p>
            {s.range && s.range.to !== data.range.to && (
              <p>
                Showing {s.range.from} to {s.range.to}, compared with{" "}
                {s.before?.from} to {s.before?.to}.
              </p>
            )}
            <dl className="figures">
              <Figure
                name="Clicks"
                value={plain(s.current?.clicks)}
                note={
                  s.current ? trend(s.current.clicks, s.previous?.clicks) : ""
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
                  s.current ? "Before: " + percent(s.previous?.ctr ?? null) : ""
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
            <p>
              Search data covers the whole property
              {filtered && ", so the campaign and channel filters do not apply"}
              . Dates use Pacific time. Google leaves out some pages and
              queries, so the tables can add up to less than the totals.
            </p>
            {!!s.pages.length && (
              <Table
                title="Top pages"
                head={["Page", "Clicks", "Impressions", "CTR", "Position"]}
                rows={rates(s.pages)}
              />
            )}
            {!!s.queries.length && (
              <Table
                title="Top queries"
                head={["Query", "Clicks", "Impressions", "CTR", "Position"]}
                rows={rates(s.queries)}
              />
            )}
          </section>
          <section className="box" aria-label="Tracked links">
            <h2>Tracked links</h2>
            {!data.links.length && (
              <p>Items get a tracked link when they are sent for review.</p>
            )}
            {data.links.map((l) => (
              <article className="week" key={l.id}>
                <h3>{l.title}</h3>
                <p>
                  {l.channel} / {l.campaign} /{" "}
                  {l.published
                    ? "Published " + new Date(l.published).toLocaleString()
                    : "Not published"}
                </p>
                <p>
                  {l.visits} visits / {l.leads} leads / {l.assisted} assisted
                </p>
                {l.week && (
                  <p>
                    First seven days: {l.week.visits} visits, {l.week.leads}{" "}
                    leads{!l.week.complete && " so far"}
                  </p>
                )}
                <code>{l.url}</code>
                {data.demo && data.role === "owner" && (
                  <p>
                    <a
                      href={
                        "/workspace/insights/" +
                        wid +
                        "/demo" +
                        new URL(l.url).search
                      }
                    >
                      Open in demo website
                    </a>
                  </p>
                )}
              </article>
            ))}
          </section>
          <section className="box" aria-label="Weekly summaries">
            <h2>Weekly summaries</h2>
            {!data.summaries.length && (
              <p>
                The first summary is saved three days after a full week with
                data.
              </p>
            )}
            {data.summaries.map((w) => (
              <p key={w.from}>
                <strong>
                  {w.from} to {w.to}
                </strong>
                <br />
                {w.leads === null
                  ? "Website events were not measured yet."
                  : `${w.leads} leads, ${w.attributed} with a tracked source, ${w.visits} tracked visits.`}{" "}
                Search clicks {plain(w.clicks)}, impressions{" "}
                {plain(w.impressions)}.
              </p>
            ))}
            <details>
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
                  d.date,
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
    </main>
  );
}
