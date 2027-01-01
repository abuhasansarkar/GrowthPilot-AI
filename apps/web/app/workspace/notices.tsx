"use client";
import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import Link from "next/link";
import { request } from "../request";
import { useShell, useWhen } from "./shell";
import { readable } from "./ui";
import { Button } from "../../../../packages/ui/components/button";
import {
  noticeText,
  type Inbox,
  type Preferences,
} from "../../../../packages/contracts/agency";
const noticePages: Record<string, string> = {
  report: "insights",
  search: "insights",
  briefing: "cmo",
  task: "tasks",
  client_report: "client-reports",
  lead: "leads",
  lead_waiting: "leads",
  ask: "reputation",
  google_review: "reputation",
};
export function Notices({ wid, link }: { wid: string; link: string }) {
  const root = "/v1/workspaces/" + wid + "/notices";
  const [inbox, setInbox] = useState<Inbox>(),
    [form, edit] = useState<Preferences>(),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const { setInbox: share } = useShell(),
    when = useWhen();
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const next = await request<Inbox>(root, undefined, undefined, signal);
      setInbox(next);
      share(next);
      edit((now) => now ?? next.preferences);
    },
    [root, share],
  );
  useEffect(() => {
    const controller = new AbortController();
    const run = () =>
      refresh(controller.signal).catch((e) => {
        if (!controller.signal.aborted) notify(e.message);
      });
    void run();
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, 15000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [refresh]);
  async function send(body: object, done: string) {
    wait(true);
    notify("");
    inform("");
    try {
      await request(root, body);
      await refresh();
      inform(done);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (!inbox || !form)
    return message ? (
      <p role="alert" className="banner bad">
        {message}
      </p>
    ) : null;
  const set = (part: Partial<Preferences>) => edit({ ...form, ...part });
  const time = (label: string, key: "digest" | "quiet_start" | "quiet_end") => (
    <label>
      {label}
      <input
        type="time"
        required
        value={form[key]}
        onChange={(e) => set({ [key]: e.target.value.slice(0, 5) })}
      />
    </label>
  );
  return (
    <section className="card stack" aria-label="Notices" id="notices">
      <div className="row between">
        <h2>
          <Bell aria-hidden />
          Notices ({inbox.unread} new)
        </h2>
        {!!inbox.unread && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => send({ action: "read" }, "All notices read.")}
          >
            Mark all read
          </Button>
        )}
      </div>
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
      {!inbox.items.length && (
        <p>Nothing yet. Reviews, deliveries and reports will show up here.</p>
      )}
      {!!inbox.items.length && (
        <ul className="divided">
          {inbox.items.slice(0, 8).map((n) => (
            <li key={n.id} className="text-sm">
              <Link
                className={n.read ? "font-medium hover:underline" : "link"}
                prefetch={false}
                href={
                  noticePages[n.kind]
                    ? "/workspace/" + noticePages[n.kind] + "/" + wid
                    : link
                }
              >
                {n.read ? "" : "New: "}
                {noticeText[n.kind] ?? "Update"}
              </Link>
              <span className="block">{readable(n.title)}</span>
              <small className="meta">{when(n.at)}</small>
            </li>
          ))}
        </ul>
      )}
      <details className="more">
        <summary>Email preferences</summary>
        <form
          method="post"
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void send(
              { action: "preferences", preferences: form },
              "Preferences saved.",
            );
          }}
        >
          <label>
            Email notices
            <select
              value={form.mode}
              onChange={(e) =>
                set({ mode: e.target.value as Preferences["mode"] })
              }
            >
              <option value="daily">Daily digest</option>
              <option value="instant">As they happen</option>
              <option value="off">Off</option>
            </select>
          </label>
          <div className="fields">
            {form.mode === "daily" && time("Digest time", "digest")}
            {time("Quiet hours start", "quiet_start")}
            {time("Quiet hours end", "quiet_end")}
          </div>
          <label>
            Your time zone
            <input
              required
              maxLength={80}
              value={form.timezone}
              onChange={(e) => set({ timezone: e.target.value })}
            />
          </label>
          <p className="hint">
            No email is sent during quiet hours. A digest time must be outside
            them.
          </p>
          <Button disabled={busy} className="justify-self-start">
            Save preferences
          </Button>
        </form>
      </details>
    </section>
  );
}
