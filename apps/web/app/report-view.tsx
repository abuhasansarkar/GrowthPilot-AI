import { channelName } from "../../../packages/contracts/website";
import type { ReportContent } from "../../../packages/contracts/office";
import { usd } from "../../../packages/contracts/strategy";
import { when } from "../../../packages/ui/lib/when";
import css from "./report-view.module.css";
const count = (n: number | null) =>
  n === null ? "Not measured" : n.toLocaleString("en-US");
// The same view for the owner, a member and a person with a link.
export function ReportView({
  content: c,
  logo,
}: {
  content: ReportContent;
  logo: string | null;
}) {
  return (
    <article className={css.report}>
      <header style={{ background: c.brand.accent }}>
        {logo ? <img src={logo} alt={c.brand.name} /> : <b>{c.brand.name}</b>}
        <h2>{c.title}</h2>
        <p>
          {c.business} · {when(c.from)} to {when(c.to)}
        </p>
      </header>
      {c.simulated && (
        <p className={css.demo}>
          Demo report. Some numbers come from test data.
        </p>
      )}
      {c.note && <p className={css.note}>{c.note}</p>}
      <dl>
        <div>
          <dt>Posts published</dt>
          <dd>{count(c.posts.length)}</dd>
        </div>
        <div>
          <dt>Tracked visits</dt>
          <dd>{count(c.visits)}</dd>
        </div>
        <div>
          <dt>Form leads</dt>
          <dd>
            {count(c.leads)}
            {!!c.unknown && <small>{c.unknown} with an unknown source</small>}
          </dd>
        </div>
        {c.search && (
          <div>
            <dt>Google search clicks</dt>
            <dd>
              {count(c.search.clicks)}
              <small>
                {count(c.search.impressions)} views, through{" "}
                {when(c.search.through)}
              </small>
            </dd>
          </div>
        )}
        {c.sales?.map((s) => (
          <div key={s.market}>
            <dt>Net sales, {s.market}</dt>
            <dd>{usd(s.net)}</dd>
          </div>
        ))}
      </dl>
      {!!c.posts.length && (
        <div
          className="scroll"
          tabIndex={0}
          role="region"
          aria-label="Published posts"
        >
          <table className="table">
            <thead>
              <tr>
                {["Post", "Channel", "Published", "Visits", "Leads"].map(
                  (h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {c.posts.map((p, i) => (
                <tr key={i}>
                  <th scope="row">{p.title}</th>
                  <td>{channelName(p.channel)}</td>
                  <td>{when(p.day)}</td>
                  <td>{p.visits}</td>
                  <td>{p.leads}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <footer>
        <p>
          Visits and leads count people who agreed to measurement. A lead
          belongs to the last tracked click within seven days.
        </p>
        <p>
          Prepared by {c.brand.name}
          {c.brand.contact && " · " + c.brand.contact} on {when(c.created)}
        </p>
      </footer>
    </article>
  );
}
