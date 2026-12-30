import { compareTopics } from "../../../../../packages/contracts/research";
import type { Report } from "../../../../../packages/contracts/seo";
function Research({
  source,
  topics,
  busy,
  save,
}: {
  source: string;
  topics: Report["topics"];
  busy: boolean;
  save: false | ((title: string, source: string) => Promise<unknown>);
}) {
  const [notes, edit] = useState("");
  const [saved, mark] = useState<string[]>([]);
  const matches = compareTopics(notes, topics);
  return (
    <div className="inset stack tight">
      <p className="break-all">
        <strong>Competitor</strong> {source}
      </p>
      <details>
        <summary className="cursor-pointer font-semibold break-all">
          Compare headings
        </summary>
        <label>
          Observed headings
          <textarea
            rows={3}
            placeholder="Paste one heading per line"
            maxLength={3220}
            value={notes}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <p className="hint">
          Use up to 20 headings you have permission to use, each up to 160
          characters. Only saved ideas are kept. Matches compare words in
          scanned headings, not full page content or rankings.
        </p>
        {(notes.split("\n").length > 20 ||
          notes.split("\n").some((x) => x.trim().length > 160)) && (
          <p role="alert">Extra lines and long headings are skipped.</p>
        )}
        <div aria-live="polite" className="stack tight">
          {matches.map((m) => (
            <article key={m.title} className="stack tight break-words">
              <strong>{m.title}</strong>
              <div className="row">
                <Pill tone={m.status === "Potential gap" ? "warn" : "plain"}>
                  {m.status}
                </Pill>
                <small>Likely intent · {m.intent}</small>
              </div>
              {m.match && (
                <p>
                  Closest heading · {m.match} ({m.overlap} of {m.count} terms)
                </p>
              )}
              {save && (
                <button
                  type="button"
                  disabled={busy || saved.includes(m.title)}
                  className="link justify-self-start"
                  onClick={async () => {
                    if (await save(m.title, source))
                      mark((prev) => [...prev, m.title]);
                  }}
                >
                  {saved.includes(m.title)
                    ? "Saved to Ideas"
                    : "Save research idea"}
                </button>
              )}
            </article>
          ))}
        </div>
      </details>
    </div>
  );
}
import { useState } from "react";
import type { Hub } from "../../../../../packages/contracts/hub";
import { Button } from "../../../../../packages/ui/components/button";
import { SearchCheck } from "lucide-react";
import { useWhen } from "../shell";
import { Empty, Pill } from "../ui";
import type { Mutate } from "./screen";
export function Seo({
  site,
  owner,
  writes,
  busy,
  mutate,
}: {
  site: Hub["sites"][number];
  owner: boolean;
  writes: boolean;
  busy: boolean;
  mutate: Mutate;
}) {
  const when = useWhen();
  const [saved, setSaved] = useState<string[]>([]);
  const save =
    writes &&
    ((title: string, source: string) =>
      mutate("/ideas", {
        action: "create",
        title: title.slice(0, 160),
        note: "",
        tags: ["seo"],
        source,
      }));
  const report = site.seo;
  if (!report)
    return (
      <section className="card stack">
        <h2>SEO audit</h2>
        <Empty icon={SearchCheck} title="No audit yet">
          <p>Scan this website to check its titles, links and headings.</p>
        </Empty>
      </section>
    );
  const { issues, history, topics, checks } = report;
  return (
    <section className="card stack">
      <h2>
        <SearchCheck aria-hidden />
        SEO opportunities
      </h2>
      <p>
        {site.url}, checked {when(report.at)}
      </p>
      <div className="row">
        <Pill tone="warn">
          {issues.filter((i) => !i.ignored && !i.unknown).length} open
        </Pill>
        <Pill>{issues.filter((i) => i.ignored).length} ignored</Pill>
        <Pill>
          {issues.filter((i) => i.unknown && !i.ignored).length} unknown
        </Pill>
        <Pill tone="good">{history.length} resolved</Pill>
      </div>
      <div className="stack tight">
        {issues.map((i) => (
          <article key={i.id} aria-label={i.rule} className="inset stack tight">
            <div className="row between">
              <h3>{i.rule}</h3>
              <Pill tone={i.unknown || i.ignored ? "plain" : "warn"}>
                {i.unknown
                  ? "Unknown, last evidence"
                  : i.ignored
                    ? "Ignored"
                    : "Open"}
              </Pill>
            </div>
            <small className="meta break-all">{i.page}</small>
            <p>
              <strong>Found:</strong> {i.evidence}
            </p>
            <p>
              {i.impact} {i.action}
            </p>
            {owner && (
              <div className="row">
                <Button
                  variant="outline"
                  size="sm"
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
                  size="sm"
                  onClick={() =>
                    document.getElementById("scan-consent")?.focus()
                  }
                >
                  Rescan
                </Button>
              </div>
            )}
          </article>
        ))}
      </div>
      <details className="more" open={history.length > 0}>
        <summary>Resolved history ({history.length})</summary>
        <div className="divided">
          {history.map((i) => (
            <p key={i.id + i.resolved}>
              <strong>{i.rule}</strong> {when(i.resolved)}
              <span className="block">
                {i.page}: {i.evidence}
              </span>
            </p>
          ))}
        </div>
      </details>
      <details className="more">
        <summary>Page status &amp; sitemap</summary>
        <div className="divided">
          {checks.map((c) => (
            <p key={c.url}>
              <strong>{c.result}</strong> {c.url}
            </p>
          ))}
        </div>
      </details>
      <details className="more" open>
        <summary>Search topic ideas</summary>
        <p className="mb-2">
          Based on page headings. Search volume is unknown.
        </p>
        <div className="divided">
          {topics.map((t) => (
            <p key={t.source}>
              <strong>{t.query}</strong>
              <small className="meta break-all">{t.source}</small>
              {save && (
                <button
                  className="link mt-1 text-sm"
                  disabled={busy || saved.includes(t.source)}
                  aria-label={
                    (saved.includes(t.source) ? "Saved " : "Save to Ideas: ") +
                    t.query
                  }
                  onClick={async () => {
                    if (await save(t.query, t.source))
                      setSaved((now) => [...now, t.source]);
                  }}
                >
                  {saved.includes(t.source)
                    ? "Saved to Ideas"
                    : "Save to Ideas"}
                </button>
              )}
            </p>
          ))}
        </div>
      </details>
      <details className="more" open>
        <summary>Competitor references</summary>
        <div className="stack tight">
          <p>
            Reference only. These URLs are never fetched or used as brand facts.
          </p>
          {(report.competitors ?? []).map((url) => (
            <Research
              key={site.id + url}
              source={url}
              busy={busy}
              save={save}
              topics={topics}
            />
          ))}
          {owner && (
            <form
              method="post"
              className="stack tight"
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
                  name="refs"
                  rows={3}
                  defaultValue={(report.competitors ?? []).join("\n")}
                  maxLength={5125}
                />
              </label>
              <Button
                variant="outline"
                disabled={busy}
                className="justify-self-start"
              >
                Save references
              </Button>
            </form>
          )}
        </div>
      </details>
    </section>
  );
}
