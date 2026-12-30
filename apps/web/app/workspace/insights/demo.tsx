"use client";
import { useEffect, useRef, useState } from "react";
import { request } from "../../request";
import { Button } from "../../../../../packages/ui/components/button";
import {
  consentText,
  demoEmail,
} from "../../../../../packages/contracts/followups";
import type { SiteEvent } from "../../../../../packages/contracts/insights";
import { PageHead } from "../ui";
type Lead = Extract<SiteEvent, { type: "form_success" }>;
// Stands in for the customer's website. Real sites send events from their server.
export function DemoSite({ wid }: { wid: string }) {
  const root = "/v1/workspaces/" + wid + "/insights/demo";
  const store = "demo-visitor:" + wid;
  const [consent, choose] = useState<boolean>(),
    [address, show] = useState(""),
    [last, keep] = useState<Lead>(),
    [message, notify] = useState(""),
    [info, inform] = useState(""),
    [busy, wait] = useState(false);
  const [offered, offer] = useState(false),
    [opt, select] = useState(false),
    [email, type] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void request<{ active: boolean }>(
      "/v1/workspaces/" + wid + "/followups",
      undefined,
      undefined,
      controller.signal,
    )
      .then((f) => offer(f.active))
      .catch(() => offer(false));
    return () => controller.abort();
  }, [wid]);
  const click = useRef("");
  useEffect(() => {
    show(location.search);
    click.current = "click-" + crypto.randomUUID();
  }, []);
  function visitor() {
    let id = localStorage.getItem(store);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(store, id);
    }
    return id;
  }
  async function send(event: SiteEvent, recipient?: string) {
    wait(true);
    notify("");
    inform("");
    try {
      const result = await request<{ status: string; enrollment?: string }>(
        root,
        recipient
          ? { event, signup: { email: recipient, optIn: true } }
          : event,
      );
      if (recipient)
        inform(
          result.enrollment === "pending"
            ? "Quote request received. Check Mailpit to confirm your address."
            : "Quote received. No new emails scheduled. Check for an existing signup or a paused sequence.",
        );
      return result.status;
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function decide(allowed: boolean) {
    if (!allowed) localStorage.removeItem(store);
    const q = new URLSearchParams(address),
      get = (name: string) => q.get("utm_" + name) ?? "";
    const status = await send({
      type: "click",
      id: click.current,
      at: new Date().toISOString(),
      consent: allowed,
      ...(allowed ? { visitor: visitor() } : {}),
      ...(q.has("utm_content")
        ? {
            utm: {
              source: get("source"),
              medium: get("medium"),
              campaign: get("campaign"),
              content: get("content"),
            },
          }
        : {}),
    });
    if (status) choose(allowed);
  }
  async function submit() {
    const event: Lead = {
      type: "form_success",
      id: "form-" + crypto.randomUUID(),
      at: new Date().toISOString(),
      consent: !!consent,
      ...(consent ? { visitor: visitor() } : {}),
    };
    if (opt && !demoEmail.safeParse(email).success) {
      notify("Use a local address ending in @example.test.");
      return;
    }
    if (await send(event, opt ? email : undefined)) {
      keep(event);
      if (!opt) inform("Quote request received. One lead was sent.");
    }
  }
  return (
    <main className="page">
      <PageHead
        over={
          <a className="hover:underline" href={"/workspace/insights/" + wid}>
            Back to Insights
          </a>
        }
        title="Request a quote"
      >
        This page plays the part of a customer website. It is only for testing.
      </PageHead>
      {message && (
        <p role="alert" className="banner bad max-w-xl">
          {message}
        </p>
      )}
      {info && (
        <p role="status" className="banner max-w-xl">
          {info}
        </p>
      )}
      <section className="card stack max-w-xl">
        {consent === undefined ? (
          <>
            <h2>Measurement choice</h2>
            <p>
              May we link your visit to a quote request? A random ID is kept for
              about eight days.
            </p>
            <div className="row">
              <Button disabled={busy} onClick={() => decide(true)}>
                Allow
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => decide(false)}
              >
                Decline
              </Button>
            </div>
          </>
        ) : (
          <>
            <p>
              Measurement {consent ? "allowed" : "declined"}.{" "}
              {address.includes("utm_content")
                ? "Opened from a tracked link."
                : "Opened without a tracked link."}
            </p>
            <form
              method="post"
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <label>
                What do you need?
                <input required maxLength={100} />
              </label>
              <p className="hint">
                Your answer stays in this browser and is never sent.
              </p>
              {offered && (
                <fieldset className="stack rounded-xl bg-emerald-50 p-4">
                  <label className="flex! items-start! gap-2">
                    <input
                      type="checkbox"
                      checked={opt}
                      onChange={(e) => select(e.target.checked)}
                    />
                    {consentText}
                  </label>
                  {opt && (
                    <label>
                      Test email address
                      <input
                        type="email"
                        placeholder="customer@example.test"
                        required
                        value={email}
                        maxLength={80}
                        onChange={(e) => type(e.target.value)}
                      />
                    </label>
                  )}
                  <small>
                    Local test only. Messages go to Mailpit. This choice is
                    separate from measurement.
                  </small>
                </fieldset>
              )}
              <Button disabled={busy} className="justify-self-start">
                Send quote request
              </Button>
            </form>
            {last && (
              <p>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    const status = await send(last);
                    if (status)
                      inform(
                        status === "duplicate"
                          ? "Same event ignored. Still one lead."
                          : "Event accepted.",
                      );
                  }}
                >
                  Send the same event again
                </Button>
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
