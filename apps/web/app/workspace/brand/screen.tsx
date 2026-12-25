"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import {
  ArrowLeft,
  Globe2,
  Navigation,
  History,
  NotebookPen,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  fieldNames,
  fixtureUrl,
  proofPath,
  type Hub,
} from "../../../../../packages/contracts/hub";
import type { Summary } from "../../../../../packages/contracts/access";
import { request } from "../../request";
import { Seo } from "./seo";
import { Review } from "./review";
import "./styles.css";
type Props = { workspace: Summary & { locale: string } };
export type Mutate = (
  path: string,
  data: unknown,
  revision?: number,
) => Promise<boolean>;
export function HubScreen({ workspace }: Props) {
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
        setHub(undefined);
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
    <div className="identity hub">
      <header>
        <div className="wrap flex justify-between items-center">
          <a
            href="/workspace"
            className="flex items-center gap-2 font-bold text-xl"
          >
            <span className="logo">
              <Navigation fill="white" size={20} />
            </span>
            GrowthPilot
          </a>
          <a className="link flex gap-2 items-center" href="/workspace">
            <ArrowLeft size={16} />
            Workspaces
          </a>
        </div>
      </header>
      <main className="wrap pb-14">
        <div className="hub-title">
          <div>
            <p className="kicker">
              {workspace.name} · {workspace.role}
            </p>
            <h1>Brand Hub</h1>
            <p>
              Collect business facts and review the evidence behind each one.
            </p>
          </div>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setError("");
              setMessage("");
              void load();
            }}
          >
            <RefreshCw size={15} />
            Refresh
          </Button>
        </div>
        <div ref={notice} tabIndex={-1}>
          {error && <p role="alert">{error}</p>}
          <div role="status" className="sr-only">
            {message}
          </div>
        </div>
        {!hub ? (
          !error && <p>Loading sources…</p>
        ) : (
          <div className="hub-grid">
            <div className="grid min-w-0 content-start gap-4">
              {owner && (
                <section className="panel">
                  <h2>
                    <Globe2 />
                    Website source
                  </h2>
                  {hub.sites.length > 0 && (
                    <label className="my-3">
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
                    <div className="source">
                      <strong className="flex gap-2 items-center text-sm">
                        <ShieldCheck size={17} />
                        {site.verified_at
                          ? "Verified"
                          : "Verify ownership"} · {site.locale}
                      </strong>
                      {site.url === fixtureUrl ? (
                        <p>
                          Local fixture · simulated ownership, no external
                          requests.
                        </p>
                      ) : (
                        <details open={!site.verified_at}>
                          <summary>Verification file</summary>
                          <p>Serve this exact token as plain text at</p>
                          <code>{new URL(proofPath, site.url).href}</code>
                          <code>{site.challenge}</code>
                        </details>
                      )}
                      {site.reason && <p role="alert">{site.reason}</p>}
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
                          <label className="consent">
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
                          {hub.fixture &&
                            site.url === fixtureUrl &&
                            site.seo && (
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
                  <details open={!site}>
                    <summary>
                      {site ? "Add another website" : "Add a website"}
                    </summary>
                    <form
                      method="post"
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
                          className="link self-start"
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
                          <option>en-US</option>
                          <option>en-GB</option>
                        </select>
                      </label>
                      {preview && (
                        <p>
                          Preview · {preview} · {locale}
                        </p>
                      )}
                      <Button disabled={busy || !preview}>Add site</Button>
                    </form>
                  </details>
                </section>
              )}
              {(owner || workspace.role === "editor") && (
                <section className="panel">
                  <h2>
                    <NotebookPen />
                    Manual sources
                  </h2>
                  <p>
                    No website required. Add a fact or import a plain text file.
                  </p>
                  <Button
                    variant="outline"
                    className="mt-3 w-full"
                    onClick={() => setManual(!manual)}
                  >
                    {manual ? "Close form" : "Add manual source"}
                  </Button>
                  {manual && <Manual busy={busy} mutate={mutate} />}
                </section>
              )}
              <section className="panel">
                <h2>
                  <History />
                  Source history
                </h2>
                {!hub.runs.length && <p>No sources yet.</p>}
                {hub.runs.map((r, i) => (
                  <details key={r.id} open={i === 0}>
                    <summary>
                      {r.source} · {r.status}
                    </summary>
                    <small>{new Date(r.created_at).toLocaleString()}</small>
                    {r.reason && <p>{r.reason}</p>}
                    {r.pages.map((p) => (
                      <div className="result" key={p.url}>
                        <span>{p.url}</span>
                        <strong>{p.reason || "Read successfully"}</strong>
                      </div>
                    ))}
                  </details>
                ))}
              </section>
            </div>
            <div className="min-w-0">
              {site && (
                <div className="mb-4 flex gap-2">
                  <Button
                    aria-pressed={!showSeo}
                    variant={showSeo ? "outline" : "default"}
                    onClick={() => setShowSeo(false)}
                  >
                    Brand facts
                  </Button>
                  <Button
                    aria-pressed={showSeo}
                    variant={showSeo ? "default" : "outline"}
                    onClick={() => setShowSeo(true)}
                  >
                    SEO audit
                  </Button>
                </div>
              )}
              {showSeo && site ? (
                <Seo
                  site={site}
                  busy={busy || !!active}
                  owner={owner}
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
    </div>
  );
}
function Manual({ busy, mutate }: { busy: boolean; mutate: Mutate }) {
  const [error, setError] = useState("");
  return (
    <>
      <form
        method="post"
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
        <Button disabled={busy}>Save manual fact</Button>
      </form>
      <form
        method="post"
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
        <p>
          UTF-8, up to 16 KB. Use one line per field, such as “Location: Your
          city” or “Tone: Helpful”.
        </p>
        {error && <p role="alert">{error}</p>}
        <Button variant="outline" disabled={busy}>
          Import text
        </Button>
      </form>
    </>
  );
}
