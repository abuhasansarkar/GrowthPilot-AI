"use client";
import { useState } from "react";
import type { InsightsData } from "../../../../../packages/contracts/insights";
import { when } from "../ui";
type Day = InsightsData["daily"][number];
type Key = "leads" | "visits" | "clicks" | "impressions";
const metrics: [Key, string][] = [
  ["leads", "Leads"],
  ["visits", "Tracked visits"],
  ["clicks", "Search clicks"],
  ["impressions", "Search impressions"],
];
export function ceiling(top: number) {
  const step = 10 ** Math.floor(Math.log10(Math.max(top, 1)));
  const nice = [1, 2, 4, 5, 10].find((n) => n * step >= top)! * step;
  return Math.max(2, nice);
}
// Long ranges are easier to read by week. A gap means no data, not zero.
export function group(days: Day[], key: Key) {
  const size = days.length > 62 ? 7 : 1;
  const bars: { from: string; to: string; value: number | null }[] = [];
  for (let i = 0; i < days.length; i += size) {
    const part = days.slice(i, i + size),
      known = part.flatMap((d) => d[key] ?? []);
    bars.push({
      from: part[0]!.date,
      to: part.at(-1)!.date,
      value: known.length ? known.reduce((n, v) => n + v, 0) : null,
    });
  }
  return bars;
}
export function Daily({ days }: { days: Day[] }) {
  const [key, pick] = useState<Key>("leads");
  const name = metrics.find(([k]) => k === key)![1];
  const bars = group(days, key),
    total = bars.reduce((n, b) => n + (b.value ?? 0), 0),
    weekly = days.length > 62;
  const top = ceiling(Math.max(0, ...bars.map((b) => b.value ?? 0)));
  const label = (b: (typeof bars)[number]) =>
    when(b.from) + (b.from === b.to ? "" : " to " + when(b.to));
  return (
    <section className="card stack" aria-label="Results over time">
      <div className="row between">
        <h2>
          {name} by {weekly ? "week" : "day"}
        </h2>
        <div className="segments">
          {metrics.map(([k, text]) => (
            <button key={k} aria-pressed={k === key} onClick={() => pick(k)}>
              {text}
            </button>
          ))}
        </div>
      </div>
      {total ? (
        <div className="chart">
          {[1, 0.5].map((part) => (
            <div
              key={part}
              className="grid-line"
              style={{ top: 22 + 170 * (1 - part) }}
            >
              <span>{(top * part).toLocaleString("en-US")}</span>
            </div>
          ))}
          <div
            className="bars"
            role="img"
            aria-label={
              name +
              ": " +
              total.toLocaleString("en-US") +
              " in total. Every value is in the daily numbers table."
            }
          >
            {bars.map((b) => (
              <div key={b.from} className="bar">
                {!!b.value && <i style={{ height: (b.value / top) * 170 }} />}
                <span className="tip">
                  {label(b)}:{" "}
                  <b>
                    {b.value === null
                      ? "no data"
                      : b.value.toLocaleString("en-US")}
                  </b>
                </span>
              </div>
            ))}
          </div>
          <div className="ends">
            <span>{when(days[0]!.date)}</span>
            <span>{when(days.at(-1)!.date)}</span>
          </div>
        </div>
      ) : (
        <p>Nothing was recorded for this figure in these dates.</p>
      )}
    </section>
  );
}
