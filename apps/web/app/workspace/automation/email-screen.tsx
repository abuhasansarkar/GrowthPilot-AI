"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Mail,
  Clock3,
  Users,
  Plus,
  ArrowLeft,
  Pause,
  Play,
  Check,
  ExternalLink,
} from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import {
  steps,
  initial,
  type FlowView,
  type Steps,
  type MailCommand,
} from "../../../../../packages/contracts/followups";
import { request } from "../../request";
import { Loading, PageHead } from "../ui";
import { useGuard, useWhen, useShell } from "../shell";

export function EmailScreen({ wid }: { wid: string }) {
  const root = "/v1/workspaces/" + wid + "/followups";
  const [data, set] = useState<FlowView>(),
    [list, edit] = useState<Steps>(initial),
    [index, pick] = useState(0),
    [dirty, mark] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [info, tell] = useState(""),
    [query, filter] = useState("");
  const when = useWhen();
  const { current } = useShell();
  useGuard(dirty, "Discard the email changes?");
  const load = useCallback(
    async (reset = false, signal?: AbortSignal) => {
      const next = await request<FlowView>(root, undefined, undefined, signal);
      if (signal?.aborted) return;
      set(next);
      if (reset) {
        edit(next.steps);
        pick((i) => Math.min(i, next.steps.length - 1));
        mark(false);
      }
    },
    [root],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(true, c.signal).catch((e) => {
      if (!c.signal.aborted) fail(e.message);
    });
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (!data || busy || dirty) return;
    const c = new AbortController();
    const id = setInterval(() => {
      if (!document.hidden) void load(true, c.signal).catch(() => {});
    }, 10000);
    return () => {
      c.abort();
      clearInterval(id);
    };
  }, [!!data, busy, dirty, load]);
  async function run(body: MailCommand, success: string) {
    wait(true);
    fail("");
    tell("");
    try {
      await request(root, body);
      await load(body.action === "save" || body.action === "pause");
      tell(success);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function update(next: Steps) {
    mark(true);
    edit(next);
    tell("");
    fail("");
  }
  const patch = (i: number, v: Partial<Steps[number]>) =>
    update(list.map((s, n) => (n === i ? { ...s, ...v } : s)));
  const selected = list[index] ?? list[0]!;
  const contacts = data?.contacts ?? [];
  const status: Record<string, string> = {
    pending: "Confirmation queued",
    confirm: "Awaiting confirmation",
    sending: "Sending",
    queued: "Scheduled",
    complete: "Completed",
    stopped: "Stopped",
    unsubscribed: "Unsubscribed",
    failed: "Failed",
    uncertain: "Check Mailpit",
    expired: "Expired",
  };
  return (
    <main className="page gp-emails">
      <PageHead
        over={
          <Link href={"/workspace/automation/" + wid} className="link">
            <ArrowLeft size={14} aria-hidden /> Automation
          </Link>
        }
        title="Email follow-up"
        actions={
          <a
            className="btn-link"
            href="http://127.0.0.1:58025"
            target="_blank"
            rel="noreferrer"
          >
            Open Mailpit
            <ExternalLink size={15} aria-hidden />
          </a>
        }
      >
        Build a sequence for people who confirm their quote requests. Local
        testing only.
      </PageHead>
      {error && (
        <div role="alert" className="banner bad pinned">
          {error}{" "}
          <button
            className="link"
            onClick={() => {
              if (!dirty || confirm("Discard the email changes?"))
                void load(true)
                  .then(() => fail(""))
                  .catch((e) => fail(e.message));
            }}
          >
            Reload
          </button>
        </div>
      )}
      {info && (
        <div role="status" className="banner pinned">
          {info}
        </div>
      )}
      {!data ? (
        !error && <Loading />
      ) : (
        <div className="stack">
          <section className="card row between gp-mail-head">
            <div>
              <h2>
                <Mail aria-hidden />
                Quote follow-up{" "}
                <span>
                  {data.active
                    ? "Active"
                    : data.revision
                      ? "Paused"
                      : "Not set up"}
                </span>
              </h2>
              <p>
                Only @example.test addresses can join. Emails go to Mailpit.
              </p>
            </div>
            <div className="row">
              {data.revision > 0 && (
                <Button
                  disabled={busy || dirty}
                  variant="outline"
                  onClick={() =>
                    run(
                      {
                        action: "pause",
                        revision: data.revision,
                        paused: data.active,
                      },
                      data.active ? "Sequence paused." : "Sequence resumed.",
                    )
                  }
                >
                  {data.active ? <Pause aria-hidden /> : <Play aria-hidden />}
                  {data.active ? "Pause sequence" : "Resume sequence"}
                </Button>
              )}
              {data.active && (
                <Link
                  className="btn-link"
                  prefetch={false}
                  href={"/workspace/insights/" + wid + "/demo"}
                  onNavigate={(e) => {
                    if (dirty && !confirm("Discard the email changes?"))
                      e.preventDefault();
                  }}
                >
                  Test quote form
                </Link>
              )}
            </div>
          </section>
          <div className="cols main-aside">
            <form
              className="card stack"
              method="post"
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = steps.safeParse(list);
                if (!parsed.success) {
                  fail(
                    "Check each subject, message and delay. Later emails need at least one minute between them.",
                  );
                  return;
                }
                void run(
                  {
                    action: "save",
                    revision: data.revision,
                    steps: parsed.data,
                    active: data.active || !data.revision,
                  },
                  data.revision
                    ? "Sequence saved for new signups."
                    : "Sequence enabled. Use the test quote form to try it.",
                );
              }}
            >
              <div className="row between">
                <h2>Sequence</h2>
                <small>{list.length} of 3 emails</small>
              </div>
              <p className="hint">
                The clock starts after confirmation. Existing contacts keep the
                version they joined.
              </p>
              {list.map((s, i) => (
                <fieldset
                  disabled={busy}
                  key={i}
                  className="stack gp-mail-step"
                  data-selected={i === index}
                  onFocus={() => pick(i)}
                >
                  <legend>Email {i + 1}</legend>
                  <div className="row between">
                    <button
                      className="link"
                      type="button"
                      aria-pressed={index === i}
                      onClick={() => {
                        pick(i);
                        if (matchMedia("(max-width:1119px)").matches)
                          document.getElementById("message-preview")?.focus();
                      }}
                    >
                      Preview email {i + 1}
                    </button>
                    {list.length > 1 && (
                      <button
                        type="button"
                        className="link"
                        aria-label={"Remove email " + (i + 1)}
                        onClick={() => {
                          update(list.filter((_, n) => n !== i));
                          pick(0);
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <label>
                    <Clock3 aria-hidden size={15} /> Wait in minutes
                    <input
                      type="number"
                      min={i ? 1 : 0}
                      max={43200}
                      required
                      value={Number.isNaN(s.minutes) ? "" : s.minutes}
                      onChange={(e) =>
                        patch(i, { minutes: e.target.valueAsNumber })
                      }
                    />
                  </label>
                  <small>
                    {i
                      ? "After the previous email. 1,440 minutes is one day."
                      : "After confirmation. Set to 0 to send immediately."}
                  </small>
                  <label>
                    Subject
                    <input
                      required
                      maxLength={100}
                      value={s.subject}
                      onChange={(e) => patch(i, { subject: e.target.value })}
                    />
                  </label>
                  <label>
                    Message
                    <textarea
                      rows={4}
                      required
                      maxLength={1800}
                      value={s.body}
                      onChange={(e) => patch(i, { body: e.target.value })}
                    />
                  </label>
                </fieldset>
              ))}
              <div className="row between">
                {list.length < 3 && (
                  <Button
                    type="button"
                    disabled={busy}
                    variant="outline"
                    onClick={() => {
                      pick(list.length);
                      update([
                        ...list,
                        { subject: "", body: "", minutes: 1440 },
                      ]);
                    }}
                  >
                    <Plus aria-hidden />
                    Add email
                  </Button>
                )}
                <Button
                  disabled={busy || (!dirty && !!data.revision)}
                  type="submit"
                >
                  <Check aria-hidden />
                  {data.revision ? "Save changes" : "Save and enable"}
                </Button>
              </div>
            </form>
            <aside
              className="stack gp-mail-side"
              id="message-preview"
              tabIndex={-1}
            >
              <section className="card stack">
                <h2>Message preview</h2>
                <small>Email {index + 1} · Plain text</small>
                <article className="gp-sample stack">
                  <strong>{selected.subject || "Your subject"}</strong>
                  <p>{selected.body || "Your message"}</p>
                  <small>
                    {current?.name}
                    <br />
                    Unsubscribe link added automatically
                  </small>
                </article>
              </section>
              <section className="card stack">
                <h2>Test the sequence</h2>
                <p>1. Enable the sequence and open the test quote form.</p>
                <p>2. Choose email follow-up and enter a test address.</p>
                <p>
                  3. Open the confirmation in Mailpit. Confirm within 24 hours
                  to start the timer.
                </p>
              </section>
            </aside>
          </div>
          <section className="card stack" aria-label="Follow-up activity">
            <div className="row between">
              <h2>
                <Users aria-hidden />
                Contact activity
              </h2>
              <div className="row">
                <Link
                  href={"/workspace/automation/" + wid + "/crm"}
                  className="btn-link"
                >
                  CRM webhook
                </Link>
                <Button
                  variant="outline"
                  disabled={busy || dirty}
                  onClick={() => load(true).catch((e) => fail(e.message))}
                >
                  Refresh contacts
                </Button>
              </div>
            </div>
            {contacts.length > 0 ? (
              <>
                <label>
                  Search latest 100 contacts
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => filter(e.target.value)}
                  />
                </label>
                <p className="hint">
                  CRM handoff stays in this workspace. Moving to Contacted, Won
                  or Lost ends pending emails. Moving back to New does not
                  restart them.
                </p>
              </>
            ) : (
              <p>Confirmed and pending test signups will appear here.</p>
            )}
            {contacts
              .filter((r) => r.email.includes(query.trim().toLowerCase()))
              .map((r) => (
                <article key={r.id} className="gp-contact stack">
                  <div className="row between">
                    <div>
                      <strong>{r.email}</strong>
                      <p>
                        {!data.active &&
                        ["queued", "pending"].includes(r.status)
                          ? "Paused"
                          : status[r.status]}{" "}
                        · {r.sent} of {r.total} sent · Version {r.version}
                      </p>
                      {data.active && r.status === "queued" && (
                        <small>Next email · {when(r.due)}</small>
                      )}
                    </div>
                    <div className="row">
                      {r.confirmed &&
                        r.status !== "unsubscribed" &&
                        (r.stage ? (
                          <label>
                            CRM stage
                            <select
                              disabled={busy || dirty}
                              value={r.stage}
                              onChange={(e) => {
                                const stage = e.target.value as NonNullable<
                                  typeof r.stage
                                >;
                                if (
                                  stage !== "new" &&
                                  r.status === "queued" &&
                                  !confirm(
                                    "Stop future emails and update this contact?",
                                  )
                                )
                                  return;
                                void run(
                                  {
                                    action: "stage",
                                    id: r.id,
                                    revision: r.revision,
                                    stage,
                                  },
                                  "CRM stage saved.",
                                );
                              }}
                            >
                              <option value="new">New</option>
                              <option value="contacted">Contacted</option>
                              <option value="won">Won</option>
                              <option value="lost">Lost</option>
                            </select>
                          </label>
                        ) : (
                          <Button
                            disabled={busy || dirty}
                            variant="outline"
                            onClick={() =>
                              run(
                                {
                                  action: "stage",
                                  stage: "new",
                                  id: r.id,
                                  revision: r.revision,
                                },
                                "Contact added to the local CRM.",
                              )
                            }
                          >
                            Add to CRM
                          </Button>
                        ))}
                      {["pending", "confirm", "queued"].includes(r.status) && (
                        <Button
                          disabled={busy || dirty}
                          variant="outline"
                          onClick={() => {
                            if (
                              confirm(
                                "Stop all future emails for this contact?",
                              )
                            )
                              void run(
                                {
                                  action: "stop",
                                  id: r.id,
                                  revision: r.revision,
                                },
                                "Follow-up stopped.",
                              );
                          }}
                        >
                          Stop emails
                        </Button>
                      )}
                    </div>
                  </div>
                  <details className="more">
                    <summary>Activity history</summary>
                    {r.history.map((h, i) => (
                      <p key={i}>
                        {when(h.at)} · {h.event}
                      </p>
                    ))}
                  </details>
                </article>
              ))}
            {contacts.length > 0 &&
              !contacts.some((c) =>
                c.email.includes(query.trim().toLowerCase()),
              ) && <p>No matching contacts.</p>}
          </section>
        </div>
      )}
    </main>
  );
}
