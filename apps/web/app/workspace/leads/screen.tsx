"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  Download,
  Inbox,
  Mail,
  MessageSquareText,
  Phone,
  Search,
  Undo2,
  UserPlus,
} from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  ago,
  dial,
  moves,
  sourceNames,
  stateNames,
  states,
  waitingFor,
  type Command,
  type Desk,
  type Lead,
  type State,
} from "../../../../../packages/contracts/leads";
import { readNumber } from "../../../../../packages/contracts/outcomes";
import { request } from "../../request";
import { useShell, useWhen } from "../shell";
import { Empty, Loading, PageHead, Pill } from "../ui";
import {
  InWorkspace,
  Messages,
  onSubmit,
  text,
  useResource,
  type Resource,
} from "../resource";
import { Call } from "./call";
import { Share, Form } from "./form";
import css from "./leads.module.css";
const tabs: Record<State, string> = {
  new: "Waiting",
  answered: "Answered",
  won: "Won",
  lost: "Not won",
  spam: "Spam",
};
const nothing: Record<State, [string, string]> = {
  new: [
    "Nobody is waiting",
    "New requests appear here, and you get a notice and an email at once.",
  ],
  answered: [
    "No open conversations",
    "Requests you answered stay here until the job is won or not.",
  ],
  won: [
    "No won jobs yet",
    "Mark a request as won and add what the job is worth.",
  ],
  lost: ["Nothing here", "Requests that did not become a job are kept here."],
  spam: ["No spam", "Junk is removed on its own after 30 days."],
};
const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const minutes = (n: number) =>
  n < 1 ? "under a minute" : n < 60 ? n + " min" : waitingFor(n * 60000);
type Write = (input: Command, done: string, back?: Lead) => Promise<boolean>;
export function LeadsScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Quote requests">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
function Workspace({ wid }: { wid: string }) {
  const path = "/v1/workspaces/" + wid + "/leads";
  const { overview, current } = useShell();
  const [tab, choose] = useState<State>("new"),
    [undo, offer] = useState<Lead>(),
    [panel, open] = useState<"" | "form" | "call">(""),
    [now, tick] = useState(() => Date.now()),
    [typed, type] = useState(""),
    [find, search] = useState("");
  const wanted = find ? "&find=" + encodeURIComponent(find) : "";
  const desk = useResource<Desk>(path + "?state=" + tab + wanted);
  const { data, load, dirty, busy, run, set } = desk;
  const ready = data?.state === tab;
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  // Waits for a pause, so a name is one question and not one for each letter.
  useEffect(() => {
    const timer = setTimeout(() => search(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);
  // The frame around the page checks once a minute, so a new request shows up here.
  const waiting = overview?.waiting,
    seen = useRef(waiting);
  useEffect(() => {
    if (waiting === seen.current) return;
    seen.current = waiting;
    if (!dirty && !busy && waiting !== data?.counts.new) void load();
  }, [waiting, dirty, busy, load, data?.counts.new]);
  const write: Write = async (input, done, back) => {
    offer(undefined);
    const saved = await run(() => request<Desk>(path, input), done);
    if (!saved || !data) return false;
    if (find) void load();
    const changed = saved.items[0];
    const items = changed
      ? changed.state === tab
        ? data.items.map((l) => (l.id === changed.id ? changed : l))
        : data.items.filter((l) => l.id !== changed.id)
      : data.items;
    set({
      ...data,
      ...saved,
      // The answer counts everybody, the list here only who was looked for.
      counts: find ? data.counts : saved.counts,
      state: data.state,
      items,
      nextCursor: data.nextCursor,
    });
    if (changed && back) offer({ ...back, revision: changed.revision });
    return true;
  };
  const more = () =>
    run(async () => {
      const next = await request<Desk>(
        path + "?state=" + tab + wanted + "&cursor=" + data!.nextCursor,
      );
      const known = new Set(data!.items.map((l) => l.id));
      set({
        ...next,
        items: [...data!.items, ...next.items.filter((l) => !known.has(l.id))],
      });
    }, "");
  const total = data
    ? states.reduce((n, s) => n + data.counts[s], 0) - data.counts.spam
    : 0;
  // Before the first request the form is the only thing to do here.
  const first = !!data && !data.form.active && !total && !find && !typed;
  return (
    <main className="page">
      <PageHead
        title="Quote requests"
        actions={
          data && (
            <>
              {(first ? (["call"] as const) : (["form", "call"] as const)).map(
                (p) => (
                  <Button
                    key={p}
                    variant={p === "call" ? "default" : "outline"}
                    aria-expanded={panel === p}
                    onClick={() => {
                      if (!dirty || confirm("Discard your unsaved changes?")) {
                        desk.clear();
                        offer(undefined);
                        open(panel === p ? "" : p);
                      }
                    }}
                  >
                    {p === "call" && <Phone aria-hidden />}
                    {p === "call" ? "Add a call or visit" : "Edit the form"}
                  </Button>
                ),
              )}
            </>
          )
        }
      >
        Who wants a quote, how long they have waited and what became of it. Only
        you see names and numbers.
      </PageHead>
      <Messages {...desk} retry={() => void load()} />
      {undo && (
        <p className={css.undo}>
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() =>
              void write(
                {
                  action: "move",
                  id: undo.id,
                  revision: undo.revision,
                  state: undo.state,
                  value: undo.state === "won" ? undo.value : null,
                },
                "Put back.",
              ).then((ok) => {
                if (ok) void load();
              })
            }
          >
            <Undo2 size={15} aria-hidden /> Undo for {undo.name}
          </button>
        </p>
      )}
      {!data && !desk.error && <Loading />}
      {data && panel === "call" && (
        <div className={css.setup}>
          <Call
            services={data.form.setup.services.filter(
              (s) => s !== "Something else",
            )}
            timezone={current!.timezone}
            busy={busy}
            mark={() => desk.mark(true)}
            close={() => {
              desk.clear();
              open("");
            }}
            send={(input, name) =>
              void write(input, name + " is under Answered.").then((ok) => {
                if (!ok) return;
                open("");
                if (tab === "answered") void load();
                else choose("answered");
              })
            }
          />
        </div>
      )}
      {data && panel !== "call" && (first || panel === "form") && (
        <div className={css.setup}>
          <Form
            key={data.form.revision}
            desk={desk as Resource<Desk> & { data: Desk }}
            path={path}
            close={() => open("")}
          />
        </div>
      )}
      {data && !first && (
        <div className="cols main-aside">
          <div className="stack">
            <div className="row between">
              <div
                className="segments"
                role="group"
                aria-label="Requests by state"
              >
                {states.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={tab === s}
                    disabled={busy}
                    onClick={() => {
                      desk.clear();
                      offer(undefined);
                      choose(s);
                    }}
                  >
                    {tabs[s]} <span>{data.counts[s]}</span>
                  </button>
                ))}
              </div>
              <label className={css.find}>
                <Search size={16} aria-hidden />
                <input
                  type="search"
                  aria-label="Search requests"
                  placeholder="Name, number or text"
                  maxLength={80}
                  value={typed}
                  onChange={(e) => type(e.target.value)}
                />
              </label>
            </div>
            {!ready ? (
              <Loading rows={2} />
            ) : !data.items.length ? (
              <Empty
                title={find ? "No match here" : nothing[tab][0]}
                icon={find ? Search : tab === "new" ? Check : Inbox}
              >
                <p>
                  {!find
                    ? nothing[tab][1]
                    : total + data.counts.spam
                      ? "The numbers above show the lists with a match."
                      : "No request has “" + find + "” in it."}
                </p>
              </Empty>
            ) : (
              <ul className={css.list}>
                {data.items.map((lead) => (
                  <Request
                    key={lead.id}
                    lead={lead}
                    path={path}
                    wid={wid}
                    now={now}
                    busy={busy}
                    write={write}
                  />
                ))}
              </ul>
            )}
            {ready && data.nextCursor && (
              <Button
                variant="outline"
                className="justify-self-start"
                disabled={busy}
                onClick={() => void more()}
              >
                Show more
              </Button>
            )}
          </div>
          <aside className="stack">
            <section className="card stack" aria-label="This month">
              <h2>What brings customers?</h2>
              <p>
                Requests, won jobs and their value for each month, by the way
                people found you.
              </p>
              <Link
                className="btn-link justify-self-start"
                prefetch={false}
                href={"/workspace/insights/" + wid + "/sources"}
              >
                Where customers came from
              </Link>
              {total > 0 && (
                <a
                  className="link justify-self-start text-sm"
                  href={path + "/export"}
                  download
                >
                  <Download
                    size={15}
                    className="mr-1.5 inline align-[-2px]"
                    aria-hidden
                  />
                  Download all requests (CSV)
                </a>
              )}
            </section>
            <section className="card stack" aria-label="Your answer time">
              <h2>Your answer time</h2>
              {data.typicalMinutes === null ? (
                <p>
                  Appears after your first answer. Call while people are still
                  looking.
                </p>
              ) : (
                <p>
                  <b className={css.time}>{minutes(data.typicalMinutes)}</b>
                  Half of the requests in the last 90 days were answered within
                  this time.
                </p>
              )}
            </section>
            <Share form={data.form} business={current?.name ?? ""} />
          </aside>
        </div>
      )}
    </main>
  );
}
function Request({
  lead,
  path,
  wid,
  now,
  busy,
  write,
}: {
  lead: Lead;
  path: string;
  wid: string;
  now: number;
  busy: boolean;
  write: Write;
}) {
  const when = useWhen();
  const [panel, open] = useState<"" | "won" | "customer">(""),
    [issue, tell] = useState("");
  const waited = now - Date.parse(lead.received);
  const change = { id: lead.id, revision: lead.revision };
  const move = (state: State, done: string, value: number | null = null) =>
    write({ action: "move", ...change, state, value }, done, lead);
  const greeting = encodeURIComponent(
    "Hi " +
      lead.name +
      ", thank you for your " +
      (lead.manual ? "call" : "request") +
      " about " +
      lead.service +
      ".",
  );
  const labels: Record<State, [string, string]> = {
    answered: [
      lead.state === "new" ? "Mark as answered" : "Back to answered",
      "Moved to Answered.",
    ],
    won: ["Won", "Moved to Won."],
    lost: ["Not won", "Moved to Not won."],
    spam: ["Spam", "Moved to Spam."],
    new: [
      lead.state === "spam" ? "Not spam" : "Back to waiting",
      "Moved to Waiting.",
    ],
  };
  return (
    <li className={"card " + css.request}>
      <div className="row between">
        <h2>
          {lead.service}
          {lead.area && <span>{lead.area}</span>}
        </h2>
        {lead.state === "new" ? (
          <Pill
            tone={
              waited < 3600000 ? "info" : waited < 86400000 ? "warn" : "bad"
            }
          >
            {waited < 60000 ? "Just now" : "Waiting " + ago(lead.received, now)}
          </Pill>
        ) : lead.value !== null ? (
          <Pill tone="good">{money(lead.value)}</Pill>
        ) : (
          <Pill>{stateNames[lead.state]}</Pill>
        )}
      </div>
      {lead.erased ? (
        <p>The name and contact details were erased.</p>
      ) : (
        <>
          <div className={css.body}>
            <div>
              <b>{lead.name}</b>
              {lead.message && <p className={css.message}>{lead.message}</p>}
            </div>
            {lead.photo && (
              <a
                href={path + "/" + lead.id + "/photo"}
                target="_blank"
                rel="noreferrer"
              >
                <img
                  src={path + "/" + lead.id + "/photo"}
                  alt={"Picture from " + lead.name}
                  loading="lazy"
                />
              </a>
            )}
          </div>
          <div className={css.reach}>
            {lead.phone && (
              <>
                <a
                  className="btn-link primary"
                  href={"tel:" + dial(lead.phone)}
                >
                  <Phone size={16} aria-hidden />
                  Call {lead.phone}
                </a>
                <a
                  className="btn-link"
                  href={"sms:" + dial(lead.phone) + "?&body=" + greeting}
                >
                  <MessageSquareText size={16} aria-hidden />
                  Text
                </a>
              </>
            )}
            {lead.email && (
              <a
                className={"btn-link" + (lead.phone ? "" : " primary")}
                href={
                  "mailto:" +
                  lead.email +
                  "?subject=" +
                  encodeURIComponent("Your request: " + lead.service) +
                  "&body=" +
                  greeting
                }
              >
                <Mail size={16} aria-hidden />
                {lead.phone ? "Email" : lead.email}
              </a>
            )}
          </div>
        </>
      )}
      <p className="meta">
        {[
          lead.manual
            ? "Call or visit on " + when(lead.received.slice(0, 10))
            : "Received " + when(lead.received),
          !lead.manual &&
            lead.answered &&
            "answered in " +
              minutes(
                Math.max(
                  0,
                  Math.round(
                    (Date.parse(lead.answered) - Date.parse(lead.received)) /
                      60000,
                  ),
                ),
              ),
          lead.heard && "found you through: " + sourceNames[lead.heard],
          lead.post && "came from “" + lead.post.title + "”",
          lead.news && "agreed to emails from you",
        ]
          .filter(Boolean)
          .join(", ")}
      </p>
      {panel === "won" ? (
        <form
          className={css.panel}
          onSubmit={onSubmit((f) => {
            const value = readNumber(text(f, "value"), true);
            if (value !== null && !(value > 0))
              return tell("Enter an amount such as 450 or 450.50.");
            void move(
              "won",
              value ? "Won for " + money(value) + "." : "Moved to Won.",
              value,
            ).then((ok) => ok && open(""));
          })}
        >
          <label>
            What is the job worth? (USD)
            <input
              name="value"
              inputMode="decimal"
              autoFocus
              autoComplete="off"
              placeholder="Optional"
              defaultValue={lead.value === null ? "" : lead.value / 100}
              aria-invalid={!!issue}
              aria-describedby={issue ? "value-" + lead.id : undefined}
            />
          </label>
          {issue && (
            <p role="alert" className={css.issue} id={"value-" + lead.id}>
              {issue}
            </p>
          )}
          <div className="row">
            <Button type="submit" disabled={busy}>
              Save as won
            </Button>
            <Button type="button" variant="outline" onClick={() => open("")}>
              Cancel
            </Button>
          </div>
        </form>
      ) : panel === "customer" ? (
        <form
          className={css.panel}
          onSubmit={onSubmit((f) => {
            void write(
              {
                action: "customer",
                ...change,
                segment: text(f, "segment") as "B2B" | "B2C",
              },
              lead.name + " is in Sales CRM.",
            ).then((ok) => ok && open(""));
          })}
        >
          <label>
            Who is the customer?
            <select name="segment" defaultValue="B2C">
              <option value="B2C">A private person</option>
              <option value="B2B">A business</option>
            </select>
          </label>
          <div className="row">
            <Button type="submit" disabled={busy}>
              Add to Sales CRM
            </Button>
            <Button type="button" variant="outline" onClick={() => open("")}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="row">
          {/* Nobody waits for an answer to a call that is over. */}
          {moves[lead.state]
            .filter((s) => !lead.manual || (s !== "new" && s !== "spam"))
            .map((s) => (
              <Button
                key={s}
                size="sm"
                variant={
                  lead.state === "new" && s === "answered"
                    ? "default"
                    : "outline"
                }
                disabled={busy}
                onClick={() => {
                  tell("");
                  if (s === "won") open("won");
                  else void move(s, labels[s][1]);
                }}
              >
                {s === "answered" && lead.state === "new" && (
                  <Check aria-hidden />
                )}
                {labels[s][0]}
              </Button>
            ))}
          {lead.state === "won" && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                tell("");
                open("won");
              }}
            >
              {lead.value === null ? "Add the job value" : "Change the value"}
            </Button>
          )}
          {lead.customer ? (
            <Link
              className="link"
              prefetch={false}
              href={"/workspace/insights/" + wid + "/sales"}
            >
              In Sales CRM
            </Link>
          ) : (
            !lead.erased &&
            ["answered", "won"].includes(lead.state) && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => open("customer")}
              >
                <UserPlus aria-hidden />
                Add to Sales CRM
              </Button>
            )
          )}
          {!lead.erased && (
            <button
              type="button"
              className={"link " + css.erase}
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    "Erase the name, contact details, message and picture of " +
                      lead.name +
                      "? This cannot be undone.",
                  )
                )
                  void write({ action: "erase", ...change }, "Details erased.");
              }}
            >
              Erase details
            </button>
          )}
        </div>
      )}
    </li>
  );
}
