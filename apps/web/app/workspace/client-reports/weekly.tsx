"use client";
import { useState } from "react";
import { Send, X } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  reportPeople,
  type MailDesk,
} from "../../../../../packages/contracts/report-mail";
import { useWhen } from "../shell";
import { Loading, Pill } from "../ui";
import {
  Messages,
  onSubmit,
  text,
  useResource,
  type Resource,
} from "../resource";
const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
// The client gets the report without an account and without asking for it.
export function Weekly({ wid }: { wid: string }) {
  const desk = useResource<MailDesk>(
    "/v1/workspaces/" + wid + "/client-reports/weekly",
  );
  const { data, version } = desk;
  return (
    <section className="card stack" aria-labelledby="weekly-title">
      <div className="row between">
        <h2 id="weekly-title">Every week by email</h2>
        {data && (
          <Pill tone={data.plan.active ? "good" : "plain"}>
            {data.plan.active ? "On" : "Off"}
          </Pill>
        )}
      </div>
      <Messages {...desk} retry={() => void desk.load()} />
      {!data && !desk.error && <Loading rows={2} />}
      {data && <Plan key={version} desk={{ ...desk, data }} />}
    </section>
  );
}
function Plan({ desk }: { desk: Resource<MailDesk> & { data: MailDesk } }) {
  const { data, busy, send, mark, fail } = desk,
    { plan } = data,
    when = useWhen();
  const [people, set] = useState(plan.people),
    [entry, type] = useState("");
  const add = () => {
    const email = entry.trim().toLowerCase();
    if (!email) return people;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fail("Enter a full email address.");
      return null;
    }
    const next = [...new Set([...people, email])];
    set(next);
    type("");
    fail("");
    mark(true);
    return next;
  };
  const save = (active: boolean) => (f: FormData) => {
    const list = add();
    if (!list) return;
    void send(
      {
        action: "save",
        plan: {
          revision: plan.revision,
          active,
          weekday: Number(text(f, "weekday")),
          clock: text(f, "clock"),
          note: text(f, "note"),
          sales: f.get("sales") === "on",
          people: list,
        },
      },
      active ? "The weekly report is on." : "The weekly report is off.",
    );
  };
  const stopped = data.history.filter((p) => p.stopped);
  return (
    <form
      className="stack"
      onChange={() => mark(true)}
      onSubmit={onSubmit(save(true))}
    >
      <p>
        {plan.active
          ? "The next report goes out " + when(data.next!) + "."
          : "The last seven days, with your name on it. The client needs no account."}
      </p>
      {data.issue && (
        <p role="status" className="banner warn">
          {data.issue}
        </p>
      )}
      <div className="stack tight">
        <label>
          Who gets it
          <span className="row flex-nowrap!">
            <input
              type="email"
              value={entry}
              maxLength={254}
              placeholder="client@company.com"
              disabled={people.length >= reportPeople}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || !entry.trim()) return;
                e.preventDefault();
                add();
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={!entry.trim()}
              onClick={add}
            >
              Add
            </Button>
          </span>
        </label>
        {!!people.length && (
          <ul className="divided" aria-label="People who get the report">
            {people.map((email) => {
              const sent = data.history.find((p) => p.email === email)?.sent;
              return (
                <li key={email} className="row between">
                  <span className="break-all">
                    {email}
                    <small className="meta block">
                      {sent ? "Last email " + when(sent) : "No email yet"}
                    </small>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={"Remove " + email}
                    onClick={() => {
                      set(people.filter((p) => p !== email));
                      mark(true);
                    }}
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {!!stopped.length && (
          <p className="hint">
            Stopped by the person: {stopped.map((p) => p.email).join(", ")}
          </p>
        )}
      </div>
      <div className="fields">
        <label>
          Day
          <select name="weekday" defaultValue={plan.weekday}>
            {weekdays.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Time
          <input name="clock" type="time" required defaultValue={plan.clock} />
        </label>
      </div>
      <label>
        A line above the numbers
        <textarea
          name="note"
          rows={2}
          maxLength={500}
          defaultValue={plan.note}
          placeholder="Optional"
        />
      </label>
      <label>
        <input type="checkbox" name="sales" defaultChecked={plan.sales} />
        Include net sales from Sales CRM
      </label>
      <label>
        <input type="checkbox" required defaultChecked={plan.active} />
        These people know that they will get this report
      </label>
      <div className="row">
        <Button type="submit" disabled={busy}>
          {plan.active ? "Save changes" : "Turn on"}
        </Button>
        {plan.active && (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={(e) => save(false)(new FormData(e.currentTarget.form!))}
            >
              Turn off
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || desk.dirty}
              title={desk.dirty ? "Save your changes first" : undefined}
              onClick={() => {
                if (
                  confirm(
                    "Send the report of the last seven days to " +
                      plan.people.join(", ") +
                      " now?",
                  )
                )
                  void send(
                    { action: "now", revision: plan.revision },
                    "The report goes out within a minute.",
                  );
              }}
            >
              <Send aria-hidden /> Send now
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
