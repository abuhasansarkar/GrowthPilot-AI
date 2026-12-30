"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, DoorOpen, History } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import type { Detail } from "../../../../../packages/contracts/access";
import {
  describe,
  groups,
  type Activity,
} from "../../../../../packages/contracts/tools";
import { request } from "../../request";
import { useShell, useWhen } from "../shell";
import { Loading } from "../ui";
export function Profile({
  detail: w,
  done,
}: {
  detail: Detail;
  done: (text: string) => void;
}) {
  const { refresh, setBusy, setError, busy } = useShell();
  return (
    <section className="card stack" id="profile">
      <h2>
        <Building2 aria-hidden />
        Business profile
      </h2>
      <form
        method="post"
        className="stack"
        key={w.revision}
        onSubmit={async (e) => {
          e.preventDefault();
          const form = Object.fromEntries(new FormData(e.currentTarget));
          setBusy(true);
          setError("");
          done("");
          try {
            await request(
              "/v1/workspaces/" + w.id,
              { ...form, revision: w.revision },
              undefined,
              undefined,
              "PUT",
            );
            await refresh(w.id);
            done("Business profile saved.");
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        <label>
          Business name
          <input name="name" required maxLength={80} defaultValue={w.name} />
        </label>
        <div className="fields max-sm:grid-cols-1!">
          <label>
            City
            <input name="city" maxLength={80} defaultValue={w.city ?? ""} />
          </label>
          <label>
            Service
            <input
              name="service"
              maxLength={140}
              defaultValue={w.service ?? ""}
            />
          </label>
          <label>
            Call to action
            <input
              name="cta"
              maxLength={100}
              pattern="/[a-zA-Z0-9\/_\-]+"
              title="A path on your website, such as /quote"
              placeholder="/quote"
              defaultValue={w.cta ?? ""}
            />
          </label>
        </div>
        <div className="fields max-sm:grid-cols-1!">
          <label>
            Time zone
            <input
              name="timezone"
              required
              list="zones"
              defaultValue={w.timezone}
            />
          </label>
          <label>
            Locale
            <select name="locale" defaultValue={w.locale}>
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
            </select>
          </label>
        </div>
        <datalist id="zones">
          {Intl.supportedValuesOf("timeZone").map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        <p className="hint">
          A new time zone applies to new plans and to the calendar view. Posts
          that already have a time keep it.
        </p>
        <Button disabled={busy} className="justify-self-start">
          Save profile
        </Button>
      </form>
    </section>
  );
}
export function Log({ wid }: { wid: string }) {
  const when = useWhen();
  const [group, pick] = useState(""),
    [data, setData] = useState<Activity>(),
    [message, notify] = useState(""),
    [busy, wait] = useState(false);
  const path =
    "/v1/workspaces/" + wid + "/activity?" + (group ? "group=" + group : "");
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    notify("");
    request<Activity>(path, undefined, undefined, controller.signal)
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) notify(e.message);
      });
    return () => controller.abort();
  }, [path]);
  async function more() {
    if (!data?.nextCursor) return;
    wait(true);
    try {
      const next = await request<Activity>(path + "&cursor=" + data.nextCursor);
      setData({ ...next, items: [...data.items, ...next.items] });
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="card stack" aria-label="Activity log">
      <div className="row between">
        <h2>
          <History aria-hidden />
          Activity log
        </h2>
        <select
          className="w-auto! text-sm!"
          aria-label="Filter activity"
          value={group}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">All activity</option>
          {Object.entries(groups).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {message && (
        <p role="alert" className="banner bad">
          {message}
        </p>
      )}
      {!data ? (
        !message && <Loading rows={1} />
      ) : !data.items.length ? (
        <p>Nothing recorded for this filter.</p>
      ) : (
        <>
          <ul className="divided">
            {data.items.map((e) => (
              <li key={e.id} className="text-sm">
                <b className="font-semibold">{describe(e.action)}</b>
                <small className="meta">
                  {when(e.at)}
                  <span className="block">{e.by}</span>
                </small>
              </li>
            ))}
          </ul>
          {data.nextCursor && (
            <Button
              variant="outline"
              size="sm"
              className="justify-self-start"
              disabled={busy}
              onClick={more}
            >
              Show older activity
            </Button>
          )}
        </>
      )}
    </section>
  );
}
export function Leave({ detail: w }: { detail: Detail }) {
  const { refresh, setBusy, setError, busy, user } = useShell(),
    router = useRouter();
  return (
    <section className="card stack">
      <h2>
        <DoorOpen aria-hidden />
        Leave workspace
      </h2>
      <p>
        You lose access to {w.name} at once. Your work stays in the workspace.
        Only the owner can invite you again.
      </p>
      <Button
        variant="danger"
        className="justify-self-start"
        disabled={busy}
        onClick={async () => {
          if (!confirm("Leave " + w.name + "?")) return;
          setBusy(true);
          setError("");
          try {
            await request("/v1/workspaces/" + w.id + "/access", {
              action: "leave",
            });
            localStorage.removeItem("workspace:" + user.id);
            await refresh();
            router.push("/workspace");
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        Leave workspace
      </Button>
    </section>
  );
}
