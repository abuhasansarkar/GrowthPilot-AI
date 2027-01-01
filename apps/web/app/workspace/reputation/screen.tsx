"use client";
import { useState } from "react";
import Link from "next/link";
import {
  Copy,
  Mail,
  MessageSquareText,
  Printer,
  Star,
  Undo2,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "../../../../../packages/ui/components/button";
import { dial } from "../../../../../packages/contracts/leads";
import type { GoogleDesk } from "../../../../../packages/contracts/google-profile";
import {
  againstRules,
  days,
  fill,
  message as messageShape,
  remindable,
  remindAfter,
  reminderStart,
  reviewLink,
  type Command,
  type Desk,
  type Person,
} from "../../../../../packages/contracts/reputation";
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
import css from "./reputation.module.css";
type Panel = Resource<Desk> & { data: Desk };
const first = (name: string) => name.split(" ")[0] ?? name;
export function ReputationScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Google reviews">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
function Workspace({ wid }: { wid: string }) {
  const desk = useResource<Desk>("/v1/workspaces/" + wid + "/reputation");
  // Google may be slow or not connected. Asking customers works without it.
  const { data: google } = useResource<GoogleDesk>(
    "/v1/workspaces/" + wid + "/google",
  );
  const [editing, edit] = useState(false),
    [now] = useState(() => Date.now());
  const { data, dirty } = desk;
  const panel = data && ({ ...desk, data } as Panel);
  const ready = data?.people.filter((p) => !p.ask) ?? [],
    again = data?.people.filter((p) => remindable(p, now)) ?? [],
    rest = data?.people.filter((p) => p.ask && !remindable(p, now)) ?? [];
  const list = (people: Person[], title: string, note: string) =>
    !!people.length &&
    panel && (
      <section className="card stack" aria-label={title}>
        <div>
          <h2>
            {title} <span className={css.count}>{people.length}</span>
          </h2>
          <p>{note}</p>
        </div>
        <ul className="divided">
          {people.map((p) => (
            <Row
              key={p.request ?? p.customer}
              person={p}
              desk={panel}
              now={now}
            />
          ))}
        </ul>
      </section>
    );
  return (
    <>
      <main className="page print:hidden">
        <PageHead
          title="Google reviews"
          actions={
            data?.setup.link && (
              <Button
                variant="outline"
                aria-expanded={editing}
                onClick={() => {
                  if (!dirty || confirm("Discard your unsaved changes?")) {
                    desk.mark(false);
                    edit(!editing);
                  }
                }}
              >
                {editing ? "Close" : "Edit link and message"}
              </Button>
            )
          }
        >
          Ask each customer after the job. You send every message from your own
          phone or email, so it comes from somebody they know.
        </PageHead>
        <Messages {...desk} retry={() => void desk.load()} />
        {!data && !desk.error && <Loading />}
        {panel && (!panel.data.setup.link || editing) && (
          <Setup
            key={panel.data.setup.revision}
            desk={panel}
            own={google?.reviewLink ?? null}
            close={() => edit(false)}
          />
        )}
        {panel?.data.setup.link && (
          <div className="cols main-aside">
            <div className="stack">
              {list(
                again,
                "Remind once",
                "You asked a week ago or longer. After this reminder nobody is asked again.",
              )}
              {list(
                ready,
                "Ready to ask",
                "Everybody with a job you won in the last six months. Ask when the work is finished.",
              )}
              {!ready.length && !again.length && (
                <Empty title="Nobody to ask right now" icon={Star}>
                  <p>
                    People appear here when you mark a quote request or a sale
                    as won and there is a phone number or an email address.
                  </p>
                </Empty>
              )}
              {list(
                rest,
                "Already asked",
                "Google keeps one review for each person, so nobody is asked about a second job.",
              )}
            </div>
            <aside className="stack">
              {google && google.state !== "off" && (
                <Profile google={google} wid={wid} />
              )}
              <section className="card stack" aria-label="Review card">
                <h2>A card for the customer</h2>
                <div className={css.sample}>
                  <QRCodeSVG
                    value={panel.data.setup.link}
                    size={96}
                    marginSize={2}
                    level="M"
                    title={"Google review link of " + panel.data.business}
                  />
                  <p>
                    Leave it after the job or put it in with the invoice. The
                    code opens your review page.
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="justify-self-start"
                  onClick={() => print()}
                >
                  <Printer aria-hidden />
                  Print the card
                </Button>
              </section>
              <section className="card stack" aria-label="Asked lately">
                <h2>Asked in the last 90 days</h2>
                <p>
                  <b className={css.big}>{panel.data.asked}</b>
                  Counted from the people you marked as asked.
                </p>
              </section>
              <section className="card stack" aria-label="Rules of Google">
                <h2>What Google removes reviews for</h2>
                <ul className={css.rules}>
                  <li>Offering a discount, a gift or money for a review.</li>
                  <li>Asking only the customers who were happy.</li>
                  <li>
                    Asking for five stars or telling people what to write.
                  </li>
                  <li>
                    Pressing somebody to write while you stand next to them.
                  </li>
                </ul>
                <a
                  className="link"
                  href="https://support.google.com/contributionpolicy/answer/7400114"
                  target="_blank"
                  rel="noreferrer"
                >
                  Read the policy
                </a>
              </section>
            </aside>
          </div>
        )}
      </main>
      {data?.setup.link && (
        <div className={css.card} aria-hidden>
          <p>Thank you for choosing</p>
          <b>{data.business}</b>
          <QRCodeSVG
            value={data.setup.link}
            size={300}
            marginSize={2}
            level="M"
          />
          <strong>How was our work?</strong>
          <p>
            Point the camera of your phone at the code and tell others on
            Google.
          </p>
        </div>
      )}
    </>
  );
}
function Profile({ google, wid }: { google: GoogleDesk; wid: string }) {
  const waits = google.reviews.filter(
    (r) => !r.reply || r.reply.state === "rejected",
  ).length;
  return (
    <section className="card stack" aria-label="Your Google profile">
      <h2>
        Your Google profile{" "}
        {google.state === "ready" && google.demo && <Pill>Demo data</Pill>}
      </h2>
      <p>
        {google.state === "connect"
          ? "Connect it to read and answer your reviews here."
          : google.state === "issue"
            ? google.issue
            : (google.average === null
                ? "No rating yet. "
                : google.average.toFixed(1) +
                  " stars from " +
                  google.total +
                  (google.total === 1 ? " review. " : " reviews. ")) +
              (waits
                ? waits +
                  (waits === 1 ? " review waits" : " reviews wait") +
                  " for an answer."
                : google.total
                  ? "Every recent one has an answer."
                  : "")}
      </p>
      <Link
        className={"btn-link justify-self-start" + (waits ? " primary" : "")}
        prefetch={false}
        href={"/workspace/reputation/" + wid + "/google"}
      >
        {google.state === "connect" ? "Connect" : "Read and answer"}
      </Link>
    </section>
  );
}
function Setup({
  desk,
  own,
  close,
}: {
  desk: Panel;
  // The link that Google names for the connected profile.
  own: string | null;
  close: () => void;
}) {
  const { setup, business } = desk.data;
  const [draft, write] = useState(setup.message),
    [link, paste] = useState(setup.link ?? ""),
    [tried, attempt] = useState(false);
  const wrongLink = tried && !reviewLink.safeParse(link).success,
    rule = againstRules(draft);
  const wrongText =
    rule ||
    (tried && !messageShape.safeParse(draft).success
      ? "Write up to 500 characters and keep {link} in the text once."
      : "");
  return (
    <form
      className="card stack mb-5"
      noValidate
      onChange={() => desk.mark(true)}
      onSubmit={onSubmit((f) => {
        attempt(true);
        const input = {
          action: "setup" as const,
          revision: setup.revision,
          link: text(f, "link"),
          message: text(f, "message"),
        };
        const bad = !reviewLink.safeParse(input.link).success
          ? "link"
          : !messageShape.safeParse(input.message).success
            ? "message"
            : "";
        if (bad) {
          document.querySelector<HTMLElement>(`[name="${bad}"]`)?.focus();
          return;
        }
        void desk
          .send(input, "Saved. Ask your first customer below.")
          .then((saved) => saved && close());
      })}
    >
      <div>
        <h2>Your review link and message</h2>
        <p>
          On a computer, open your Business Profile on Google and choose Read
          reviews, then Get more reviews. Copy the link that appears.
        </p>
      </div>
      <div className="cols halves">
        <div className="stack">
          <label>
            Google review link
            <input
              name="link"
              type="url"
              inputMode="url"
              maxLength={500}
              placeholder="https://g.page/r/…/review"
              value={link}
              onChange={(e) => paste(e.target.value)}
              aria-invalid={wrongLink}
              aria-describedby={wrongLink ? "link-problem" : undefined}
            />
          </label>
          {wrongLink && (
            <p role="alert" id="link-problem" className={css.issue}>
              Paste the link from Google. It starts with https://g.page,
              https://search.google.com or https://maps.app.goo.gl.
            </p>
          )}
          {own && own !== link && reviewLink.safeParse(own).success && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() => {
                paste(own);
                desk.mark(true);
              }}
            >
              Use the link of my connected profile
            </Button>
          )}
          <label>
            Message
            <textarea
              name="message"
              rows={5}
              maxLength={500}
              value={draft}
              onChange={(e) => write(e.target.value)}
              aria-invalid={!!wrongText}
              aria-describedby={wrongText ? "message-problem" : "message-hint"}
            />
          </label>
          {wrongText ? (
            <p role="alert" id="message-problem" className={css.issue}>
              {wrongText}
            </p>
          ) : (
            <p id="message-hint" className="hint">
              {"{name}"}, {"{business}"} and {"{link}"} are filled in for each
              customer.
            </p>
          )}
        </div>
        <div className="stack">
          <h3>What a customer reads</h3>
          <p className={css.bubble}>
            {fill(draft, {
              name: "Dana Reed",
              business,
              link: reviewLink.safeParse(link).success
                ? link.trim()
                : "https://g.page/r/…/review",
            })}
          </p>
        </div>
      </div>
      <Button
        type="submit"
        className="justify-self-start"
        disabled={desk.busy || !!rule}
      >
        Save link and message
      </Button>
    </form>
  );
}
function Row({
  person: p,
  desk,
  now,
}: {
  person: Person;
  desk: Panel;
  now: number;
}) {
  const when = useWhen();
  const [opened, open] = useState(false),
    [copied, tell] = useState("");
  const { setup, business } = desk.data,
    again = remindable(p, now);
  const body =
    (again ? reminderStart : "") +
    fill(setup.message, { name: p.name, business, link: setup.link ?? "" });
  const send = (input: Command, done: string) =>
    void desk.send(input, done).then(() => open(false));
  const act = { id: p.ask?.id ?? "", revision: p.ask?.revision ?? 1 };
  return (
    <li className={css.row}>
      <div>
        <b>{p.name}</b>
        <span className="meta">
          {p.job}, {when(p.finished.slice(0, 10))}
        </span>
        {p.ask && (
          <span className="meta">
            {p.ask.state === "refused"
              ? "Does not want messages"
              : p.ask.reminded
                ? "Asked and reminded on " + when(p.ask.reminded)
                : "Asked on " + when(p.ask.asked)}
          </span>
        )}
      </div>
      {opened ? (
        <div className={css.sent}>
          <p>Did your message to {first(p.name)} go out?</p>
          <div className="row">
            <Button
              size="sm"
              disabled={desk.busy}
              onClick={() =>
                send(
                  again
                    ? { action: "remind", ...act }
                    : {
                        action: "ask",
                        request: p.request,
                        customer: p.customer,
                        refused: false,
                      },
                  again
                    ? "Reminder saved for " + p.name + "."
                    : "Saved. You can remind " + first(p.name) + " in a week.",
                )
              }
            >
              Yes, it is sent
            </Button>
            <Button size="sm" variant="outline" onClick={() => open(false)}>
              Not yet
            </Button>
          </div>
        </div>
      ) : !p.ask || again ? (
        <div className="row">
          {p.phone && (
            <a
              className="btn-link primary"
              href={
                "sms:" + dial(p.phone) + "?&body=" + encodeURIComponent(body)
              }
              onClick={() => open(true)}
            >
              <MessageSquareText size={16} aria-hidden />
              Text
            </a>
          )}
          {p.email && (
            <a
              className={"btn-link" + (p.phone ? "" : " primary")}
              href={
                "mailto:" +
                p.email +
                "?subject=" +
                encodeURIComponent("Your experience with " + business) +
                "&body=" +
                encodeURIComponent(body)
              }
              onClick={() => open(true)}
            >
              <Mail size={16} aria-hidden />
              Email
            </a>
          )}
          <Button
            variant="outline"
            onClick={() =>
              void navigator.clipboard.writeText(body).then(
                () => {
                  tell("Message copied.");
                  open(true);
                },
                () => desk.fail("The browser did not allow copying."),
              )
            }
          >
            <Copy aria-hidden />
            Copy message
          </Button>
          {!p.ask && (
            <button
              type="button"
              className="link"
              disabled={desk.busy}
              onClick={() =>
                send(
                  {
                    action: "ask",
                    request: p.request,
                    customer: p.customer,
                    refused: true,
                  },
                  p.name + " is not asked.",
                )
              }
            >
              Does not want messages
            </button>
          )}
        </div>
      ) : (
        <div className="row">
          <Pill tone={p.ask.state === "refused" ? "plain" : "good"}>
            {p.ask.state === "refused"
              ? "Not asked"
              : p.ask.state === "reminded"
                ? "Reminded"
                : now - Date.parse(p.ask.asked) < remindAfter
                  ? "Reminder possible " +
                    when(
                      new Date(Date.parse(p.ask.asked) + 7 * days)
                        .toISOString()
                        .slice(0, 10),
                    )
                  : "Asked"}
          </Pill>
          <button
            type="button"
            className="link"
            disabled={desk.busy}
            aria-label={"Undo for " + p.name}
            onClick={() => send({ action: "undo", ...act }, "Taken back.")}
          >
            <Undo2 className="inline" size={14} aria-hidden /> Undo
          </button>
        </div>
      )}
      <span role="status" className="sr-only">
        {copied}
      </span>
    </li>
  );
}
