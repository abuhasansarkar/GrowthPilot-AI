import type { Hub } from "../../../../../packages/contracts/hub";
import { Button } from "../../../../../packages/ui/components/button";
import type { Mutate } from "./screen";
export function Seo({
  site,
  owner,
  busy,
  mutate,
}: {
  site: Hub["sites"][number];
  owner: boolean;
  busy: boolean;
  mutate: Mutate;
}) {
  const report = site.seo;
  if (!report)
    return (
      <section className="panel">
        <h2>SEO audit</h2>Scan this website to check on-page SEO.
      </section>
    );
  const { issues, history, topics, checks } = report;
  return (
    <section className="panel seo">
      <div className="kicker">Website audit &middot; {report.version}</div>
      <h2>SEO opportunities</h2>
      <p>
        {site.url} &middot; {new Date(report.at).toLocaleString()}
      </p>
      <p>
        <strong>
          {issues.filter((i) => !i.ignored && !i.unknown).length} open
        </strong>{" "}
        &middot; {issues.filter((i) => i.ignored).length} ignored &middot;{" "}
        {issues.filter((i) => i.unknown && !i.ignored).length} unknown &middot;{" "}
        {history.length} resolved
      </p>
      <details>
        <summary>Page status &amp; sitemap</summary>
        {checks.map((c) => (
          <p key={c.url}>
            <strong>{c.result}</strong> {c.url}
          </p>
        ))}
      </details>
      {issues.map((i) => (
        <article key={i.id} aria-label={i.rule} className="source">
          <div className="kicker">
            {i.unknown
              ? "Unknown - last evidence"
              : i.ignored
                ? "Ignored"
                : "Open"}
          </div>
          <h3>{i.rule}</h3>
          <small>{i.page}</small>
          <p>
            <strong>Evidence</strong> &middot; {i.evidence}
          </p>
          <p>
            {i.impact} {i.action}
          </p>
          {owner && (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy}
                onClick={() =>
                  mutate("/sites/" + site.id + "/seo", {
                    version: site.seo_version,
                    issue: i.id,
                    ignored: !i.ignored,
                  })
                }
              >
                {i.ignored ? "Restore" : "Ignore"}
              </Button>
              <Button
                variant="outline"
                onClick={() => document.getElementById("scan-consent")?.focus()}
              >
                Rescan
              </Button>
            </div>
          )}
        </article>
      ))}
      <details open={history.length > 0}>
        <summary>Resolved history ({history.length})</summary>
        {history.map((i) => (
          <p key={i.id + i.resolved}>
            <strong>{i.rule}</strong> &middot;{" "}
            {new Date(i.resolved).toLocaleString()}
            <br />
            {i.page} &middot; {i.evidence}
          </p>
        ))}
      </details>
      <details open>
        <summary>Search topic ideas</summary>
        <p>Based on page headings. Search volume is unknown.</p>
        {topics.map((t) => (
          <p key={t.source}>
            {t.query}
            <small>{t.source}</small>
          </p>
        ))}
      </details>
      <details open>
        <summary>Competitor references</summary>
        <p>
          Reference only. These URLs are never fetched or used as brand facts.
        </p>
        {(report.competitors ?? []).map((url) => (
          <p key={url}>Competitor &middot; {url}</p>
        ))}
        {owner && (
          <form
            key={site.id + ":" + site.seo_version}
            onSubmit={(e) => {
              e.preventDefault();
              const competitors = String(
                new FormData(e.currentTarget).get("refs"),
              )
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean);
              void mutate("/sites/" + site.id + "/seo", {
                version: site.seo_version,
                competitors,
              });
            }}
          >
            <label>
              Competitor URLs (up to five, one per line)
              <textarea
                className="block w-full rounded-md border p-2 mb-2"
                name="refs"
                defaultValue={(report.competitors ?? []).join("\n")}
                maxLength={5125}
              />
            </label>
            <Button disabled={busy}>Save references</Button>
          </form>
        )}
      </details>
    </section>
  );
}
