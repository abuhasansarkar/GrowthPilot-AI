"use client";
import { useCallback, useEffect, useState } from "react";
import { request } from "../../request";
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
  const [state, setState] = useState<SearchState>(),
    [secret, reveal] = useState<{ key: string; url: string }>(),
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
    <section className="box" id="setup" aria-label="Data sources">
      <h2>Data sources</h2>
      {message && (
        <p role="alert" className="notice">
          {message}
        </p>
      )}
      {info && <p role="status">{info}</p>}
      <fieldset disabled={busy}>
        <h3>Search Console, read only</h3>
        {state?.notice && <p role="alert">{state.notice}</p>}
        {c && (
          <p>
            {c.property}
            {c.simulated && " (simulated)"} /{" "}
            {
              {
                connected: "Connected",
                revoked: "Access ended",
                disconnected: "Disconnected",
              }[c.status]
            }
            {c.lastSync &&
              " / Last sync " + new Date(c.lastSync).toLocaleString()}
          </p>
        )}
        {state && !state.demo && !state.configured && (
          <p>Search Console is not set up on this server yet.</p>
        )}
        <div className="tools">
          {state?.demo && (
            <Button onClick={() => start(true)}>
              {c ? "Reconnect simulated search" : "Connect simulated search"}
            </Button>
          )}
          {state?.configured && (
            <Button onClick={() => start(false)}>Connect Search Console</Button>
          )}
          {c?.status === "connected" && (
            <Button
              variant="outline"
              onClick={() =>
                act({ action: "disconnect" }, "Disconnected. Saved data stays.")
              }
            >
              Disconnect search
            </Button>
          )}
        </div>
        {!!state?.options.length && (
          <div className="week">
            <h3>Choose a property</h3>
            {state.options.map((property) => (
              <Button
                key={property}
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
          <details>
            <summary>Import older days</summary>
            <div className="tools">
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
        <h3>Website form events</h3>
        <p>
          The website server signs each event with this key. Never put the key
          in browser code.
        </p>
        <div className="tools">
          <Button variant="outline" onClick={() => show(false)}>
            Show signing key
          </Button>
          {replacing ? (
            <Button onClick={() => show(true)}>Confirm new key</Button>
          ) : (
            <Button variant="outline" onClick={() => replace(true)}>
              Replace key
            </Button>
          )}
          {state?.demo && (
            <a href={"/workspace/insights/" + wid + "/demo"}>
              Open demo website without a link
            </a>
          )}
        </div>
        {secret && (
          <div className="week">
            <p>
              Address <code>{secret.url}</code>
            </p>
            <p>
              Key <code>{secret.key}</code>
            </p>
            <Button variant="outline" onClick={() => reveal(undefined)}>
              Hide key
            </Button>
          </div>
        )}
      </fieldset>
    </section>
  );
}
