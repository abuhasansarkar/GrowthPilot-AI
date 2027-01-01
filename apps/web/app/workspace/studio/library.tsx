"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Folder, PenLine, Plus } from "lucide-react";
import {
  channels,
  day,
  type Library as Data,
} from "../../../../../packages/contracts/planner";
import type { QueueData } from "../../../../../packages/contracts/review";
import { splitTags } from "../../../../../packages/contracts/tools";
import { channelName } from "../../../../../packages/contracts/website";
import { request } from "../../request";
import { ChannelIcon, Empty, Loading, PageHead, Pill, when } from "../ui";
export function Library({ wid }: { wid: string }) {
  const [data, setData] = useState<Data>(),
    [sent, setSent] = useState<Record<string, number>>({}),
    [message, notify] = useState(""),
    [query, search] = useState(""),
    [status, setStatus] = useState(""),
    [folder, setFolder] = useState(""),
    [tag, setTag] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<Data>(
      "/v1/workspaces/" + wid + "/campaigns",
      undefined,
      undefined,
      controller.signal,
    )
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) notify(e.message);
      });
    // The list still works when the queue cannot be read.
    request<QueueData>(
      "/v1/workspaces/" + wid + "/reviews",
      undefined,
      undefined,
      controller.signal,
    )
      .then(({ rows }) => {
        const slots: Record<string, Set<number>> = {};
        for (const r of rows) (slots[r.campaign_id] ??= new Set()).add(r.slot);
        setSent(
          Object.fromEntries(
            Object.entries(slots).map(([id, posts]) => [id, posts.size]),
          ),
        );
      })
      .catch(() => {});
    return () => controller.abort();
  }, [wid]);
  const planner = "/workspace/plan/" + wid;
  const label = (id: string) => data?.labels[id];
  const tagsOf = (id: string) => splitTags(label(id)?.tags ?? "");
  const kind = (s: Data["campaigns"][number]["snapshot"], id: string) =>
    s.cancelled
      ? "Cancelled"
      : !s.plan
        ? "Needs a plan"
        : sent[id]
          ? "Sent for review"
          : "Ready to write";
  const all = data?.campaigns ?? [];
  const unique = (values: string[]) =>
    [...new Set(values.filter(Boolean))].sort();
  const folders = unique(all.map((c) => label(c.id)?.folder ?? "")),
    tags = unique(all.flatMap((c) => tagsOf(c.id)));
  const words = query.trim().toLowerCase();
  const shown = all.filter(
    ({ id, snapshot: s }) =>
      (!status || kind(s, id) === status) &&
      (!folder || label(id)?.folder === folder) &&
      (!tag || tagsOf(id).includes(tag)) &&
      (!words ||
        [s.brief.goal, s.plan?.service, label(id)?.folder, label(id)?.tags]
          .join(" ")
          .toLowerCase()
          .includes(words)),
  );
  return (
    <main className="page">
      <PageHead
        title="Content Studio"
        actions={
          data && (
            <Link className="btn-link" href={planner}>
              <Plus size={16} aria-hidden />
              Plan a campaign
            </Link>
          )
        }
      >
        Pick a campaign to write, edit and send its posts for review.
      </PageHead>
      {message && (
        <p role="alert" className="banner bad">
          {message}
        </p>
      )}
      {!data ? (
        !message && <Loading rows={2} />
      ) : !data.campaigns.length ? (
        <Empty icon={PenLine} title="No campaigns yet">
          <p>
            Plan four weeks first. The studio then writes one draft for each
            post in the plan.
          </p>
          <Link className="btn-link primary" href={planner}>
            Plan a campaign
          </Link>
        </Empty>
      ) : (
        <>
          {all.length > 1 && (
            <div className="filters wide">
              <input
                type="search"
                aria-label="Search campaigns"
                placeholder="Search by goal, service, folder or tag"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {(
                [
                  [
                    "Status",
                    status,
                    setStatus,
                    unique(all.map((c) => kind(c.snapshot, c.id))),
                  ],
                  ["Folder", folder, setFolder, folders],
                  ["Tag", tag, setTag, tags],
                ] as const
              ).map(
                ([name, value, set, values]) =>
                  values.length > 0 && (
                    <select
                      key={name}
                      aria-label={name}
                      value={value}
                      onChange={(e) => set(e.target.value)}
                    >
                      <option value="">
                        {name === "Status"
                          ? "All statuses"
                          : "All " + name.toLowerCase() + "s"}
                      </option>
                      {values.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  ),
              )}
              {(words || status || folder || tag) && (
                <button
                  className="link text-sm"
                  onClick={() => {
                    search("");
                    setStatus("");
                    setFolder("");
                    setTag("");
                  }}
                >
                  Reset filters
                </button>
              )}
            </div>
          )}
          {!shown.length && (
            <Empty icon={PenLine} title="No campaign matches these filters" />
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map(({ id, snapshot: s }) => {
              const ready = !!s.plan && !s.cancelled,
                posts = s.plan?.weeks.flatMap((w) => w.items).length ?? 0;
              return (
                <Link
                  key={id}
                  prefetch={false}
                  className="card stack hover:border-primary!"
                  href={
                    ready
                      ? "/workspace/studio/" + wid + "/" + id
                      : planner + "?campaign=" + id
                  }
                >
                  <div className="row between">
                    <Pill
                      state={s.cancelled ? "cancelled" : undefined}
                      tone={s.cancelled ? undefined : ready ? "good" : "warn"}
                    >
                      {s.cancelled
                        ? "Cancelled"
                        : ready
                          ? sent[id]
                            ? sent[id] + " of " + posts + " sent for review"
                            : "Ready to write"
                          : "Needs a plan"}
                    </Pill>
                    <ChevronRight size={18} aria-hidden />
                  </div>
                  <h2>{s.brief.goal || "Untitled brief"}</h2>
                  <p>
                    {s.brief.start
                      ? when(s.brief.start) +
                        " to " +
                        when(day(s.brief.start, 27))
                      : "No start date"}
                  </p>
                  <div className="row">
                    {channels
                      .filter((c) => s.brief[c])
                      .map((c) => (
                        <span
                          key={c}
                          className="flex items-center gap-1.5 text-[13px]"
                        >
                          <ChannelIcon name={c} small />
                          {s.brief[c]} {channelName(c)}
                        </span>
                      ))}
                  </div>
                  {(label(id)?.folder || tagsOf(id).length > 0) && (
                    <div className="row">
                      {label(id)?.folder && (
                        <span className="flex items-center gap-1.5 text-[13px]">
                          <Folder size={14} aria-hidden />
                          {label(id)!.folder}
                        </span>
                      )}
                      {tagsOf(id).map((t) => (
                        <Pill key={t}>{t}</Pill>
                      ))}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
