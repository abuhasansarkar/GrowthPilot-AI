"use client";
import { useEffect, useState } from "react";
import type { Sessions } from "../../../../packages/contracts/app";
import { Button } from "../../../../packages/ui/components/button";
import { request } from "../request";
import { useWhen } from "./shell";
import { Pill } from "./ui";
// Every browser and phone that can open this account.
export function Devices() {
  const when = useWhen(),
    [list, setList] = useState<Sessions>(),
    [info, setInfo] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const load = (signal?: AbortSignal) =>
    request<Sessions>("/v1/sessions", undefined, undefined, signal).then(
      setList,
    );
  useEffect(() => {
    const stop = new AbortController();
    load(stop.signal).catch((e: Error) => {
      if (!stop.signal.aborted) setError(e.message);
    });
    return () => stop.abort();
  }, []);
  async function end(run: () => Promise<unknown>, text: string) {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await run();
      setInfo(text);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="more stack tight">
      <h3>Devices</h3>
      <p>Lost a device or used a shared computer? Sign it out here.</p>
      {!!list?.length && (
        <ul className="divided" aria-label="Signed-in devices">
          {list.map((d) => (
            <li key={d.id} className="row between">
              <span>
                <b className="font-semibold">{d.name}</b>
                {d.app && " · App"}
                <small className="meta block">
                  Signed in {when(d.startedAt)}
                </small>
              </span>
              {d.current ? (
                <Pill tone="good">This device</Pill>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={"Sign out " + d.name}
                  onClick={() =>
                    end(
                      () =>
                        request(
                          "/v1/sessions/" + encodeURIComponent(d.id),
                          undefined,
                          undefined,
                          undefined,
                          "DELETE",
                        ),
                      d.name + " is signed out.",
                    )
                  }
                >
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Button
        variant="outline"
        className="justify-self-start"
        disabled={busy}
        onClick={() =>
          end(
            () => request("/api/auth/revoke-other-sessions", {}),
            "Other sessions revoked.",
          )
        }
      >
        Sign out other sessions
      </Button>
      {info && (
        <p role="status" className="banner">
          {info}
        </p>
      )}
      {error && (
        <p role="alert" className="banner bad">
          {error}
        </p>
      )}
    </div>
  );
}
