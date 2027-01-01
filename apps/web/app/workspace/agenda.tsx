import { useState } from "react";
import Link from "next/link";
import { CalendarDays, ArrowUpRight } from "lucide-react";
import {
  wall,
  type Publication,
} from "../../../../packages/contracts/calendar";
import { day } from "../../../../packages/contracts/planner";
import { ChannelIcon, monthName, Pill, when } from "./ui";
export function Agenda({
  items,
  timezone,
  url,
}: {
  items: Publication[];
  timezone: string;
  url: string;
}) {
  const today = wall(Date.now(), timezone).slice(0, 10);
  const [date, select] = useState("");
  const dated = items.map((item) => ({
    item,
    date: wall(Date.parse(item.due), timezone).slice(0, 10),
  }));
  const visible = date
    ? dated.filter((x) => x.date === date)
    : dated.slice(0, 4);
  const weekday = (d: string) => when(d).slice(0, 3);
  return (
    <section className="card stack gp-agenda">
      <div className="row between">
        <h2>
          <CalendarDays aria-hidden />
          Up next
        </h2>
        <Link className="link text-sm" href={url}>
          See calendar
        </Link>
      </div>
      <div
        className="gp-week"
        role="group"
        aria-label={"Next seven days in " + timezone}
      >
        {Array.from({ length: 7 }, (_, i) => {
          const d = day(today, i),
            n = dated.filter((x) => x.date === d).length;
          return (
            <button
              type="button"
              key={d}
              aria-pressed={date === d}
              aria-current={i === 0 ? "date" : undefined}
              aria-label={
                weekday(d) +
                " " +
                Number(d.slice(-2)) +
                ", " +
                monthName(d.slice(0, 7)) +
                ", " +
                n +
                " scheduled"
              }
              onClick={() => select(date === d ? "" : d)}
            >
              <span>{weekday(d)}</span> <b>{Number(d.slice(-2))}</b>
              <i aria-hidden data-filled={!!n} />
            </button>
          );
        })}
      </div>
      <div className="gp-dates" aria-live="polite">
        {date && (
          <div className="row between">
            <span>
              {when(date)} · {visible.length} scheduled
            </span>
            <button className="link" type="button" onClick={() => select("")}>
              Show upcoming
            </button>
          </div>
        )}
        {visible.map(({ item: p }) => (
          <Link
            key={p.id}
            className="item"
            prefetch={false}
            href={url + "?item=" + p.id + "&date=" + p.local.slice(0, 10)}
          >
            <ChannelIcon name={p.channel} />
            <span>
              <b>{p.title}</b>
              <small>
                {when(wall(Date.parse(p.due), timezone))} · {p.destination}
              </small>
            </span>
            <Pill state={p.status} />
          </Link>
        ))}
        {date && !visible.length && (
          <Link className="item" href={url + "?date=" + date}>
            <CalendarDays aria-hidden />
            <span>Open this day in Calendar</span>
            <ArrowUpRight aria-hidden size={16} />
          </Link>
        )}
      </div>
    </section>
  );
}
