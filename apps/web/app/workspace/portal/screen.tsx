"use client";
import { useCallback, useEffect, useState } from "react";
import { request } from "../../request";
import { Notices } from "../notices";
import { Button } from "../../../../../packages/ui/components/button";
import type {
  PortalData,
  PortalItem,
} from "../../../../../packages/contracts/agency";
import "../plan/styles.css";
import "../reviews/styles.css";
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
  comment: "Commented",
  resolve: "Resolved a comment",
  approve: "Approved",
  reject: "Rejected",
  revoke: "Withdrew approval",
  changes_requested: "Requested changes",
};
const say = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ");
function Changes({ item }: { item: PortalItem }) {
  const before = item.previous;
  if (!before) return null;
  const removed = before.text.filter((t) => t && !item.text.includes(t)),
    added = item.text.filter((t) => t && !before.text.includes(t));
  return (
    <div className="week">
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
export function PortalScreen({ wid }: { wid: string }) {
  const base = "/v1/workspaces/" + wid;
  const [data, setData] = useState<PortalData>(),
    [selected, select] = useState(""),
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
  async function send(path: string, body: object, done: string) {
    wait(true);
    notify("");
    inform("");
    try {
      await request(base + path, body);
      write("");
      reply("");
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
  const act = (action: string, done: string, extra: object = {}) =>
    item &&
    void send(
      "/reviews",
      { id: item.id, version: item.version, action, ...extra },
      done,
    );
  return (
    <main className="planner reviews">
      <a href="/workspace">Workspace</a>
      <p className="tag">
        {data?.name ?? (message ? "Unavailable" : "Loading")}
      </p>
      <h1>Client portal</h1>
      <p>Only items assigned to you appear here.</p>
      {message && (
        <p role="alert" className="notice">
          {message}
        </p>
      )}
      {info && <p role="status">{info}</p>}
      <fieldset disabled={busy}>
        <div className="layout">
          <div>
            <section className="box">
              <h2>{waiting.length} waiting for you</h2>
              {data && !items.length && <p>No items have been assigned yet.</p>}
              {clear.length > 1 && (
                <>
                  {clear.map((i) => (
                    <label key={i.id}>
                      <input
                        type="checkbox"
                        checked={checked.includes(i.id)}
                        onChange={(e) =>
                          check(
                            e.target.checked
                              ? [...checked, i.id]
                              : checked.filter((c) => c !== i.id),
                          )
                        }
                      />{" "}
                      Include {i.channel} {i.planned.replace("T", " ")}
                    </label>
                  ))}
                  <Button
                    disabled={!picked.length}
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
              {items.map((i) => (
                <button
                  key={i.id}
                  className="entry"
                  aria-pressed={i.id === item?.id}
                  onClick={() => {
                    select(i.id);
                    write("");
                    reply("");
                  }}
                >
                  {i.channel} / Version {i.revision} /{" "}
                  {labels[i.state] ?? say(i.state)}
                  <br />
                  {i.title}
                </button>
              ))}
            </section>
            <Notices wid={wid} link={"/workspace/portal/" + wid} />
          </div>
          {item && (
            <section className="box" aria-label="Item for review">
              <p className="tag">
                {labels[item.state] ?? say(item.state)} / Version{" "}
                {item.revision}
              </p>
              <h2>{item.title}</h2>
              <p>
                {item.channel} / {item.destination}
                {item.simulated &&
                  !item.destination.includes("(simulated)") &&
                  " (simulated)"}
                <br />
                Planned for {item.planned.replace("T", " ")} {item.timezone}
              </p>
              {item.schedule && (
                <p>
                  Delivery: {say(item.schedule.status)} for{" "}
                  {item.schedule.local.replace("T", " ")} {item.timezone}
                </p>
              )}
              {item.schedule?.status === "waiting_approval" && (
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
                    )
                  }
                >
                  Confirm new time
                </Button>
              )}
              <h3>Preview</h3>
              {item.html ? (
                <div
                  className="prose"
                  dangerouslySetInnerHTML={{ __html: item.html }}
                />
              ) : (
                <div className="prose">
                  <p style={{ whiteSpace: "pre-wrap" }}>{item.caption}</p>
                  <p>{item.link}</p>
                </div>
              )}
              {item.alt !== null && (
                <img
                  src={base + "/reviews/" + item.id + "/image"}
                  alt={item.alt}
                />
              )}
              <Changes item={item} />
              <h3>Comments</h3>
              {!item.comments.length && <p>No comments yet.</p>}
              {item.comments
                .filter((c) => !c.parent)
                .map((c) => (
                  <article className="week" key={c.id}>
                    <strong>{c.by}</strong>
                    <p>{c.text}</p>
                    {item.comments
                      .filter((r) => r.parent === c.id)
                      .map((r) => (
                        <p key={r.id}>
                          <strong>{r.by}</strong>: {r.text}
                        </p>
                      ))}
                    {item.state === "in_review" && c.open ? (
                      <div className="tools">
                        <Button variant="outline" onClick={() => reply(c.id)}>
                          Reply
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() =>
                            act("resolve", "Comment resolved.", {
                              parent: c.id,
                            })
                          }
                        >
                          Resolve
                        </Button>
                      </div>
                    ) : (
                      !c.open && <small>Resolved</small>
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
                    disabled={!note.trim()}
                    onClick={() =>
                      act("comment", "Comment added.", {
                        text: note,
                        ...(thread ? { parent: thread } : {}),
                      })
                    }
                  >
                    {thread ? "Send reply" : "Add comment"}
                  </Button>
                  {open && <p>Resolve every comment before approving.</p>}
                  <div className="tools">
                    <Button
                      disabled={open}
                      onClick={() => act("approve", "Approved.")}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() =>
                        act("changes_requested", "Changes requested.")
                      }
                    >
                      Request changes
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => act("reject", "Rejected.")}
                    >
                      Reject
                    </Button>
                  </div>
                </>
              )}
              {item.state === "approved" &&
                !["sending", "confirmed", "resolved"].includes(
                  item.schedule?.status ?? "",
                ) && (
                  <Button
                    variant="outline"
                    onClick={() => act("revoke", "Approval withdrawn.")}
                  >
                    Withdraw approval
                  </Button>
                )}
              <details>
                <summary>History</summary>
                {item.history.map((e, i) => (
                  <p key={i}>
                    {new Date(e.at).toLocaleString()} / {e.by} /{" "}
                    {events[e.action] ?? say(e.action)}
                  </p>
                ))}
              </details>
            </section>
          )}
        </div>
      </fieldset>
    </main>
  );
}
