"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CircleAlert, Star } from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  replyDrafts,
  replyHint,
  replyText,
  type GoogleCommand,
  type GoogleDesk,
  type GoogleReview,
} from "../../../../../packages/contracts/google-profile";
import { useWhen } from "../shell";
import { Empty, Loading, PageHead, Pill } from "../ui";
import {
  InWorkspace,
  Messages,
  onSubmit,
  useResource,
  type Resource,
} from "../resource";
import { Connect } from "./connect";
import css from "./reputation.module.css";
type Panel = Resource<GoogleDesk> & { data: GoogleDesk };
const open = (r: GoogleReview) => !r.reply || r.reply.state === "rejected";
export function GoogleScreen({ wid }: { wid: string }) {
  return (
    <InWorkspace wid={wid} title="Your Google profile">
      <Workspace wid={wid} />
    </InWorkspace>
  );
}
function Workspace({ wid }: { wid: string }) {
  const desk = useResource<GoogleDesk>("/v1/workspaces/" + wid + "/google");
  const { data } = desk;
  const panel = data && ({ ...desk, data } as Panel);
  const waits = data?.reviews.filter(open) ?? [],
    answered = data?.reviews.filter((r) => !open(r)) ?? [];
  return (
    <main className="page">
      <PageHead
        title="Your Google profile"
        over={
          <Link
            href={"/workspace/reputation/" + wid}
            className="link inline-flex items-center gap-1"
          >
            <ArrowLeft size={15} aria-hidden /> Google reviews
          </Link>
        }
        actions={data?.state === "ready" && data.demo && <Pill>Demo data</Pill>}
      >
        Read what customers wrote, answer them, and see what the profile still
        needs.
      </PageHead>
      <Messages {...desk} retry={() => void desk.load()} />
      {!data && !desk.error && <Loading />}
      {panel && panel.data.state !== "ready" && (
        <Connect desk={panel.data} wid={wid} reload={desk.load} />
      )}
      {panel?.data.state === "ready" && (
        <div className="cols main-aside">
          <div className="stack">
            {waits.length ? (
              <section className="card stack" aria-labelledby="waiting-title">
                <div>
                  <h2 id="waiting-title">
                    Waiting for an answer{" "}
                    <span className={css.count}>{waits.length}</span>
                  </h2>
                  {!panel.data.canReply && (
                    <p>
                      Answers are turned off on this server. Write them on
                      Google.
                    </p>
                  )}
                </div>
                <ul className="divided">
                  {waits.map((r) => (
                    <Review key={r.id} review={r} desk={panel} />
                  ))}
                </ul>
              </section>
            ) : (
              <Empty
                title={
                  panel.data.total
                    ? "Every recent review has an answer"
                    : "No review yet"
                }
                icon={Star}
              >
                <p>
                  {panel.data.total
                    ? "You get a notice when somebody writes a new one."
                    : "Ask your last customers. The first reviews matter most."}
                </p>
                <Link
                  className="btn-link"
                  prefetch={false}
                  href={"/workspace/reputation/" + wid}
                >
                  Ask customers
                </Link>
              </Empty>
            )}
            {!!answered.length && (
              <section className="card stack" aria-labelledby="answered-title">
                <h2 id="answered-title">Answered</h2>
                <ul className="divided">
                  {answered.map((r) => (
                    <Review key={r.id} review={r} desk={panel} />
                  ))}
                </ul>
              </section>
            )}
            {panel.data.total > panel.data.reviews.length && (
              <p className="hint">
                This page shows the {panel.data.reviews.length} newest of{" "}
                {panel.data.total} reviews.
              </p>
            )}
          </div>
          <aside className="stack">
            <section className="card stack" aria-labelledby="rating-title">
              <h2 id="rating-title">{panel.data.account}</h2>
              <p>
                <b className={css.big}>
                  {panel.data.average === null
                    ? "No rating"
                    : panel.data.average.toFixed(1)}
                </b>
                {panel.data.total === 1
                  ? "From 1 review"
                  : "From " + panel.data.total + " reviews"}
              </p>
              {panel.data.mapsLink && (
                <a
                  className="link"
                  href={panel.data.mapsLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  See it on Google Maps
                </a>
              )}
            </section>
            <Checks desk={panel.data} />
          </aside>
        </div>
      )}
    </main>
  );
}
function Checks({ desk }: { desk: GoogleDesk }) {
  const todo = desk.checks.filter((c) => !c.ok),
    fine = desk.checks.filter((c) => c.ok);
  return (
    <section className="card stack" aria-labelledby="check-title">
      <div>
        <h2 id="check-title">Profile check</h2>
        <p>
          {todo.length
            ? todo.length +
              (todo.length === 1 ? " thing" : " things") +
              " to improve, the most useful first."
            : "Nothing is missing."}
        </p>
      </div>
      {!!todo.length && (
        <ul className={css.checks}>
          {todo.map((c) => (
            <li key={c.id}>
              <CircleAlert size={17} aria-hidden />
              <div>
                <b>{c.title}</b>
                <p>{c.text}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!!fine.length && (
        <details>
          <summary>
            {fine.length} {fine.length === 1 ? "point is" : "points are"} fine
          </summary>
          <ul className={css.checks}>
            {fine.map((c) => (
              <li key={c.id} data-ok>
                <Check size={17} aria-hidden />
                <div>{c.title}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="hint">
        This is our own checklist, not a score from Google. You change the
        profile itself on Google.
      </p>
      {!desk.demo && (
        <a
          className="link"
          href="https://business.google.com/locations"
          target="_blank"
          rel="noreferrer"
        >
          Edit the profile on Google
        </a>
      )}
    </section>
  );
}
function Stars({ n }: { n: number }) {
  return (
    <span className={css.stars} role="img" aria-label={n + " of 5 stars"}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={17} aria-hidden data-on={i <= n || undefined} />
      ))}
    </span>
  );
}
const states = {
  pending: ["info", "Google is checking it"],
  rejected: ["bad", "Google refused this answer"],
  approved: ["good", "Visible"],
  unknown: ["plain", "Sent"],
} as const;
function Review({ review: r, desk }: { review: GoogleReview; desk: Panel }) {
  const when = useWhen();
  const [writing, write] = useState(false),
    [draft, type] = useState(r.reply?.text ?? "");
  const { canReply, demo } = desk.data,
    hint = replyHint(draft),
    fits = replyText.safeParse(draft).success;
  const send = (input: GoogleCommand, done: string) =>
    void desk.send(input, done).then((saved) => saved && write(false));
  const close = () => {
    if (draft === (r.reply?.text ?? "") || confirm("Discard this answer?")) {
      type(r.reply?.text ?? "");
      desk.mark(false);
      write(false);
    }
  };
  const who = r.author ?? "Anonymous";
  return (
    <li className="stack">
      <div className="row between">
        <div className="row">
          <Stars n={r.stars} />
          <b>{who}</b>
        </div>
        <span className="meta">{when(r.at)}</span>
      </div>
      {r.text ? (
        <p className={css.words}>{r.text}</p>
      ) : (
        <p className="meta">A rating without text.</p>
      )}
      {r.reply && !writing && (
        <div className={css.answer}>
          <div className="row between">
            <b>Your answer</b>
            <Pill tone={states[r.reply.state][0]}>
              {states[r.reply.state][1]}
            </Pill>
          </div>
          <p className={css.words}>{r.reply.text}</p>
        </div>
      )}
      {writing ? (
        <form
          className="stack"
          onSubmit={onSubmit(() =>
            send(
              { action: "reply", review: r.id, text: draft },
              demo
                ? "Saved as a demo answer. Nothing was sent to Google."
                : "Your answer is on its way. Google checks it before it appears.",
            ),
          )}
        >
          <div className={css.drafts} role="group" aria-label="Start with">
            {replyDrafts(r).map((text, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={draft === text}
                onClick={() => {
                  type(text);
                  desk.mark(true);
                }}
              >
                {text}
              </button>
            ))}
          </div>
          <label>
            {"Answer to " + who}
            <textarea
              rows={4}
              value={draft}
              maxLength={4000}
              onChange={(e) => {
                type(e.target.value);
                desk.mark(true);
              }}
              aria-describedby={"hint-" + r.id}
            />
          </label>
          <p id={"hint-" + r.id} className={hint ? css.issue : "hint"}>
            {hint ||
              "Everybody can read this. Change the text so it fits this customer."}
          </p>
          <div className="row">
            <Button type="submit" disabled={desk.busy || !fits}>
              {demo ? "Save demo answer" : "Send to Google"}
            </Button>
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        canReply && (
          <div className="row">
            <Button
              size="sm"
              variant={open(r) ? "default" : "outline"}
              aria-label={(r.reply ? "Change the answer to " : "Answer ") + who}
              onClick={() => write(true)}
            >
              {r.reply ? "Change" : "Answer"}
            </Button>
            {r.reply && (
              <button
                type="button"
                className="link"
                disabled={desk.busy}
                aria-label={"Remove the answer to " + who}
                onClick={() => {
                  if (confirm("Remove this answer?"))
                    send(
                      { action: "remove", review: r.id },
                      demo ? "Demo answer removed." : "The answer is removed.",
                    );
                }}
              >
                Remove
              </button>
            )}
          </div>
        )
      )}
    </li>
  );
}
