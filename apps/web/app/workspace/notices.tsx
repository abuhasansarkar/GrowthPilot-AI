"use client";
import { useCallback, useEffect, useState } from "react";
import { request } from "../request";
import { Button } from "../../../../packages/ui/components/button";
import {
  noticeText,
  type Inbox,
  type Preferences,
} from "../../../../packages/contracts/agency";
export function Notices({ wid, link }: { wid: string; link: string }) {
  const root = "/v1/workspaces/" + wid + "/notices";
  const [inbox, setInbox] = useState<Inbox>(),
    [form, edit] = useState<Preferences>(),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const refresh = useCallback(async () => {
    const next = await request<Inbox>(root);
    setInbox(next);
    edit((now) => now ?? next.preferences);
  }, [root]);
  useEffect(() => {
    let active = true;
    const run = () =>
      refresh().catch((e) => {
        if (active) notify(e.message);
      });
    void run();
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, 15000);
    return () => {
      active = false;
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
  if (!inbox || !form) return message ? <p role="alert">{message}</p> : null;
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
    <section className="panel box" aria-label="Notices">
      <h2>Notices ({inbox.unread} new)</h2>
      {message && <p role="alert">{message}</p>}
      {info && <p role="status">{info}</p>}
      {!inbox.items.length && <p className="my-3">Nothing yet.</p>}
      <ul className="my-3 grid gap-2">
        {inbox.items.slice(0, 8).map((n) => (
          <li key={n.id}>
            <a
              className="underline"
              href={
                ["report", "search"].includes(n.kind)
                  ? "/workspace/insights/" + wid
                  : link
              }
            >
              {n.read ? "" : "New: "}
              {noticeText[n.kind] ?? "Update"}
            </a>
            : {n.title}
            <br />
            <small>{new Date(n.at).toLocaleString()}</small>
          </li>
        ))}
      </ul>
      {!!inbox.unread && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => send({ action: "read" }, "All notices read.")}
        >
          Mark all read
        </Button>
      )}
      <details className="my-3">
        <summary>Email preferences</summary>
        <form
          method="post"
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
          {form.mode === "daily" && time("Digest time", "digest")}
          {time("Quiet hours start", "quiet_start")}
          {time("Quiet hours end", "quiet_end")}
          <label>
            Your time zone
            <input
              required
              maxLength={80}
              value={form.timezone}
              onChange={(e) => set({ timezone: e.target.value })}
            />
          </label>
          <p>
            No email is sent during quiet hours. A digest time must be outside
            them.
          </p>
          <Button disabled={busy}>Save preferences</Button>
        </form>
      </details>
    </section>
  );
}
