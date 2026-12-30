"use client";
import Link from "next/link";
import { useCallback, useState, useEffect } from "react";
import {
  ArrowLeft,
  Webhook,
  CheckCircle2,
  Clock3,
  AlertCircle,
  RefreshCw,
  Send,
  Users,
} from "lucide-react";
import { Button } from "../../../../../packages/ui/components/button";
import type { CrmView, CrmAction } from "../../../../../packages/contracts/crm";
import { request } from "../../request";
import { Loading, PageHead } from "../ui";
import { useWhen } from "../shell";
export function CrmScreen({ wid }: { wid: string }) {
  const base = "/workspace/automation/" + wid,
    api = "/v1/workspaces/" + wid + "/crm",
    when = useWhen();
  const [view, set] = useState<CrmView>(),
    [error, fail] = useState(""),
    [info, tell] = useState(""),
    [busy, wait] = useState(false);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const data = await request<CrmView>(api, undefined, undefined, signal);
      if (!signal?.aborted) {
        set(data);
        fail("");
      }
    },
    [api],
  );
  const pending = view?.events.some((e) =>
    ["queued", "sending", "retry"].includes(e.status),
  );
  useEffect(() => {
    if (busy) return;
    const c = new AbortController();
    const read = () =>
      void load(c.signal).catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    if (!view) read();
    const id = setInterval(
      () => {
        if (!document.hidden) read();
      },
      pending ? 2500 : 15000,
    );
    return () => {
      c.abort();
      clearInterval(id);
    };
  }, [busy, !!view, pending, load]);
  async function act(body?: CrmAction) {
    wait(true);
    fail("");
    tell("");
    try {
      if (body) await request(api, body);
      await load();
      tell(
        body?.action === "configure"
          ? body.active
            ? "Sync enabled for future CRM changes."
            : "Sync paused. Withdrawals still go through."
          : body
            ? "Queued. Check the delivery log below."
            : "Delivery log refreshed.",
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="page gp-emails gp-crm">
      <PageHead
        title="CRM webhook"
        over={
          <Link className="link" href={base}>
            <ArrowLeft size={15} aria-hidden />
            Automation
          </Link>
        }
        actions={
          <Link href={base + "/emails"} className="btn-link">
            Email follow-up
          </Link>
        }
      >
        Send confirmed quote contacts to your CRM. Only test addresses are
        available here.
      </PageHead>
      {error && (
        <div role="alert" className="banner bad">
          {error}{" "}
          <button className="link" onClick={() => void act()}>
            Reload
          </button>
        </div>
      )}
      {info && (
        <div className="banner" role="status">
          {info}
        </div>
      )}
      {!view ? (
        !error && <Loading />
      ) : (
        <div className="stack">
          <section className="card row between gp-mail-head">
            <div>
              <h2>
                <Webhook aria-hidden />
                {view.destination}{" "}
                <span>{view.active ? "Sync on" : "Sync off"}</span>
              </h2>
              <p>
                {view.destination === "Built-in test inbox"
                  ? "Local preview · No data leaves this computer."
                  : "Custom test endpoint · Check the destination before syncing."}
              </p>
            </div>
            <div className="row">
              <Button
                disabled={busy}
                variant="outline"
                onClick={() =>
                  void act({ action: "test", revision: view.revision })
                }
              >
                <Send size={16} aria-hidden />
                Send test
              </Button>
              <button
                className="btn-link"
                disabled={busy}
                onClick={() =>
                  void act({
                    action: "configure",
                    active: !view.active,
                    revision: view.revision,
                  })
                }
              >
                {view.active ? "Pause sync" : "Enable sync"}
              </button>
            </div>
          </section>
          <div className="cols main-aside">
            <div className="stack">
              <section className="card stack">
                <div className="row between">
                  <h2>Delivery log</h2>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void act()}
                  >
                    <RefreshCw size={15} aria-hidden />
                    Refresh
                  </Button>
                </div>
                {!view.events.length ? (
                  <div className="gp-hook-empty">
                    <Webhook aria-hidden size={32} />
                    <h3>Check your connection</h3>
                    <p>
                      Send a test to verify the signature and receipt. It
                      contains no contact details.
                    </p>
                  </div>
                ) : (
                  view.events.map((e) => {
                    const Icon =
                      e.status === "delivered"
                        ? CheckCircle2
                        : e.status === "failed"
                          ? AlertCircle
                          : Clock3;
                    return (
                      <article className="gp-contact stack" key={e.id}>
                        <div className="row between">
                          <h3>
                            {e.type === "test"
                              ? "Connection test"
                              : e.type === "contact.withdraw"
                                ? "Consent withdrawn"
                                : "Contact update · " + e.stage}
                          </h3>
                          <span className={"gp-hook-state " + e.status}>
                            <Icon size={15} aria-hidden />
                            {e.status}
                          </span>
                        </div>
                        <small>
                          {when(e.created)} · {e.attempts}{" "}
                          {e.attempts === 1 ? "attempt" : "attempts"}
                          {e.detail ? " · " + e.detail : ""}
                        </small>
                        {e.next && <small>Next attempt · {when(e.next)}</small>}
                        <details>
                          <summary>Event details</summary>
                          <p>
                            {e.type} · v{e.version}
                          </p>
                          <small>Event ID · {e.id}</small>
                          {e.received && (
                            <p>Verified locally · {when(e.received)}</p>
                          )}
                        </details>
                        {e.status === "failed" &&
                          (view.active || e.type !== "contact.upsert") && (
                            <Button
                              disabled={busy}
                              variant="outline"
                              onClick={() =>
                                void act({
                                  action: "retry",
                                  id: e.id,
                                  revision: view.revision,
                                })
                              }
                            >
                              Retry delivery
                            </Button>
                          )}
                      </article>
                    );
                  })
                )}
              </section>
            </div>
            <aside className="stack">
              <section className="card stack">
                <h2>
                  <Users size={18} aria-hidden />
                  Existing contacts
                </h2>
                <p>
                  Choose individual contacts to send. New stage changes sync
                  automatically when enabled.
                </p>
                {view.contacts.length === 0 ? (
                  <small>No contacts waiting for a first sync.</small>
                ) : !view.active ? (
                  <small>Enable sync to send existing contacts.</small>
                ) : (
                  view.contacts.map((c) => (
                    <div className="gp-contact stack" key={c.id}>
                      <strong>{c.email}</strong>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void act({
                            action: "sync",
                            id: c.id,
                            revision: view.revision,
                          })
                        }
                      >
                        Sync contact
                      </Button>
                    </div>
                  ))
                )}
                <Link className="link" href={base + "/emails"}>
                  Manage contacts →
                </Link>
              </section>
              <section className="card stack">
                <h2>What gets shared</h2>
                <p>
                  <strong>Contact updates</strong>
                  <br />
                  Contact ID, test email and CRM stage.
                </p>
                <p>
                  <strong>Withdrawals</strong>
                  <br />
                  Contact ID only. These continue during a pause so your CRM can
                  stop follow-ups.
                </p>
                <small>
                  Each event includes workspace, time and version. Failed
                  connections get up to two automatic retries.
                </small>
              </section>
            </aside>
          </div>
        </div>
      )}
    </main>
  );
}
