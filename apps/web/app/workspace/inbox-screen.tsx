"use client";
import { AssignedTasks } from "./automation/assigned-tasks";
import { useCallback, useEffect, useState, useRef } from "react";
import {
  Inbox,
  SlidersHorizontal,
  Plus,
  RefreshCw,
  MessageSquareText,
  ShieldAlert,
  Check,
  ArrowLeft,
  Bookmark,
  Mail,
  Camera,
  MessagesSquare,
  FilePenLine,
} from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import {
  channels,
  type Desk,
  type InboxAction,
  type Conversation,
} from "../../../../packages/contracts/inbox";
import { request } from "../request";
import { Loading, PageHead } from "./ui";
import { useGuard, useWhen } from "./shell";

const samples = [
  {
    channel: "instagram",
    sender: "Mina K.",
    body: "Hi! Could I get a price estimate for next week?",
  },
  {
    channel: "facebook",
    sender: "Daniel R.",
    body: "My order was damaged. Can I get a refund?",
  },
  {
    channel: "email",
    sender: "Sara M.",
    body: "Thanks for the great service!",
  },
] as const;
const stateNames: Record<string, string> = {
  open: "Open",
  review: "Needs review",
  resolved: "Resolved",
};
const labels: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  email: "Email",
};
function Channel({ name }: { name: string }) {
  const Icon =
    name === "instagram" ? Camera : name === "facebook" ? MessagesSquare : Mail;
  return (
    <span className="ib-channel">
      <Icon size={15} aria-hidden />
      {labels[name]}
    </span>
  );
}
export function InboxScreen({ wid }: { wid: string }) {
  const path = "/v1/workspaces/" + wid + "/inbox",
    when = useWhen();
  const [data, set] = useState<Desk>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [note, tell] = useState("");
  const [picked, select] = useState(""),
    [draft, edit] = useState(""),
    [filter, choose] = useState("all"),
    [search, find] = useState(""),
    [channel, source] = useState(""),
    [assignment, assign] = useState(""),
    [tone, mood] = useState("");
  const [panel, show] = useState<"sample" | "settings" | "">(""),
    [mobile, focus] = useState(false);
  const [sample, pickSample] = useState(0),
    [body, write] = useState<string>(samples[0].body),
    [follow, followUp] = useState(false);
  const [title, label] = useState(""),
    [template, type] = useState("");
  const selected = data?.threads.find((t) => t.id === picked);
  const dirty = !!selected && draft !== selected.draft;
  const panelDirty =
    !!title ||
    !!template ||
    (panel === "sample" && body !== samples[sample]!.body);
  useGuard(dirty || panelDirty, "Discard unsaved inbox changes?");
  const editor = useRef<HTMLTextAreaElement>(null);
  const historyBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = historyBox.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [picked, selected?.messages.at(-1)?.id, mobile]);
  const load = useCallback(
    async (id: string, signal?: AbortSignal) => {
      const next = await request<Desk>(path, undefined, undefined, signal);
      if (signal?.aborted) return;
      const active = next.threads.find((t) => t.id === id) ?? next.threads[0];
      set(next);
      select(active?.id ?? "");
      edit(active?.draft ?? "");
      fail("");
    },
    [path],
  );
  useEffect(() => {
    const c = new AbortController();
    void load("", c.signal).catch((e) => {
      if (!c.signal.aborted) fail(e.message);
    });
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (!data || dirty || busy || panel) return;
    const c = new AbortController();
    const timer = setInterval(() => {
      if (!document.hidden)
        void load(picked, c.signal).catch((e) => {
          if (!c.signal.aborted) fail(e.message);
        });
    }, 15000);
    return () => {
      clearInterval(timer);
      c.abort();
    };
  }, [!!data, dirty, busy, panel, picked, load]);
  const clear = () => {
    choose("all");
    source("");
    assign("");
    find("");
    mood("");
  };
  const leave = () =>
    !(dirty || panelDirty) || confirm("Discard unsaved inbox changes?");
  function open(t: Conversation) {
    if (busy || !leave()) return;
    select(t.id);
    edit(t.draft);
    focus(true);
    tell("");
    fail("");
    show("");
    followUp(false);
    label("");
    type("");
  }
  async function run(input?: InboxAction, message = "Inbox refreshed.") {
    if (busy) return;
    if (!input && !leave()) return;
    wait(true);
    fail("");
    tell("");
    try {
      const result = input
        ? await request<{ id: string }>(path, input)
        : undefined;
      const received = input?.action === "receive";
      await load(received ? result!.id : picked);
      if (received) {
        clear();
        show("");
        focus(true);
        followUp(false);
        write(samples[sample]!.body);
      }
      if (!input || input.action === "settings") {
        label("");
        type("");
        if (!input) show("");
      }
      tell(message);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const owner = data?.owner;
  const threads = data?.threads ?? [];
  const rows = threads.filter(
    (t) =>
      (filter === "all" || t.state === filter) &&
      (!channel || t.channel === channel) &&
      (!tone || t.tone === tone) &&
      (!assignment ||
        (assignment === "mine" ? t.assigned === data?.me : !t.assigned)) &&
      [t.sender, t.topic, ...t.messages.map((m) => m.body)]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  const row = rows.find((t) => t.id === picked);
  const canManage = !busy && !dirty;
  const config = data?.config;
  const key = row ? { id: row.id, revision: row.revision } : null;
  const ownerName = (id: string | null) =>
    data?.seats.find((s) => s.id === id)?.name ?? "Unassigned";
  const toggle = (name: "sample" | "settings") => {
    if (!leave()) return;
    show(panel === name ? "" : name);
    edit(selected?.draft ?? "");
    label("");
    type("");
    write(samples[sample]!.body);
    followUp(false);
    tell("");
  };
  function insert(value: string) {
    if (dirty && draft.trim() && !confirm("Replace the current draft?")) return;
    edit(value);
    editor.current?.focus();
  }
  return (
    <main className="page ib-page">
      <PageHead
        title="Inbox"
        actions={
          <>
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => void run()}
            >
              <RefreshCw size={16} aria-hidden />
              Refresh
            </Button>
            {owner && (
              <>
                <Button
                  disabled={busy}
                  variant="outline"
                  aria-expanded={panel === "settings"}
                  onClick={() => toggle("settings")}
                >
                  <SlidersHorizontal size={16} aria-hidden />
                  Rules & replies
                </Button>
                <Button
                  disabled={busy}
                  aria-expanded={panel === "sample"}
                  onClick={() => toggle("sample")}
                >
                  <Plus size={16} aria-hidden />
                  Test message
                </Button>
              </>
            )}
          </>
        }
      >
        {owner
          ? "Review conversations, assign a teammate and prepare replies."
          : "Draft replies for your assigned conversations."}{" "}
        Local demo only. Nothing is sent.
      </PageHead>
      {data && <AssignedTasks key={wid} wid={wid} />}
      {error && (
        <div className="banner bad" role="alert">
          {error}{" "}
          <button className="link" onClick={() => void run()}>
            Reload inbox
          </button>
        </div>
      )}
      {note && (
        <div className="banner" role="status">
          {note}
        </div>
      )}
      {!data || !config ? (
        !error && <Loading />
      ) : (
        <div className="stack">
          {owner && panel === "sample" && (
            <form
              className="card stack ib-box"
              onSubmit={(e) => {
                e.preventDefault();
                const s = samples[sample]!;
                void run(
                  {
                    action: "receive",
                    event: crypto.randomUUID(),
                    conversation:
                      follow && selected
                        ? selected.conversation
                        : crypto.randomUUID(),
                    channel:
                      follow && selected
                        ? channels.find((c) => c === selected.channel)!
                        : s.channel,
                    sender: follow && selected ? selected.sender : s.sender,
                    body,
                  },
                  "Demo message received.",
                );
              }}
            >
              <div className="row between">
                <h2>Simulate an incoming message</h2>
                <button
                  type="button"
                  className="link"
                  onClick={() => toggle("sample")}
                >
                  Close
                </button>
              </div>
              {selected && (
                <label className="ib-check">
                  <input
                    type="checkbox"
                    checked={follow}
                    onChange={(e) => {
                      followUp(e.target.checked);
                      write(e.target.checked ? "" : samples[sample]!.body);
                    }}
                  />
                  Add to {selected.sender}’s conversation
                </label>
              )}
              {!follow && (
                <label>
                  Sample conversation
                  <select
                    value={sample}
                    onChange={(e) => {
                      const i = Number(e.target.value);
                      pickSample(i);
                      write(samples[i]!.body);
                    }}
                  >
                    {samples.map((s, i) => (
                      <option key={s.channel} value={i}>
                        {labels[s.channel]} · {s.sender}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Incoming message
                <textarea
                  required
                  rows={3}
                  maxLength={1500}
                  value={body}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <div className="row between">
                <small>Use fictional details only.</small>
                <Button disabled={busy || !body.trim()} type="submit">
                  Add message
                </Button>
              </div>
            </form>
          )}
          {owner && panel === "settings" && (
            <section className="card stack ib-box">
              <div className="row between">
                <h2>Inbox rules</h2>
                <button className="link" onClick={() => toggle("settings")}>
                  Close
                </button>
              </div>
              <label>
                Assign new conversations to
                <select
                  value={config.autoAssign ?? ""}
                  disabled={busy || panelDirty}
                  onChange={(e) =>
                    void run(
                      {
                        ...config,
                        action: "settings",
                        autoAssign: e.target.value || null,
                      },
                      "Assignment rule saved.",
                    )
                  }
                >
                  <option value="">Unassigned</option>
                  {data.seats.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ib-check">
                <input
                  type="checkbox"
                  checked={config.suggestions}
                  disabled={busy || panelDirty}
                  onChange={(e) =>
                    void run(
                      {
                        ...config,
                        action: "settings",
                        suggestions: e.target.checked,
                      },
                      "Suggestion rule saved.",
                    )
                  }
                />
                Show template suggestions
              </label>
              <small>
                Flagged messages go to the owner for review. Rules never send
                replies.
              </small>
              <h3>Saved replies</h3>
              {config.replies.map((r, i) => (
                <div className="row between ib-saved" key={r.label}>
                  <strong>{r.label}</strong>
                  <button
                    className="link"
                    disabled={busy || panelDirty}
                    onClick={() => {
                      if (confirm("Remove this saved reply?"))
                        void run(
                          {
                            ...config,
                            action: "settings",
                            replies: config.replies.filter((_, j) => i !== j),
                          },
                          "Reply removed.",
                        );
                    }}
                  >
                    Remove
                  </button>
                  <p>{r.body}</p>
                </div>
              ))}
              {config.replies.length < 20 && (
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (
                      config.replies.some(
                        (r) =>
                          r.label.toLowerCase() === title.trim().toLowerCase(),
                      )
                    ) {
                      fail("Use a different reply name.");
                      return;
                    }
                    void run(
                      {
                        ...config,
                        action: "settings",
                        replies: [
                          ...config.replies,
                          { label: title, body: template },
                        ],
                      },
                      "Saved reply added.",
                    );
                  }}
                >
                  <label>
                    Reply name
                    <input
                      required
                      maxLength={55}
                      value={title}
                      onChange={(e) => label(e.target.value)}
                    />
                  </label>
                  <label>
                    Reply text
                    <textarea
                      required
                      rows={2}
                      maxLength={1500}
                      value={template}
                      onChange={(e) => type(e.target.value)}
                    />
                  </label>
                  <div className="row">
                    <Button
                      disabled={busy || !title.trim() || !template.trim()}
                      type="submit"
                    >
                      <Bookmark size={16} aria-hidden />
                      Add saved reply
                    </Button>
                  </div>
                </form>
              )}
            </section>
          )}
          <div className={"ib-desk " + (mobile && row ? "ib-detail" : "")}>
            <section className="card ib-list stack" aria-label="Conversations">
              <div className="row between">
                <h2>
                  <Inbox aria-hidden size={19} />
                  Conversations
                </h2>
                <small>
                  {rows.length} of {threads.length}
                </small>
              </div>
              <fieldset
                disabled={dirty || busy || !!panel}
                className="ib-filters"
              >
                <input
                  type="search"
                  aria-label="Search conversations"
                  placeholder="Search conversations"
                  value={search}
                  onChange={(e) => find(e.target.value)}
                />
                <select
                  aria-label="Conversation status"
                  value={filter}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  {Object.entries(stateNames).map(([v, k]) => (
                    <option key={v} value={v}>
                      {k} ({threads.filter((t) => t.state === v).length})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Channel"
                  value={channel}
                  onChange={(e) => source(e.target.value)}
                >
                  <option value="">All channels</option>
                  {channels.map((c) => (
                    <option key={c} value={c}>
                      {labels[c]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sentiment"
                  value={tone}
                  onChange={(e) => mood(e.target.value)}
                >
                  <option value="">All tones</option>
                  <option value="positive">Positive</option>
                  <option value="neutral">Neutral</option>
                  <option value="negative">Negative</option>
                </select>
                {owner && (
                  <select
                    aria-label="Assignment filter"
                    value={assignment}
                    onChange={(e) => assign(e.target.value)}
                  >
                    <option value="">All owners</option>
                    <option value="mine">Mine</option>
                    <option value="none">Unassigned</option>
                  </select>
                )}
              </fieldset>
              {!rows.length ? (
                <div className="ib-empty">
                  <MessageSquareText size={30} aria-hidden />
                  <h3>
                    {threads.length ? "No matches" : "Your inbox is clear"}
                  </h3>
                  {threads.length ? (
                    <button className="link" onClick={clear}>
                      Clear filters
                    </button>
                  ) : (
                    <p>
                      {owner
                        ? "Choose Test message to start a demo conversation."
                        : "Assigned conversations will appear here."}
                    </p>
                  )}
                </div>
              ) : (
                <div className="ib-rows">
                  {rows.map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      className="ib-item"
                      aria-pressed={row?.id === t.id}
                      disabled={busy || !!panel}
                      onClick={() => open(t)}
                    >
                      <span className="row between">
                        <strong>{t.sender}</strong>
                        <span className={"ib-state " + t.state}>
                          {stateNames[t.state]}
                        </span>
                      </span>
                      <span className="ib-line">{t.messages.at(-1)?.body}</span>
                      <span className="row between">
                        <Channel name={t.channel} />
                        <small>{t.topic}</small>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {threads.length === 100 && (
                <small>Showing the 100 most recent conversations.</small>
              )}
            </section>
            <section
              className="card ib-thread stack"
              aria-label="Conversation details"
            >
              <button
                className="link ib-back"
                onClick={() => {
                  if (!leave()) return;
                  edit(row?.draft ?? "");
                  focus(false);
                }}
              >
                <ArrowLeft size={15} aria-hidden />
                Conversations
              </button>
              {!row || !key ? (
                <div className="ib-empty">
                  <Inbox size={36} aria-hidden />
                  <h3>Choose a conversation</h3>
                  <p>Messages, review status and reply drafts appear here.</p>
                </div>
              ) : (
                <>
                  <div className="row between">
                    <div>
                      <h2>{row.sender}</h2>
                      <div className="ib-meta">
                        <Channel name={row.channel} /> · {row.topic} ·{" "}
                        {row.tone}
                      </div>
                    </div>
                    <span className={"ib-state " + row.state}>
                      {stateNames[row.state]}
                    </span>
                  </div>
                  {owner && (
                    <div className="row between ib-actions">
                      {row.state !== "review" ? (
                        <select
                          value={row.assigned ?? ""}
                          aria-label="Assigned to"
                          disabled={!canManage || !!panel}
                          onChange={(e) =>
                            void run(
                              {
                                ...key,
                                action: "assign",
                                seat: e.target.value || null,
                              },
                              "Assignment saved.",
                            )
                          }
                        >
                          <option value="">Unassigned</option>
                          {data.seats.map((s) => (
                            <option value={s.id} key={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <strong>Owner review</strong>
                      )}
                      <div className="row">
                        {row.state === "open" && (
                          <button
                            className="link"
                            disabled={!canManage || !!panel}
                            onClick={() =>
                              void run(
                                { ...key, action: "status", state: "review" },
                                "Held for review.",
                              )
                            }
                          >
                            Flag for review
                          </button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!canManage || !!panel}
                          onClick={() =>
                            void run(
                              {
                                ...key,
                                action: "status",
                                state:
                                  row.state === "open" ? "resolved" : "open",
                              },
                              "Status updated.",
                            )
                          }
                        >
                          {row.state === "open"
                            ? "Resolve"
                            : row.state === "review"
                              ? "Mark reviewed"
                              : "Reopen"}
                        </Button>
                      </div>
                    </div>
                  )}
                  <div className="ib-history" ref={historyBox}>
                    {row.messages.length === 25 && (
                      <small>Latest 25 messages</small>
                    )}
                    {row.messages.map((m) => (
                      <article key={m.id} className={m.reply ? "ib-out" : ""}>
                        <small>
                          {m.reply ? "Simulated reply" : row.sender} ·{" "}
                          {when(m.at)}
                        </small>
                        <p>{m.body}</p>
                      </article>
                    ))}
                  </div>
                  {row.state === "review" && (
                    <div className="ib-warning">
                      <ShieldAlert aria-hidden size={19} />
                      <p>
                        Check the conversation before drafting. The owner must
                        mark it reviewed first.
                      </p>
                    </div>
                  )}
                  {row.state === "open" && (
                    <>
                      {row.suggestion && (
                        <div className="ib-suggestion stack">
                          <div className="row between">
                            <strong>
                              <FilePenLine size={16} aria-hidden />
                              Suggested reply
                            </strong>
                            <button
                              className="link"
                              disabled={busy || !!panel}
                              onClick={() => insert(row.suggestion!)}
                            >
                              Use suggestion
                            </button>
                          </div>
                          <p>{row.suggestion}</p>
                        </div>
                      )}
                      <div className="row between">
                        <h3>Reply draft</h3>
                        {config.replies.length > 0 && (
                          <select
                            className="ib-picker"
                            aria-label="Insert saved reply"
                            value=""
                            disabled={busy || !!panel}
                            onChange={(e) => {
                              if (e.target.value) insert(e.target.value);
                            }}
                          >
                            <option value="">Saved replies</option>
                            {config.replies.map((r) => (
                              <option key={r.label} value={r.body}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <textarea
                        aria-label="Reply draft"
                        disabled={busy || !!panel}
                        rows={4}
                        maxLength={1500}
                        placeholder="Write a draft for review…"
                        value={draft}
                        onChange={(e) => edit(e.target.value)}
                      />
                      <div className="row between">
                        <small>
                          {dirty
                            ? "Unsaved draft"
                            : draft
                              ? "Draft saved"
                              : "Draft only"}{" "}
                          · {draft.length}/1500
                        </small>
                        <div className="row">
                          <Button
                            disabled={!dirty || busy || !!panel}
                            onClick={() =>
                              void run(
                                { ...key, action: "draft", body: draft },
                                "Draft saved.",
                              )
                            }
                          >
                            <Check size={16} aria-hidden />
                            Save draft
                          </Button>
                          {owner && (
                            <Button
                              disabled={!canManage || !!panel || !row.draft}
                              variant="outline"
                              onClick={() => {
                                if (
                                  confirm(
                                    "Record this demo reply and resolve the conversation? No message will be sent.",
                                  )
                                )
                                  void run(
                                    { ...key, action: "simulate" },
                                    "Simulation recorded. No message was sent.",
                                  );
                              }}
                            >
                              Simulate reply
                            </Button>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                  {!owner && (
                    <small>
                      Assigned to {ownerName(row.assigned)}. Only the owner can
                      review and resolve conversations.
                    </small>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
