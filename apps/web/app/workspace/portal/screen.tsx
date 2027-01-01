"use client";
import { channelName } from "../../../../../packages/contracts/website";
import { useCallback, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { request } from "../../request";
import { Notices } from "../notices";
import { Button } from "../../../../../packages/ui/components/button";
import type {
  PortalData,
  PortalItem,
} from "../../../../../packages/contracts/agency";
import {
  ChannelIcon,
  Empty,
  Loading,
  PageHead,
  Pill,
  progress,
  reveal,
  stateName,
  zone,
} from "../ui";
import { useWhen } from "../shell";
const labels: Record<string, string> = {
  in_review: "Waiting for you",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
  revoked: "Approval withdrawn",
  superseded: "Replaced by a newer version",
};
const events: Record<string, string> = {
  submitted: "Sent for review",
  handed_over: "Given to another reviewer",
  comment: "Commented",
  resolve: "Resolved a comment",
  approve: "Approved",
  reject: "Rejected",
  revoke: "Withdrew approval",
  changes_requested: "Requested changes",
};
// An approval that is already on its way shows the delivery instead.
const status = (i: PortalItem) =>
  progress({ ...i, delivery: i.delivery ? { status: i.delivery } : null });
function Changes({ item }: { item: PortalItem }) {
  const before = item.previous;
  if (!before) return null;
  const removed = before.text.filter((t) => t && !item.text.includes(t)),
    added = item.text.filter((t) => t && !before.text.includes(t));
  return (
    <div className="inset stack tight">
      <h3>Changes since version {before.revision}</h3>
      {before.title !== item.title && (
        <p>
          Title was <del>{before.title}</del>
        </p>
      )}
      {!removed.length && !added.length && <p>The text is unchanged.</p>}
      {removed.map((t, i) => (
        <p key={"r" + i}>
          Removed: <del>{t}</del>
        </p>
      ))}
      {added.map((t, i) => (
        <p key={"a" + i}>
          Added: <ins>{t}</ins>
        </p>
      ))}
    </div>
  );
}
export function PortalScreen({ wid, first }: { wid: string; first?: string }) {
  const when = useWhen();
  const base = "/v1/workspaces/" + wid;
  const [data, setData] = useState<PortalData>(),
    [selected, select] = useState(first ?? ""),
    [checked, check] = useState<string[]>([]),
    [note, write] = useState(""),
    [thread, reply] = useState(""),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const refresh = useCallback(async () => {
    setData(await request<PortalData>(base + "/portal"));
  }, [base]);
  useEffect(() => {
    refresh().catch((e) => notify(e.message));
  }, [refresh]);
  // Text that did not go out with this action stays in the box.
  async function send(path: string, body: object, done: string, sent = true) {
    wait(true);
    notify("");
    inform("");
    try {
      await request(base + path, body);
      if (sent) {
        write("");
        reply("");
      }
      check([]);
      inform(done);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      await refresh().catch((e) => notify(e.message));
      wait(false);
    }
  }
  const items = data?.items ?? [];
  const waiting = items.filter((i) => i.state === "in_review");
  const clear = waiting.filter((i) => !i.comments.some((c) => c.open));
  const item = items.find((i) => i.id === selected) ?? waiting[0] ?? items[0];
  const picked = clear.filter((i) => checked.includes(i.id));
  const open = item?.comments.some((c) => c.open);
  const act = (
    action: string,
    done: string,
    extra: object = {},
    sent?: boolean,
  ) =>
    item &&
    void send(
      "/reviews",
      { id: item.id, version: item.version, action, ...extra },
      done,
      sent,
    );
  const typed = !!note.trim();
  const words = typed
    ? { text: note, ...(thread ? { parent: thread } : {}) }
    : {};
  return (
    <main className="page">
      <PageHead title="Client portal">
        Only items assigned to you appear here. Read the preview, then approve
        it or ask for changes.
      </PageHead>
      {message && (
        <p role="alert" className="banner bad pinned">
          {message}
        </p>
      )}
      {info && (
        <p role="status" className="banner pinned">
          {info}
        </p>
      )}
      {!data ? (
        !message && <Loading rows={2} />
      ) : (
        <fieldset disabled={busy} className="cols aside-main portal">
          <div className="stack">
            <section className="card stack">
              <h2>{waiting.length} waiting for you</h2>
              {!items.length && <p>No items have been assigned yet.</p>}
              {clear.length > 1 && (
                <>
                  <p>Tick several items to approve them together.</p>
                  <Button
                    disabled={!picked.length || typed}
                    onClick={() =>
                      send(
                        "/reviews/batch",
                        {
                          items: picked.map((i) => ({
                            id: i.id,
                            version: i.version,
                          })),
                        },
                        picked.length + " approved.",
                      )
                    }
                  >
                    Approve {picked.length} included
                  </Button>
                </>
              )}
              {!!items.length && (
                <div className="-mx-2">
                  {items.map((i) => (
                    <div key={i.id} className="flex items-start">
                      {clear.length > 1 && (
                        <span className="w-7 shrink-0 pt-3.5 pl-1.5">
                          {clear.includes(i) && (
                            <input
                              type="checkbox"
                              aria-label={
                                "Include " +
                                channelName(i.channel) +
                                " " +
                                when(i.planned)
                              }
                              checked={checked.includes(i.id)}
                              onChange={(e) =>
                                check(
                                  e.target.checked
                                    ? [...checked, i.id]
                                    : checked.filter((c) => c !== i.id),
                                )
                              }
                            />
                          )}
                        </span>
                      )}
                      <button
                        className="item"
                        aria-pressed={i.id === item?.id}
                        onClick={() => {
                          select(i.id);
                          reveal();
                          write("");
                          reply("");
                        }}
                      >
                        <ChannelIcon name={i.channel} />
                        <span>
                          <b>{i.title}</b>{" "}
                          <small className="mb-1">
                            {channelName(i.channel)}, version {i.revision}
                          </small>{" "}
                          <Pill state={status(i)}>
                            {labels[status(i)] ?? stateName(status(i))}
                          </Pill>
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <Notices wid={wid} link={"/workspace/portal/" + wid} />
          </div>
          {!item ? (
            <Empty title="Nothing to review">
              <p>You will get a notice when the team sends you something.</p>
            </Empty>
          ) : (
            <section
              id="detail"
              className="card stack"
              aria-label="Item for review"
            >
              <div className="row between">
                <span className="flex items-center gap-2.5 text-sm font-semibold">
                  <ChannelIcon name={item.channel} />
                  {channelName(item.channel)}, version {item.revision}
                </span>
                <Pill state={status(item)}>
                  {labels[status(item)] ?? stateName(status(item))}
                </Pill>
              </div>
              <h2 className="text-xl!">{item.title}</h2>
              <dl className="facts">
                <div>
                  <dt>Goes to</dt>
                  <dd>
                    {item.destination}
                    {item.simulated &&
                      !item.destination.includes("(simulated)") &&
                      " (simulated)"}
                  </dd>
                </div>
                <div>
                  <dt>Planned for</dt>
                  <dd>
                    {when(item.planned)}{" "}
                    <span className="font-normal">{zone(item.timezone)}</span>
                  </dd>
                </div>
                {item.schedule && (
                  <div>
                    <dt>Delivery</dt>
                    <dd>
                      {stateName(item.schedule.status)},{" "}
                      {when(item.schedule.local)}
                    </dd>
                  </div>
                )}
              </dl>
              {item.schedule?.status === "waiting_approval" && (
                <div className="banner warn row between">
                  <span>The team chose a new time. Please confirm it.</span>
                  <Button
                    onClick={() =>
                      send(
                        "/calendar",
                        {
                          action: "confirm_time",
                          items: [
                            {
                              id: item.schedule!.id,
                              revision: item.schedule!.revision,
                            },
                          ],
                        },
                        "New time confirmed.",
                        false,
                      )
                    }
                  >
                    Confirm new time
                  </Button>
                </div>
              )}
              <Changes item={item} />
              {item.html ? (
                <>
                  {item.alt !== null && (
                    <img
                      className="shot max-w-xl"
                      src={base + "/reviews/" + item.id + "/image"}
                      alt={item.alt}
                    />
                  )}
                  <div
                    className="prose"
                    dangerouslySetInnerHTML={{ __html: item.html }}
                  />
                </>
              ) : (
                <div className="post max-w-xl">
                  <header>
                    <span className="avatar" aria-hidden>
                      {data.name.slice(0, 1)}
                    </span>
                    <div>
                      <b>{data.name}</b>
                      <small>Preview</small>
                    </div>
                  </header>
                  <p className="copy">{item.caption}</p>
                  {item.alt !== null && (
                    <img
                      className="block w-full"
                      src={base + "/reviews/" + item.id + "/image"}
                      alt={item.alt}
                    />
                  )}
                  <footer>{item.link}</footer>
                </div>
              )}
              <h3>Comments</h3>
              {!item.comments.length && <p>No comments yet.</p>}
              {item.comments
                .filter((c) => !c.parent)
                .map((c) => (
                  <article className="inset stack tight" key={c.id}>
                    <strong className="text-sm">{c.by}</strong>
                    <p>{c.text}</p>
                    {item.comments
                      .filter((r) => r.parent === c.id)
                      .map((r) => (
                        <p key={r.id} className="border-l-2 border-border pl-3">
                          <strong>{r.by}</strong>: {r.text}
                        </p>
                      ))}
                    {item.state === "in_review" && c.open ? (
                      <div className="row">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => reply(c.id)}
                        >
                          Reply
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (thread === c.id) reply("");
                            act(
                              "resolve",
                              "Comment resolved.",
                              { parent: c.id },
                              false,
                            );
                          }}
                        >
                          Resolve
                        </Button>
                      </div>
                    ) : (
                      !c.open && <Pill tone="good">Resolved</Pill>
                    )}
                  </article>
                ))}
              {item.state === "in_review" && (
                <>
                  <label>
                    {thread ? "Your reply" : "Your comment"}
                    <textarea
                      maxLength={1200}
                      value={note}
                      onChange={(e) => write(e.target.value)}
                    />
                  </label>
                  <Button
                    variant="outline"
                    className="justify-self-start"
                    disabled={!typed}
                    onClick={() => act("comment", "Comment added.", words)}
                  >
                    {thread ? "Send reply" : "Add comment"}
                  </Button>
                </>
              )}
              {item.state === "approved" &&
                !["sending", "confirmed", "resolved"].includes(
                  item.schedule?.status ?? "",
                ) &&
                !["sending", "published"].includes(item.delivery ?? "") && (
                  <Button
                    variant="outline"
                    className="justify-self-start"
                    onClick={() => act("revoke", "Approval withdrawn.")}
                  >
                    Withdraw approval
                  </Button>
                )}
              <details className="more">
                <summary>History</summary>
                <div className="divided">
                  {item.history.map((e, i) => (
                    <p key={i}>
                      <strong>{events[e.action] ?? stateName(e.action)}</strong>{" "}
                      by {e.by}, {when(e.at)}
                    </p>
                  ))}
                </div>
              </details>
              {item.state === "in_review" && (
                <div className="action-bar">
                  <Button
                    disabled={open || typed}
                    onClick={() => act("approve", "Approved.")}
                  >
                    <Check aria-hidden />
                    Approve
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      act("changes_requested", "Changes requested.", words)
                    }
                  >
                    Request changes
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => act("reject", "Rejected.", words)}
                  >
                    Reject
                  </Button>
                  {(open || typed) && (
                    <span className="hint self-center">
                      {typed
                        ? "Your comment goes with your request or your rejection. To approve, clear it first."
                        : "Resolve every comment before approving."}
                    </span>
                  )}
                </div>
              )}
            </section>
          )}
        </fieldset>
      )}
    </main>
  );
}
