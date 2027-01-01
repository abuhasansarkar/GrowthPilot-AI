"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import {
  Globe2,
  History,
  NotebookPen,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  fieldNames,
  fixtureUrl,
  proofHost,
  proofPath,
  type Hub,
} from "../../../../../packages/contracts/hub";
import type { Summary } from "../../../../../packages/contracts/access";
import { passing, request } from "../../request";
import { useWhen } from "../shell";
import { Loading, PageHead, Pill } from "../ui";
import { Seo } from "./seo";
import { Review } from "./review";
type Props = { workspace: Summary & { locale: string } };
export type Mutate = (
  path: string,
  data: unknown,
  revision?: number,
) => Promise<boolean>;
export function HubScreen({ workspace }: Props) {
  const when = useWhen();
  const root = "/v1/workspaces/" + workspace.id;
  const [hub, setHub] = useState<Hub>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [url, setUrl] = useState(""),
    [locale, setLocale] = useState(workspace.locale),
    [selected, setSelected] = useState(""),
    [consent, setConsent] = useState(false);
  const [showSeo, setShowSeo] = useState(false);
  const [manual, setManual] = useState(false);
  const notice = useRef<HTMLDivElement>(null);
  const owner = workspace.role === "owner";
  const active = hub?.runs.some((r) =>
    ["queued", "running"].includes(r.status),
  );
  const site = hub?.sites.find((s) => s.id === selected) ?? hub?.sites[0];
  const version = useRef(0);
  const load = useCallback(async () => {
    const tag = ++version.current;
    try {
      const result = await request<Hub>(root + "/brand");
      if (tag === version.current) setHub(result);
    } catch (e) {
      if (tag === version.current) {
        if (!passing(e)) setHub(undefined);
        setError((e as Error).message);
      }
    }
  }, [root]);
  useEffect(() => {
    void load();
    const focus = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", focus);
    return () => document.removeEventListener("visibilitychange", focus);
  }, [load]);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void load(), 1500);
    return () => clearInterval(t);
  }, [active, load]);
  const mutate: Mutate = async (path, data, revision) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request<{ id?: string }>(
        root + path,
        data,
        revision,
      );
      if (path === "/sites") {
        setSelected(result.id!);
        setUrl("");
        setConsent(false);
      }
      if (path === "/scans") setConsent(false);
      await load();
      setMessage(
        path === "/brand/manual"
          ? "Source recorded. New facts are ready for review."
          : path === "/scans"
            ? "Scan requested. Check scan history for results."
            : "Changes saved.",
      );
      return true;
    } catch (e) {
      await load();
      setError((e as Error).message);
      notice.current?.focus();
      return false;
    } finally {
      setBusy(false);
    }
  };
  let preview = "";
  try {
    preview = new URL(url).href;
  } catch {
    /* URL is still being typed */
  }
  return (
    <main className="page">
      <PageHead
        title="Brand Hub"
        actions={
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setError("");
              setMessage("");
              void load();
            }}
          >
            <RefreshCw aria-hidden />
            Refresh
          </Button>
        }
      >
        Confirm what is true about {workspace.name}. Content only uses facts
        that you have approved.
      </PageHead>
      <div ref={notice} tabIndex={-1}>
        {error && (
          <p role="alert" className="banner bad">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="banner">
            {message}
          </p>
        )}
      </div>
      {!hub ? (
        !error && <Loading rows={2} />
      ) : (
        <div className="cols aside-main">
          <div className="stack">
            {owner && (
              <section className="card stack">
                <h2>
                  <Globe2 aria-hidden />
                  Website source
                </h2>
                {hub.sites.length > 0 && (
                  <label>
                    Selected site
                    <select
                      value={site?.id}
                      onChange={(e) => {
                        setSelected(e.target.value);
                        setConsent(false);
                      }}
                    >
                      {hub.sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.url}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {site && (
                  <div className="inset stack tight">
                    <div className="row">
                      <ShieldCheck size={17} aria-hidden />
                      <Pill tone={site.verified_at ? "good" : "warn"}>
                        {site.verified_at ? "Verified" : "Not verified"}
                      </Pill>
                      <span className="meta">{site.locale}</span>
                    </div>
                    {site.url === fixtureUrl ? (
                      <p>
                        Demo website. Ownership is simulated and nothing leaves
                        this computer.
                      </p>
                    ) : (
                      <details open={!site.verified_at}>
                        <summary className="text-sm font-semibold">
                          How to prove ownership
                        </summary>
                        <div className="stack tight mt-2">
                          <p>
                            Use a file or a DNS record. Either one is enough,
                            and it has to stay in place for later scans.
                          </p>
                          <h3>File</h3>
                          <p>Put this address on your website:</p>
                          <code className="code">
                            {new URL(proofPath, site.url).href}
                          </code>
                          <p>It must return this text and nothing else:</p>
                          <code className="code">{site.challenge}</code>
                          <h3>DNS record</h3>
                          <p>Add a TXT record with this name:</p>
                          <code className="code">
                            {proofHost(new URL(site.url).hostname)}
                          </code>
                          <p>Use the same text as its value.</p>
                        </div>
                      </details>
                    )}
                    {site.reason && (
                      <p role="alert" className="banner bad">
                        {site.reason}
                      </p>
                    )}
                    {!site.verified_at ? (
                      <Button
                        disabled={busy}
                        onClick={() =>
                          mutate("/sites/" + site.id + "/verify", {})
                        }
                      >
                        Verify ownership
                      </Button>
                    ) : (
                      <>
                        <label>
                          <input
                            type="checkbox"
                            id="scan-consent"
                            checked={consent}
                            onChange={(e) => setConsent(e.target.checked)}
                          />
                          I authorize a scan of up to 20 internal pages, two
                          levels deep.
                        </label>
                        <Button
                          disabled={!consent || busy || active}
                          onClick={() =>
                            mutate("/scans", { siteId: site.id, consent })
                          }
                        >
                          {active
                            ? "Scanning…"
                            : hub.runs.some((r) => r.source === site.url)
                              ? "Rescan website"
                              : "Scan website"}
                        </Button>
                        {hub.fixture && site.url === fixtureUrl && site.seo && (
                          <Button
                            variant="outline"
                            disabled={!consent || busy || active}
                            onClick={() =>
                              mutate("/scans", {
                                siteId: site.id,
                                consent,
                                repair: true,
                              })
                            }
                          >
                            Repair demo &amp; rescan
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                )}
                <details className={site ? "more" : ""} open={!site}>
                  <summary className="font-semibold">
                    {site ? "Add another website" : "Add a website"}
                  </summary>
                  <form
                    method="post"
                    className="stack mt-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void mutate("/sites", { url, locale });
                    }}
                  >
                    <label>
                      Website URL
                      <input
                        type="url"
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        placeholder="https://yourbusiness.com/"
                        required
                      />
                    </label>
                    {hub.fixture && (
                      <button
                        type="button"
                        className="link justify-self-start text-sm"
                        onClick={() => {
                          setUrl(fixtureUrl);
                          setLocale("en-US");
                        }}
                      >
                        Use local demo site
                      </button>
                    )}
                    <label>
                      Website locale
                      <select
                        value={locale}
                        onChange={(e) => setLocale(e.target.value)}
                      >
                        <option value="en-US">English (US)</option>
                        <option value="en-GB">English (UK)</option>
                      </select>
                    </label>
                    {preview && <p className="hint">Will add {preview}</p>}
                    <Button disabled={busy || !preview}>Add site</Button>
                  </form>
                </details>
              </section>
            )}
            {(owner || workspace.role === "editor") && (
              <section className="card stack">
                <h2>
                  <NotebookPen aria-hidden />
                  Manual sources
                </h2>
                <p>
                  No website required. Add a fact or import a plain text file.
                </p>
                <Button
                  variant="outline"
                  className="justify-self-start"
                  aria-expanded={manual}
                  onClick={() => setManual(!manual)}
                >
                  {manual ? "Close form" : "Add manual source"}
                </Button>
                {manual && <Manual busy={busy} mutate={mutate} />}
              </section>
            )}
            <section className="card stack">
              <h2>
                <History aria-hidden />
                Source history
              </h2>
              {!hub.runs.length && <p>No sources yet.</p>}
              <div className="divided">
                {hub.runs.map((r, i) => (
                  <details key={r.id} open={i === 0}>
                    <summary className="text-sm font-semibold break-all">
                      {r.source} <Pill state={r.status} />
                    </summary>
                    <div className="stack tight mt-2">
                      <small className="meta">{when(r.created_at)}</small>
                      {r.reason && <p>{r.reason}</p>}
                      {r.pages.map((p) => (
                        <div className="text-[13px]" key={p.url}>
                          <span className="block break-all">{p.url}</span>
                          <strong
                            className={
                              p.reason ? "text-[#744000]!" : "text-[#07513f]!"
                            }
                          >
                            {p.reason || "Read successfully"}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          </div>
          <div className="min-w-0">
            {site && (
              <div className="segments mb-4">
                <button
                  aria-pressed={!showSeo}
                  onClick={() => setShowSeo(false)}
                >
                  Brand facts
                </button>
                <button aria-pressed={showSeo} onClick={() => setShowSeo(true)}>
                  SEO audit
                </button>
              </div>
            )}
            {showSeo && site ? (
              <Seo
                site={site}
                busy={busy || !!active}
                owner={owner}
                writes={owner || workspace.role === "editor"}
                mutate={mutate}
              />
            ) : (
              <Review
                facts={hub.facts}
                owner={owner}
                busy={busy}
                mutate={mutate}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
function Manual({ busy, mutate }: { busy: boolean; mutate: Mutate }) {
  const [error, setError] = useState("");
  return (
    <div className="stack">
      <form
        method="post"
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          if (
            await mutate(
              "/brand/manual",
              Object.fromEntries(new FormData(form)),
            )
          )
            form.reset();
        }}
      >
        <label>
          Fact type
          <select name="field">
            {Object.entries(fieldNames).map(([key, name]) => (
              <option value={key} key={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fact value
          <input name="value" maxLength={300} required />
        </label>
        <label>
          Source or reference
          <input
            name="source"
            placeholder="Owner interview"
            maxLength={120}
            required
          />
        </label>
        <Button disabled={busy} className="justify-self-start">
          Save manual fact
        </Button>
      </form>
      <form
        method="post"
        className="stack more"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          const form = e.currentTarget;
          const file = new FormData(form).get("file");
          if (
            !(file instanceof File) ||
            file.size > 16000 ||
            !file.name.toLowerCase().endsWith(".txt")
          )
            return setError("Choose a .txt file up to 16 KB.");
          try {
            const text = new TextDecoder("utf-8", { fatal: true }).decode(
              await file.arrayBuffer(),
            );
            if (await mutate("/brand/manual", { filename: file.name, text }))
              form.reset();
          } catch {
            setError("Choose a UTF-8 text file.");
          }
        }}
      >
        <label>
          Plain text file
          <input type="file" name="file" accept=".txt,text/plain" required />
        </label>
        <p className="hint">
          UTF-8, up to 16 KB. Use one line per field, such as “Location: Your
          city” or “Tone: Helpful”.
        </p>
        {error && (
          <p role="alert" className="banner bad">
            {error}
          </p>
        )}
        <Button
          variant="outline"
          disabled={busy}
          className="justify-self-start"
        >
          Import text
        </Button>
      </form>
    </div>
  );
}
