"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, Users } from "lucide-react";
import {
  shift,
  sourceLabel,
  type Advice,
  type CustomerSources,
} from "../../../../../packages/contracts/customer-sources";
import { waitingFor } from "../../../../../packages/contracts/leads";
import { usd } from "../../../../../packages/contracts/strategy";
import { ChannelIcon, Empty, Loading, PageHead, readable } from "../ui";
import { InWorkspace, Messages, useResource } from "../resource";
import { GoogleNumbers } from "./google-numbers";
import css from "./performance.module.css";
import own from "./sources.module.css";
const monthName = (m: string) =>
  new Date(m + "-01T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const minutes = (n: number) =>
  n < 1 ? "Under a minute" : n < 60 ? n + " min" : waitingFor(n * 60000);
export function SourcesScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Where customers came from">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
function Workspace({ wid }: { wid: string }) {
  const [month, choose] = useState("");
  const view = useResource<CustomerSources>(
    "/v1/workspaces/" +
      wid +
      "/leads/sources" +
      (month ? "?month=" + month : ""),
  );
  const { data } = view;
  const shown = month || data?.month;
  const ready = !!data && data.month === shown;
  return (
    <main className={"page " + css.root}>
      <PageHead
        title="Where customers came from"
        over={
          <Link
            href={"/workspace/insights/" + wid}
            className="link inline-flex items-center gap-1"
          >
            <ArrowLeft size={15} aria-hidden /> Insights
          </Link>
        }
        actions={
          <Link className="btn-link" href={"/workspace/leads/" + wid}>
            Quote requests
          </Link>
        }
      >
        Everybody who asked in one month, by the way they say they found you.
      </PageHead>
      {shown && (
        <div className={own.months} role="group" aria-label="Month">
          <button
            type="button"
            aria-label="Month before"
            disabled={!data?.first || shown <= data.first}
            onClick={() => choose(shift(shown, -1))}
          >
            <ChevronLeft size={18} aria-hidden />
          </button>
          <b aria-live="polite">{monthName(shown)}</b>
          <button
            type="button"
            aria-label="Month after"
            disabled={!ready || data.current}
            onClick={() => choose(shift(shown, 1))}
          >
            <ChevronRight size={18} aria-hidden />
          </button>
          {ready && data.current && <span className="meta">So far</span>}
        </div>
      )}
      <Messages {...view} retry={() => void view.load()} />
      {!ready && !view.error && <Loading />}
      {ready &&
        (data.first ? (
          <Month data={data} wid={wid} />
        ) : (
          <Empty title="Nobody asked yet" icon={Users}>
            <p>
              Open your quote form, and add people who call. Every request keeps
              how the person found you, and this page adds them up.
            </p>
            <Link
              className="btn-link primary"
              prefetch={false}
              href={"/workspace/leads/" + wid}
            >
              Open quote requests
            </Link>
          </Empty>
        ))}
    </main>
  );
}
function Month({ data, wid }: { data: CustomerSources; wid: string }) {
  const { total, before, sources, posts } = data;
  const last = monthName(shift(data.month, -1)).split(" ")[0];
  const top = Math.max(1, ...sources.map((s) => s.asked));
  const ad = sources.find((s) => s.source === "ad");
  return (
    <>
      <section className={css.summary} aria-label="Totals of the month">
        <dl>
          {(
            [
              [
                "People who asked",
                String(total.asked),
                before.asked + " in " + last,
              ],
              [
                "Became customers",
                String(total.won),
                before.won + " in " + last,
              ],
              [
                "Value of these jobs",
                total.won && total.unpriced === total.won
                  ? "No value yet"
                  : usd(total.value),
                total.unpriced
                  ? total.unpriced +
                    (total.unpriced === 1 ? " job has" : " jobs have") +
                    " no value yet"
                  : usd(before.value) + " in " + last,
              ],
              [
                "Typical answer time",
                data.typicalMinutes === null
                  ? "No data"
                  : minutes(data.typicalMinutes),
                "For requests of the form",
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
      <div className="cols main-aside">
        <div className="stack">
          <section className="card stack" aria-labelledby="sources-title">
            <h2 id="sources-title">How people found you</h2>
            {!sources.length ? (
              <p>Nobody asked in this month.</p>
            ) : (
              <>
                <div
                  className="scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Requests by source"
                >
                  <table className={"table " + own.sources}>
                    <thead>
                      <tr>
                        <th scope="col">Source</th>
                        <th scope="col">Asked</th>
                        <th scope="col">Won</th>
                        <th scope="col">Job value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sources.map((s) => (
                        <tr key={s.source ?? "none"}>
                          <th scope="row">
                            {sourceLabel(s.source)}
                            <span className={own.track} aria-hidden>
                              <span
                                data-silent={!s.source || undefined}
                                style={{ width: (s.asked / top) * 100 + "%" }}
                              />
                            </span>
                          </th>
                          <td>{s.asked}</td>
                          <td>{s.won}</td>
                          <td>
                            {s.won && s.unpriced === s.won
                              ? "No value yet"
                              : s.won
                                ? usd(s.value)
                                : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="hint">
                  A job counts in the month in which the person asked, so this
                  month can still grow. Bars show how many people asked.
                </p>
              </>
            )}
          </section>
          <GoogleNumbers
            key={data.month}
            wid={wid}
            month={data.month}
            last={last!}
          />
          {!!posts.length && (
            <section className="card stack" aria-labelledby="posts-title">
              <h2 id="posts-title">Posts that led to a request</h2>
              <div
                className="scroll"
                tabIndex={0}
                role="region"
                aria-label="Requests by post"
              >
                <table className={"table " + own.sources}>
                  <thead>
                    <tr>
                      <th scope="col">Post</th>
                      <th scope="col">Asked</th>
                      <th scope="col">Won</th>
                      <th scope="col">Job value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {posts.map((p, i) => (
                      <tr key={i}>
                        <th scope="row">
                          <span className={own.post}>
                            <ChannelIcon name={p.channel} small />
                            {readable(p.title)}
                          </span>
                        </th>
                        <td>{p.asked}</td>
                        <td>{p.won}</td>
                        <td>{p.value ? usd(p.value) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="hint">
                Only requests that came through the link of a post.
              </p>
            </section>
          )}
          <section className="card stack" aria-labelledby="ads-title">
            <h2 id="ads-title">What ads cost</h2>
            {data.adSpend === null ? (
              <p>
                No ad costs are recorded for this month. Import them to see what
                one request costs.{" "}
                <Link
                  className="link"
                  prefetch={false}
                  href={"/workspace/insights/" + wid + "/economics"}
                >
                  Import ad costs
                </Link>
              </p>
            ) : (
              <p>
                You recorded <b>{usd(data.adSpend)}</b>.{" "}
                {ad
                  ? ad.asked +
                    (ad.asked === 1 ? " person" : " people") +
                    " named an ad, which is " +
                    usd(Math.round(data.adSpend / ad.asked)) +
                    " for each request" +
                    (ad.won
                      ? " and " +
                        usd(Math.round(data.adSpend / ad.won)) +
                        " for each won job."
                      : ". None of them is a won job yet.")
                  : "Nobody named an ad."}{" "}
                Some people see an ad and later say “Google”, so read this as an
                upper limit.
              </p>
            )}
          </section>
        </div>
        <aside className="stack">
          <section className="card stack" aria-labelledby="next-title">
            <h2 id="next-title">What to do next</h2>
            {data.advice.length ? (
              <ul className="divided">
                {data.advice.map((a) => (
                  <li key={a.title} className="stack tight">
                    <b>{a.title}</b>
                    <p>{a.text}</p>
                    <Link
                      className="link justify-self-start"
                      prefetch={false}
                      href={pages[a.page](wid)}
                    >
                      {a.link}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nothing is open. Mark requests as won when a job is booked.</p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
const pages: Record<Advice["page"], (wid: string) => string> = {
  leads: (wid) => "/workspace/leads/" + wid,
  reputation: (wid) => "/workspace/reputation/" + wid,
  "photo-post": (wid) => "/workspace/photo-post/" + wid,
  economics: (wid) => "/workspace/insights/" + wid + "/economics",
};
