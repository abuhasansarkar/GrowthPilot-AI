"use client";
import Link from "next/link";
import {
  metricNames,
  metrics,
  type GoogleMonth,
} from "../../../../../packages/contracts/google-profile";
import { Pill } from "../ui";
import { useResource } from "../resource";
import css from "./sources.module.css";
// The profile answers on its own, so a slow Google never holds up the page.
export function GoogleNumbers({
  wid,
  month,
  last,
}: {
  wid: string;
  month: string;
  last: string;
}) {
  const view = useResource<GoogleMonth>(
    "/v1/workspaces/" + wid + "/google/month?month=" + month,
  );
  const { data, error } = view;
  // Nothing to connect on a server without access to Google.
  if (data?.state === "off") return null;
  const ready = data?.state === "ready" && data.month === month;
  return (
    <section className="card stack" aria-labelledby="google-title">
      <div className="row between">
        <h2 id="google-title">From your Google profile</h2>
        {ready && data.demo && <Pill>Demo data</Pill>}
      </div>
      {error || data?.state === "issue" ? (
        <p>
          {data?.issue ?? error}{" "}
          <button
            type="button"
            className="link"
            onClick={() => void view.load()}
          >
            Try again
          </button>
        </p>
      ) : data?.state === "connect" ? (
        <p>
          Connect your profile to see how many people called or asked for
          directions.{" "}
          <Link
            className="link"
            prefetch={false}
            href={"/workspace/reputation/" + wid + "/google"}
          >
            Connect the profile
          </Link>
        </p>
      ) : !ready ? (
        <p role="status">Asking Google…</p>
      ) : (
        <>
          <dl className={css.profile}>
            {metrics.map((m) => (
              <div key={m}>
                <dt>{metricNames[m]}</dt>
                <dd>
                  {data.current?.[m]?.toLocaleString("en-US") ?? "No number"}
                  <small>
                    {data.before?.[m] == null
                      ? "No number for " + last
                      : data.before[m].toLocaleString("en-US") + " in " + last}
                  </small>
                </dd>
              </div>
            ))}
          </dl>
          <p className="hint">
            Google counts a tap on Call, not the talk itself. Numbers of the
            last days can still change.
          </p>
        </>
      )}
    </section>
  );
}
