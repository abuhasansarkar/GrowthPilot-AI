"use client";
import { useState } from "react";
import { Mail, Users } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  audiences,
  kinds,
  setup as setupShape,
  ways,
  type Desk,
  type Kind,
  type Person,
  type Way,
} from "../../../../../packages/contracts/customer-mail";
import { useWhen } from "../shell";
import { Empty, Loading, PageHead, Pill } from "../ui";
import {
  InWorkspace,
  Messages,
  onSubmit,
  text,
  useResource,
  type Resource,
} from "../resource";
import { Editor, people, type Draft } from "./editor";
import css from "./customer-mail.module.css";
export type Panel = Resource<Desk> & { data: Desk };
export function CustomerMailScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Customer emails">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
function Workspace({ wid }: { wid: string }) {
  const desk = useResource<Desk>("/v1/workspaces/" + wid + "/customer-mail");
  const [editing, edit] = useState(false),
    [draft, write] = useState<Draft | null>(null);
  const { data, dirty } = desk;
  const panel = data && ({ ...desk, data } as Panel);
  const leave = (then: () => void) => {
    if (dirty && !confirm("Discard your unsaved changes?")) return;
    desk.mark(false);
    then();
  };
  const open = (next: Draft | null) => leave(() => write(next));
  return (
    <main className="page">
      <PageHead
        title="Customer emails"
        actions={
          data?.setup &&
          !draft && (
            <Button
              variant="outline"
              aria-expanded={editing}
              onClick={() => leave(() => edit(!editing))}
            >
              {editing ? "Close" : "Edit the sender"}
            </Button>
          )
        }
      >
        Write to people who were your customers and agreed to hear from you.
      </PageHead>
      <Messages {...desk} retry={() => void desk.load()} />
      {!data && !desk.error && <Loading />}
      {data && data.sending !== "live" && (
        <p className="banner">
          {data.sending === "local"
            ? "Test mode. Every email stays in the test inbox of this computer."
            : "Sending is turned off on this server. You can prepare emails and send a test to yourself."}
        </p>
      )}
      {panel && (!panel.data.setup || editing) && (
        <Sender
          key={panel.data.revision}
          desk={panel}
          close={() => edit(false)}
        />
      )}
      {panel?.data.setup &&
        (draft ? (
          <Editor
            key={draft.id}
            desk={panel}
            draft={draft}
            close={() => open(null)}
            finish={() => write(null)}
          />
        ) : (
          <div className="cols main-aside">
            <div className="stack">
              <Start desk={panel.data} open={open} />
              <Letters desk={panel} open={open} />
            </div>
            <aside className="stack">
              <List desk={panel} />
            </aside>
          </div>
        ))}
    </main>
  );
}
function Sender({ desk, close }: { desk: Panel; close: () => void }) {
  const { setup, business, revision } = desk.data;
  const [wrong, warn] = useState<string[]>([]);
  const problem = (field: string, message: string) =>
    wrong.includes(field) && (
      <p role="alert" id={"wrong-" + field} className={css.issue}>
        {message}
      </p>
    );
  const mark = (field: string) => ({
    "aria-invalid": wrong.includes(field),
    "aria-describedby": wrong.includes(field) ? "wrong-" + field : undefined,
  });
  return (
    <form
      className="card stack mb-5"
      noValidate
      // The note goes as soon as somebody works on the field.
      onChange={(e) => {
        const { name } = e.target as unknown as HTMLInputElement;
        warn((list) => list.filter((f) => f !== name));
        desk.mark(true);
      }}
      onSubmit={onSubmit((f) => {
        const input = setupShape.safeParse({
          name: text(f, "name"),
          reply: text(f, "reply"),
          address: text(f, "address"),
        });
        if (!input.success) {
          const list = [
            ...new Set(input.error.issues.map((i) => String(i.path[0]))),
          ];
          warn(list);
          document.querySelector<HTMLElement>(`[name="${list[0]}"]`)?.focus();
          return;
        }
        warn([]);
        void desk
          .send(
            { action: "setup", revision, setup: input.data },
            "The sender is saved.",
          )
          .then((saved) => saved && close());
      })}
    >
      <div>
        <h2>Who the emails come from</h2>
        <p>
          US law asks for a true sender and a postal address in every email of
          this kind. Both appear at the end, next to the stop link.
        </p>
      </div>
      <div className="cols halves">
        <div className="stack">
          <label>
            Name of the sender
            <input
              name="name"
              maxLength={60}
              defaultValue={setup?.name ?? business}
              {...mark("name")}
            />
          </label>
          {problem("name", "Write the name that your customers know.")}
          <label>
            Answers go to
            <input
              name="reply"
              type="email"
              maxLength={254}
              autoComplete="email"
              defaultValue={setup?.reply ?? ""}
              {...mark("reply")}
            />
          </label>
          {problem("reply", "Write an email address that you read.")}
        </div>
        <div className="stack">
          <label>
            Postal address
            <textarea
              name="address"
              rows={4}
              maxLength={200}
              placeholder={"Street and number, or a PO box\nCity, state, ZIP"}
              defaultValue={setup?.address ?? ""}
              {...mark("address")}
            />
          </label>
          {problem("address", "Write the full address, with city and ZIP.")}
        </div>
      </div>
      <Button type="submit" className="justify-self-start" disabled={desk.busy}>
        Save the sender
      </Button>
    </form>
  );
}
const about: Record<Kind, string> = {
  season: "One useful thought for this time of the year.",
  back: "For people you have not worked for in a long time.",
  recommend: "Ask them to pass your name on.",
  own: "Start with an empty page.",
};
function Start({ desk, open }: { desk: Desk; open: (draft: Draft) => void }) {
  return (
    <section className="card stack" aria-labelledby="start-title">
      <div>
        <h2 id="start-title">Write an email</h2>
        <p>Each one is a start. You change the text before it goes out.</p>
      </div>
      <div className={css.kinds}>
        {(Object.keys(kinds) as Kind[]).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() =>
              open({ id: crypto.randomUUID(), revision: 0, kind, saved: null })
            }
          >
            <b>{kinds[kind]}</b>
            <span>{about[kind]}</span>
          </button>
        ))}
      </div>
      {!desk.audiences.all.ready && !desk.audiences.all.resting && (
        <p className="hint">
          Nobody has agreed yet. Ask your customers, then mark them in the list.
        </p>
      )}
    </section>
  );
}
const tones = {
  draft: ["plain", "Draft"],
  sending: ["info", "Going out"],
  paused: ["warn", "Paused"],
  sent: ["good", "Sent"],
  cancelled: ["plain", "Stopped"],
} as const;
function Letters({
  desk,
  open,
}: {
  desk: Panel;
  open: (draft: Draft) => void;
}) {
  const when = useWhen();
  const { letters, hourly } = desk.data;
  if (!letters.length)
    return (
      <Empty title="No email yet" icon={Mail}>
        <p>Your drafts and the emails you sent appear here.</p>
      </Empty>
    );
  return (
    <section className="card stack" aria-labelledby="letters-title">
      <h2 id="letters-title">Your emails</h2>
      <ul className="divided">
        {letters.map((l) => {
          const act = { id: l.id, revision: l.revision };
          return (
            <li key={l.id} className="stack tight">
              <div className="row between">
                <b>{l.letter.subject.replaceAll("{name}", "…")}</b>
                <Pill tone={tones[l.state][0]}>{tones[l.state][1]}</Pill>
              </div>
              <p className="meta">
                {l.started
                  ? "Started " +
                    when(l.started) +
                    ". " +
                    people(l.sent) +
                    " got it" +
                    (l.waiting ? ", " + l.waiting + " to go" : "") +
                    (l.failed ? ", " + l.failed + " failed" : "") +
                    (l.skipped ? ", " + l.skipped + " left out" : "") +
                    "."
                  : "For: " + audiences[l.letter.audience]}
              </p>
              {l.state === "sending" && hourly && (
                <p className="meta">
                  At most {hourly} emails leave in an hour, so a long list takes
                  a while. You can close this page.
                </p>
              )}
              {l.issue && <p className={css.issue}>{l.issue}</p>}
              <div className="row">
                {l.state === "draft" && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={"Open " + l.letter.subject}
                      onClick={() =>
                        open({
                          ...act,
                          kind: l.letter.kind,
                          saved: l.letter,
                        })
                      }
                    >
                      Open
                    </Button>
                    <button
                      type="button"
                      className="link"
                      disabled={desk.busy}
                      aria-label={"Delete " + l.letter.subject}
                      onClick={() =>
                        confirm("Delete this draft?") &&
                        void desk.send(
                          { action: "delete", ...act },
                          "Draft deleted.",
                        )
                      }
                    >
                      Delete
                    </button>
                  </>
                )}
                {l.state === "paused" && (
                  <Button
                    size="sm"
                    disabled={desk.busy}
                    onClick={() =>
                      void desk.send(
                        { action: "resume", ...act },
                        "The email goes on.",
                      )
                    }
                  >
                    Continue
                  </Button>
                )}
                {(l.state === "sending" || l.state === "paused") && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={desk.busy}
                      onClick={() => void desk.load()}
                    >
                      Refresh
                    </Button>
                    <button
                      type="button"
                      className="link"
                      disabled={desk.busy}
                      onClick={() =>
                        confirm(
                          "Stop here? " +
                            people(l.waiting) +
                            " will not get this email.",
                        ) &&
                        void desk.send({ action: "cancel", ...act }, "Stopped.")
                      }
                    >
                      Stop here
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="hint">
        GrowthPilot does not watch who opens an email. Answers come to your own
        inbox.
      </p>
    </section>
  );
}
const shown = 8;
function List({ desk }: { desk: Panel }) {
  const [all, showAll] = useState(false),
    [find, search] = useState("");
  const list = desk.data.people,
    agreed = list.filter((p) => p.state === "agreed").length;
  const match = find.trim().toLowerCase();
  const found = list.filter(
    (p) =>
      !match || p.name.toLowerCase().includes(match) || p.email.includes(match),
  );
  const rows = all || match ? found : found.slice(0, shown);
  return (
    <section className="card stack" aria-labelledby="list-title">
      <div>
        <h2 id="list-title">Who agreed</h2>
        <p>
          <b className={css.big}>{agreed}</b>
          of {list.length} {list.length === 1 ? "customer" : "customers"} with
          an email address
        </p>
      </div>
      {!list.length ? (
        <p>
          <Users className="inline" size={16} aria-hidden /> Customers come from
          Sales CRM. Add a quote request there, and the person appears here.
        </p>
      ) : (
        <>
          <p className="hint">
            A purchase is not a yes. Mark a person only after they told you.
            Your quote form now asks by itself.
          </p>
          {list.length > shown && (
            <label>
              Find a customer
              <input
                type="search"
                value={find}
                onChange={(e) => search(e.target.value)}
              />
            </label>
          )}
          <ul className="divided">
            {rows.map((p) => (
              <Row key={p.customer} person={p} desk={desk} />
            ))}
          </ul>
          {!match && found.length > shown && (
            <button
              type="button"
              className="link justify-self-start"
              onClick={() => showAll(!all)}
            >
              {all ? "Show fewer" : "Show all " + found.length}
            </button>
          )}
        </>
      )}
    </section>
  );
}
function Row({ person: p, desk }: { person: Person; desk: Panel }) {
  const when = useWhen();
  const [asking, ask] = useState(false);
  return (
    <li className="stack tight">
      <div>
        <b>{p.name}</b>
        <span className={"meta " + css.address}>{p.email}</span>
      </div>
      {p.state === "agreed" ? (
        <div className="row">
          <span className="meta">
            Agreed on {when(p.agreed!.slice(0, 10))}.{" "}
            {p.how && ways[p.how] + "."}
          </span>
          <button
            type="button"
            className="link"
            disabled={desk.busy}
            aria-label={"Take off " + p.name}
            onClick={() =>
              void desk.send(
                { action: "withdraw", customer: p.customer },
                p.name + " is off the list.",
              )
            }
          >
            Take off
          </button>
        </div>
      ) : p.state === "none" ? (
        asking ? (
          <div className="stack tight">
            <p>How did {p.name} say yes?</p>
            <div className={css.ways}>
              {(["person", "phone", "email", "paper"] as Way[]).map((how) => (
                <button
                  key={how}
                  type="button"
                  disabled={desk.busy}
                  onClick={() =>
                    void desk.send(
                      { action: "agree", customer: p.customer, how },
                      p.name + " is on the list.",
                    )
                  }
                >
                  {ways[how]}
                </button>
              ))}
              <button type="button" className="link" onClick={() => ask(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="link justify-self-start"
            aria-label={p.name + " said yes"}
            onClick={() => ask(true)}
          >
            Said yes
          </button>
        )
      ) : (
        <p className="meta">
          {p.state === "stopped"
            ? "Stopped your emails"
            : "Does not want contact"}
        </p>
      )}
    </li>
  );
}
