"use client";
import { useCallback, useEffect, useState } from "react";
import { Plug } from "lucide-react";
import { request } from "../../request";
import { useWhen } from "../shell";
import { Pill } from "../ui";
import { Button } from "../../../../../packages/ui/components/button";
import type { SearchState } from "../../../../../packages/contracts/insights";
export function Setup({
  wid,
  refresh,
}: {
  wid: string;
  refresh: () => Promise<void>;
}) {
  const google = "/v1/google-search/" + wid,
    keys = "/v1/workspaces/" + wid + "/insights/key";
  const when = useWhen();
  const [state, setState] = useState<SearchState>(),
    [secret, reveal] = useState<{ key: string; url: string; form: string }>(),
    [replacing, replace] = useState(false),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const load = useCallback(async () => {
    setState(await request<SearchState>(google));
  }, [google]);
  useEffect(() => {
    const run = () => load().catch((e) => notify(e.message));
    void run();
    if (location.hash === "#setup")
      document.getElementById("setup")?.scrollIntoView();
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, 10000);
    return () => clearInterval(timer);
  }, [load]);
  async function run(fn: () => Promise<void>, done = "") {
    wait(true);
    notify("");
    inform("");
    try {
      await fn();
      inform(done);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      await Promise.all([load(), refresh()]).catch((e) => notify(e.message));
      wait(false);
    }
  }
  const start = (simulated: boolean) =>
    run(async () => {
      const { url } = await request<{ url: string }>(google + "/start", {
        simulated,
      });
      location.assign(url);
    });
  const act = (body: object, done: string) =>
    run(async () => {
      await request(google, { ...body, revision: state?.revision });
    }, done);
  const show = (again: boolean) =>
    run(
      async () => {
        reveal(await request(keys, { replace: again }));
        replace(false);
      },
      again ? "New key created. The old key no longer works." : "",
    );
  const c = state?.connection;
  return (
    <section className="card stack" id="setup" aria-label="Data sources">
      <h2>
        <Plug aria-hidden />
        Data sources
      </h2>
      {message && (
        <p role="alert" className="banner bad">
          {message}
        </p>
      )}
      {info && (
        <p role="status" className="banner">
          {info}
        </p>
      )}
      <fieldset disabled={busy} className="cols halves">
        <div className="inset stack">
          <h3>Search Console, read only</h3>
          {state?.notice && (
            <p role="alert" className="banner warn">
              {state.notice}
            </p>
          )}
          {c && (
            <div className="stack tight">
              <p className="break-all">
                <strong>{c.property}</strong>
                {c.simulated && " (simulated)"}
              </p>
              <div className="row">
                <Pill
                  tone={
                    c.status === "connected"
                      ? "good"
                      : c.status === "revoked"
                        ? "bad"
                        : "plain"
                  }
                >
                  {
                    {
                      connected: "Connected",
                      revoked: "Access ended",
                      disconnected: "Disconnected",
                    }[c.status]
                  }
                </Pill>
                {c.lastSync && (
                  <span className="meta">Last sync {when(c.lastSync)}</span>
                )}
              </div>
            </div>
          )}
          {state && !state.demo && !state.configured && (
            <p>Search Console is not set up on this server yet.</p>
          )}
          <div className="row">
            {state?.demo && (
              <Button
                variant={c?.status === "connected" ? "outline" : "default"}
                onClick={() => start(true)}
              >
                {c ? "Reconnect simulated search" : "Connect simulated search"}
              </Button>
            )}
            {state?.configured && (
              <Button onClick={() => start(false)}>
                Connect Search Console
              </Button>
            )}
            {c?.status === "connected" && (
              <Button
                variant="outline"
                onClick={() =>
                  act(
                    { action: "disconnect" },
                    "Disconnected. Saved data stays.",
                  )
                }
              >
                Disconnect search
              </Button>
            )}
          </div>
          {!!state?.options.length && (
            <div className="stack tight">
              <h3>Choose a property</h3>
              {state.options.map((property) => (
                <Button
                  key={property}
                  variant="outline"
                  className="justify-self-start break-all"
                  onClick={() =>
                    act(
                      { action: "select", property },
                      "Connected. The first import has started.",
                    )
                  }
                >
                  {property}
                </Button>
              ))}
            </div>
          )}
          {c?.status === "connected" && !c.importing && (
            <details className="more">
              <summary>Import older days</summary>
              <div className="fields">
                <label>
                  First day
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </label>
                <label>
                  Last day
                  <input
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </label>
                <Button
                  variant="outline"
                  disabled={!from || !to}
                  onClick={() =>
                    act({ action: "import", from, to }, "Import started.")
                  }
                >
                  Import up to 90 days
                </Button>
              </div>
            </details>
          )}
        </div>
        <div className="inset stack">
          <h3>Website form events</h3>
          <p>
            Webflow, Wix, Shopify Flow and Zapier can send each new form to the
            form link. The form answers are not stored, except an email address
            that comes with its consent for follow-up emails. A website with its
            own server signs its events with the key instead, and can also match
            a lead to a post.
          </p>
          <div className="row">
            <Button variant="outline" onClick={() => show(false)}>
              Show form link and key
            </Button>
            {replacing ? (
              <Button variant="danger" onClick={() => show(true)}>
                Confirm new key
              </Button>
            ) : (
              <Button variant="outline" onClick={() => replace(true)}>
                Replace key
              </Button>
            )}
          </div>
          {secret && (
            <div className="stack tight">
              <p>Form link. Keep it secret and never put it in a page.</p>
              <code className="code">{secret.form}</code>
              <p>Address for signed events</p>
              <code className="code">{secret.url}</code>
              <p>Signing key</p>
              <code className="code">{secret.key}</code>
              <Button
                variant="outline"
                size="sm"
                className="justify-self-start"
                onClick={() => reveal(undefined)}
              >
                Hide key
              </Button>
            </div>
          )}
          {state?.demo && (
            <a
              className="link text-sm"
              href={"/workspace/insights/" + wid + "/demo"}
            >
              Open demo website without a link
            </a>
          )}
        </div>
      </fieldset>
    </section>
  );
}
